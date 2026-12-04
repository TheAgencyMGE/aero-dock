//! App discovery, icon resolution, and launching.

use std::collections::HashMap;

use tauri::AppHandle;

use crate::core::{AeroError, AeroResult};
use crate::platform::AppEntry;

/// Cached app list: the scan (Start Menu + AppsFolder COM enumeration)
/// costs ~2s, so search shouldn't pay it on every open.
static APP_CACHE: parking_lot::Mutex<Option<(std::time::Instant, Vec<AppEntry>)>> =
    parking_lot::Mutex::new(None);
const APP_CACHE_TTL_SECS: u64 = 300;

fn scan_apps_cached(force: bool) -> AeroResult<Vec<AppEntry>> {
    if !force {
        if let Some((at, apps)) = APP_CACHE.lock().as_ref() {
            if at.elapsed().as_secs() < APP_CACHE_TTL_SECS {
                return Ok(apps.clone());
            }
        }
    }
    let apps = crate::platform::windows::apps::enumerate_apps()?;
    *APP_CACHE.lock() = Some((std::time::Instant::now(), apps.clone()));
    Ok(apps)
}

/// Warm the cache off the critical path (called once at startup).
pub fn warm_app_cache() {
    tauri::async_runtime::spawn_blocking(|| {
        if let Err(e) = scan_apps_cached(true) {
            log::warn!("app cache warm failed: {e}");
        }
    });
}

/// Enumerate installed apps (Start Menu + Desktop + AppsFolder), cached.
#[tauri::command]
pub async fn list_apps() -> AeroResult<Vec<AppEntry>> {
    tauri::async_runtime::spawn_blocking(|| scan_apps_cached(false))
        .await
        .map_err(|e| AeroError::other(format!("app scan task failed: {e}")))?
}

/// Resolve icons for a batch of launch targets. Returns
/// `target -> absolute PNG path` for every target that yielded an icon;
/// targets that fail are simply absent (frontend falls back to a glyph).
#[tauri::command]
pub async fn resolve_icons(
    app: AppHandle,
    targets: Vec<String>,
) -> AeroResult<HashMap<String, String>> {
    let cache_dir = crate::core::paths::data_dir(&app)?.join("icons");
    tauri::async_runtime::spawn_blocking(move || {
        let mut out = HashMap::with_capacity(targets.len());
        for target in targets {
            match crate::platform::windows::icons::ensure_icon(&target, &cache_dir) {
                Ok(path) => {
                    out.insert(target, path.to_string_lossy().to_string());
                }
                Err(e) => eprintln!("[icons] no icon for {target}: {e}"),
            }
        }
        out
    })
    .await
    .map_err(|e| AeroError::other(format!("icon task failed: {e}")))
}

/// Launch an app (or open a file/folder) through the shell, detached from
/// our process, with optional arguments and working directory.
/// The glow colour for each cached icon PNG, as `"r, g, b"`, keyed by path.
/// Icons without a real colour are left out, and the dock falls back to the
/// theme glow for them. Computed once per file and remembered: the cache is
/// keyed on the PNG path, which changes whenever the icon is re-extracted.
#[tauri::command]
pub async fn icon_tints(paths: Vec<String>) -> std::collections::HashMap<String, String> {
    use std::collections::HashMap;
    use std::sync::OnceLock;
    static SEEN: OnceLock<parking_lot::Mutex<HashMap<String, Option<String>>>> = OnceLock::new();
    let seen = SEEN.get_or_init(Default::default);

    tauri::async_runtime::spawn_blocking(move || {
        let mut out = HashMap::new();
        for path in paths {
            let known = seen.lock().get(&path).cloned();
            let tint = match known {
                Some(t) => t,
                None => {
                    let t = image::open(&path)
                        .ok()
                        .and_then(|img| crate::platform::windows::icons::icon_tint(&img.to_rgba8()))
                        .map(|[r, g, b]| format!("{r}, {g}, {b}"));
                    seen.lock().insert(path.clone(), t.clone());
                    t
                }
            };
            if let Some(t) = tint {
                out.insert(path, t);
            }
        }
        out
    })
    .await
    .unwrap_or_default()
}

#[tauri::command]
pub async fn launch(target: String, args: Option<String>) -> AeroResult<()> {
    tauri::async_runtime::spawn_blocking(move || launch_blocking(&target, args.as_deref()))
        .await
        .map_err(|e| AeroError::other(format!("launch task failed: {e}")))?
}

fn shell_execute(verb: &str, target: &str, args: Option<&str>) -> AeroResult<()> {
    use windows::core::PCWSTR;
    use windows::Win32::UI::Shell::ShellExecuteW;
    use windows::Win32::UI::WindowsAndMessaging::SW_SHOWNORMAL;

    use crate::platform::windows::util::to_wide;

    let _com = crate::platform::ComApartment::new();
    let target_w = to_wide(target);
    let args_w = args.map(to_wide);
    let verb_w = to_wide(verb);
    // real files get their folder as workdir; URIs (ms-settings:) get none
    let workdir = std::path::Path::new(target)
        .parent()
        .filter(|p| !p.as_os_str().is_empty() && p.exists())
        .map(|p| to_wide(&p.to_string_lossy()));

    let hinst = unsafe {
        ShellExecuteW(
            None,
            PCWSTR(verb_w.as_ptr()),
            PCWSTR(target_w.as_ptr()),
            args_w.as_ref().map_or(PCWSTR::null(), |a| PCWSTR(a.as_ptr())),
            workdir.as_ref().map_or(PCWSTR::null(), |w| PCWSTR(w.as_ptr())),
            SW_SHOWNORMAL,
        )
    };
    // ShellExecuteW returns a value > 32 on success (legacy contract).
    if hinst.0 as isize <= 32 {
        return Err(AeroError::other(format!(
            "shell {verb} failed for {target} (code {})",
            hinst.0 as isize
        )));
    }
    Ok(())
}

/// Launch a target the way the dock does, from non-async code.
/// Workspace restore uses this to bring closed apps back.
pub fn launch_target(target: &str) -> AeroResult<()> {
    launch_blocking(target, None)
}

/// Open a shell URI such as `ms-settings:apps-volume`.
pub fn open_shell_uri(uri: &str) -> AeroResult<()> {
    shell_execute("open", uri, None)
}

fn launch_blocking(target: &str, args: Option<&str>) -> AeroResult<()> {
    // packaged apps (Settings, Store apps…) activate by AUMID through
    // the activation manager — ShellExecuteW silently no-ops on these
    if let Some(aumid) = target.strip_prefix("shell:AppsFolder\\") {
        return activate_aumid(aumid);
    }
    shell_execute("open", target, args)
}

fn activate_aumid(aumid: &str) -> AeroResult<()> {
    use windows::core::PCWSTR;
    use windows::Win32::System::Com::{CoCreateInstance, CLSCTX_LOCAL_SERVER};
    use windows::Win32::UI::Shell::{
        ApplicationActivationManager, IApplicationActivationManager, AO_NONE,
    };

    use crate::platform::windows::util::to_wide;

    let _com = crate::platform::ComApartment::new();
    let manager: IApplicationActivationManager =
        unsafe { CoCreateInstance(&ApplicationActivationManager, None, CLSCTX_LOCAL_SERVER)? };
    let wide = to_wide(aumid);
    unsafe { manager.ActivateApplication(PCWSTR(wide.as_ptr()), PCWSTR::null(), AO_NONE)? };
    Ok(())
}

/// Launch elevated (UAC prompt) — the "Run as administrator" menu action.
#[tauri::command]
pub async fn launch_as_admin(target: String, args: Option<String>) -> AeroResult<()> {
    tauri::async_runtime::spawn_blocking(move || {
        shell_execute("runas", &target, args.as_deref())
    })
    .await
    .map_err(|e| AeroError::other(format!("launch task failed: {e}")))?
}

/// Explorer's `/select,` switch is unusually fussy. The path has to be
/// quoted inside the same argument, and the argument has to reach
/// Explorer exactly as written. Rust's normal `arg()` escaping wraps the
/// whole `/select,C:\Program Files\...` string in quotes, which Explorer
/// fails to parse and silently answers by opening Documents. Building the
/// command line by hand and passing it through `raw_arg` is what makes it
/// select the real file.
fn explorer_select_arg(path: &str) -> String {
    format!("/select,\"{path}\"")
}

/// Packaged apps live in the shell's AppsFolder namespace and have no
/// path on disk, so the best "location" to show is that folder.
fn is_shell_namespace(target: &str) -> bool {
    target.to_ascii_lowercase().starts_with("shell:")
}

/// Open Explorer with the target file selected.
#[tauri::command]
pub async fn open_file_location(target: String) -> AeroResult<()> {
    tauri::async_runtime::spawn_blocking(move || {
        use std::os::windows::process::CommandExt;

        if is_shell_namespace(&target) {
            std::process::Command::new("explorer.exe")
                .arg("shell:AppsFolder")
                .spawn()
                .map_err(AeroError::Io)?;
            return Ok(());
        }

        let path = std::path::Path::new(&target);
        if !path.exists() {
            // A pin can outlive the thing it points at. Fall back to the
            // parent folder so the user still lands somewhere useful.
            if let Some(parent) = path.parent().filter(|p| p.exists()) {
                std::process::Command::new("explorer.exe")
                    .arg(parent)
                    .spawn()
                    .map_err(AeroError::Io)?;
                return Ok(());
            }
            return Err(AeroError::other(format!("path not found: {target}")));
        }

        std::process::Command::new("explorer.exe")
            .raw_arg(explorer_select_arg(&target))
            .spawn()
            .map_err(AeroError::Io)?;
        Ok(())
    })
    .await
    .map_err(|e| AeroError::other(format!("explorer task failed: {e}")))?
}

/// Resolve a dropped file into a pinnable (name, target) pair.
/// `.lnk` shortcuts are dereferenced; anything else pins as itself.
#[tauri::command]
pub async fn resolve_drop(path: String) -> AeroResult<AppEntry> {
    tauri::async_runtime::spawn_blocking(move || {
        crate::platform::windows::apps::resolve_single(&path)
    })
    .await
    .map_err(|e| AeroError::other(format!("resolve task failed: {e}")))?
}

/// Recently used files from the Windows Recent folder.
#[tauri::command]
pub async fn list_recent_files(limit: Option<usize>) -> AeroResult<Vec<crate::platform::windows::recent::RecentFile>> {
    tauri::async_runtime::spawn_blocking(move || {
        crate::platform::windows::recent::list_recent(limit.unwrap_or(20))
    })
    .await
    .map_err(|e| AeroError::other(format!("recent files task failed: {e}")))?
}

#[derive(serde::Serialize, Clone)]
#[serde(rename_all = "camelCase")]
pub struct FolderEntry {
    pub name: String,
    pub path: String,
    pub is_dir: bool,
}

/// List a pinned folder's contents for the flyout grid: directories
/// first, then files, alphabetical, hidden/system files skipped.
#[tauri::command]
pub async fn list_folder(path: String, limit: Option<usize>) -> AeroResult<Vec<FolderEntry>> {
    tauri::async_runtime::spawn_blocking(move || {
        let limit = limit.unwrap_or(30);
        let mut entries: Vec<FolderEntry> = Vec::new();
        for entry in std::fs::read_dir(&path)?.flatten() {
            let name = entry.file_name().to_string_lossy().to_string();
            if name.starts_with('.') || name.eq_ignore_ascii_case("desktop.ini") {
                continue;
            }
            let is_dir = entry.file_type().map(|t| t.is_dir()).unwrap_or(false);
            entries.push(FolderEntry {
                name,
                path: entry.path().to_string_lossy().to_string(),
                is_dir,
            });
        }
        entries.sort_by(|a, b| {
            b.is_dir
                .cmp(&a.is_dir)
                .then_with(|| a.name.to_lowercase().cmp(&b.name.to_lowercase()))
        });
        entries.truncate(limit);
        Ok(entries)
    })
    .await
    .map_err(|e| AeroError::other(format!("folder list task failed: {e}")))?
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn select_argument_quotes_the_path() {
        assert_eq!(
            explorer_select_arg(r"C:\Program Files\App\app.exe"),
            "/select,\"C:\\Program Files\\App\\app.exe\""
        );
    }

    #[test]
    fn select_argument_handles_paths_without_spaces() {
        assert_eq!(
            explorer_select_arg(r"C:\tools\a.exe"),
            "/select,\"C:\\tools\\a.exe\""
        );
    }

    #[test]
    fn shell_namespace_targets_are_recognised() {
        assert!(is_shell_namespace(r"shell:AppsFolder\Microsoft.WindowsCalculator_8wekyb3d8bbwe!App"));
        assert!(is_shell_namespace("SHELL:AppsFolder\\x"));
        assert!(!is_shell_namespace(r"C:\Windows\notepad.exe"));
    }
}
