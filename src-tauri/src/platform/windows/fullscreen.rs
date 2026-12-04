//! Getting out of the way of fullscreen apps and games.
//!
//! The dock is always on top, so without this it sits over a game or a
//! fullscreen video. Once a second the foreground window is checked: if it
//! covers the dock's monitor and has no frame, the dock hides until it is
//! gone. That costs a handful of cheap calls per second and nothing else.
//!
//! The frame is what separates fullscreen from maximized. With the Windows
//! taskbar hidden, which is how many people run Aero Dock, a maximized
//! window also covers the whole monitor. Real fullscreen (games, F11 in a
//! browser, video players) drops the caption and the sizing border; a
//! maximized window keeps them.

use std::sync::atomic::{AtomicBool, Ordering};
use std::time::Duration;

use tauri::{AppHandle, Manager};
use windows::Win32::Foundation::{HWND, RECT};
use windows::Win32::Graphics::Gdi::{
    GetMonitorInfoW, MonitorFromWindow, MONITORINFO, MONITOR_DEFAULTTONEAREST,
    MONITOR_DEFAULTTONULL,
};
use windows::Win32::System::Threading::GetCurrentProcessId;
use windows::Win32::UI::Shell::{
    SHQueryUserNotificationState, QUNS_PRESENTATION_MODE, QUNS_RUNNING_D3D_FULL_SCREEN,
};
use windows::Win32::UI::WindowsAndMessaging::{
    GetClassNameW, GetForegroundWindow, GetWindowLongW, GetWindowRect,
    GetWindowThreadProcessId, GWL_STYLE, WS_CAPTION, WS_THICKFRAME,
};

use crate::core::settings::SettingsStore;

/// True while the dock is hidden because of a fullscreen app, so it is only
/// brought back if this module was the one that hid it.
static HIDDEN_BY_US: AtomicBool = AtomicBool::new(false);

const CHECK_EVERY: Duration = Duration::from_millis(1000);

/// Windows that cover the screen but are the desktop or the shell itself.
const SHELL_CLASSES: &[&str] = &["Progman", "WorkerW", "Shell_TrayWnd", "Shell_SecondaryTrayWnd"];

/// Does `window` cover all of `monitor`? Pure, for testing.
pub fn covers(window: RECT, monitor: RECT) -> bool {
    window.left <= monitor.left
        && window.top <= monitor.top
        && window.right >= monitor.right
        && window.bottom >= monitor.bottom
}

/// A window with neither a caption nor a sizing border. Pure, for testing.
pub fn frameless(style: u32) -> bool {
    style & (WS_CAPTION.0 | WS_THICKFRAME.0) == 0
}

fn class_of(hwnd: HWND) -> String {
    let mut buf = [0u16; 64];
    let len = unsafe { GetClassNameW(hwnd, &mut buf) };
    String::from_utf16_lossy(&buf[..len.max(0) as usize])
}

/// Is a fullscreen app in front, on the same monitor as the dock?
pub fn foreground_is_fullscreen(dock: HWND) -> bool {
    unsafe {
        // Exclusive Direct3D fullscreen and presentation mode are reported
        // directly by the shell and need no geometry at all.
        if let Ok(state) = SHQueryUserNotificationState() {
            if state == QUNS_RUNNING_D3D_FULL_SCREEN || state == QUNS_PRESENTATION_MODE {
                return true;
            }
        }

        let fg = GetForegroundWindow();
        if fg.0.is_null() {
            return false;
        }
        // nothing of ours ever counts, including the settings window
        let mut pid = 0u32;
        GetWindowThreadProcessId(fg, Some(&mut pid));
        if pid == GetCurrentProcessId() {
            return false;
        }
        if SHELL_CLASSES.contains(&class_of(fg).as_str()) {
            return false;
        }

        let style = GetWindowLongW(fg, GWL_STYLE) as u32;
        if !frameless(style) {
            return false;
        }

        // only the dock's own monitor matters on a multi-monitor setup
        let fg_monitor = MonitorFromWindow(fg, MONITOR_DEFAULTTONULL);
        if fg_monitor.0.is_null() || fg_monitor != MonitorFromWindow(dock, MONITOR_DEFAULTTONEAREST) {
            return false;
        }
        let mut info = MONITORINFO {
            cbSize: std::mem::size_of::<MONITORINFO>() as u32,
            ..Default::default()
        };
        if !GetMonitorInfoW(fg_monitor, &mut info).as_bool() {
            return false;
        }
        let mut rect = RECT::default();
        if GetWindowRect(fg, &mut rect).is_err() {
            return false;
        }
        covers(rect, info.rcMonitor)
    }
}

/// Start watching. Runs for the life of the app on its own thread.
pub fn start(app: AppHandle) {
    std::thread::Builder::new()
        .name("aero-fullscreen".into())
        .spawn(move || {
            let mut was = false;
            loop {
                std::thread::sleep(CHECK_EVERY);
                let Some(window) = app.get_webview_window("dock") else {
                    continue;
                };
                let Ok(hwnd) = window.hwnd() else {
                    continue;
                };
                let now = foreground_is_fullscreen(HWND(hwnd.0));
                if now == was {
                    continue;
                }
                was = now;
                apply(&app, now);
            }
        })
        .map(|_| ())
        .unwrap_or_else(|e| log::warn!("fullscreen watcher did not start: {e}"));
}

fn apply(app: &AppHandle, fullscreen: bool) {
    let Some(window) = app.get_webview_window("dock") else {
        return;
    };
    if fullscreen {
        if !app.state::<SettingsStore>().get().dock.hide_for_fullscreen {
            return;
        }
        if window.is_visible().unwrap_or(false) && window.hide().is_ok() {
            HIDDEN_BY_US.store(true, Ordering::Release);
        }
    } else if HIDDEN_BY_US.swap(false, Ordering::AcqRel) {
        let _ = window.show();
    }
}

/// The person showed or hid the dock themselves, so the fullscreen watcher
/// must not undo that when the fullscreen app closes.
pub fn forget_hidden() {
    HIDDEN_BY_US.store(false, Ordering::Release);
}

#[cfg(test)]
mod tests {
    use super::*;

    const MON: RECT = RECT { left: 0, top: 0, right: 1920, bottom: 1080 };

    #[test]
    fn a_window_exactly_the_size_of_the_monitor_covers_it() {
        assert!(covers(MON, MON));
    }

    #[test]
    fn a_window_spilling_past_every_edge_still_covers_it() {
        // maximized windows overhang by their invisible border
        let r = RECT { left: -8, top: -8, right: 1928, bottom: 1088 };
        assert!(covers(r, MON));
    }

    #[test]
    fn a_window_short_of_one_edge_does_not() {
        let r = RECT { left: 0, top: 0, right: 1920, bottom: 1040 };
        assert!(!covers(r, MON));
    }

    #[test]
    fn a_maximized_app_keeps_its_frame_and_is_not_fullscreen() {
        assert!(!frameless(WS_CAPTION.0 | WS_THICKFRAME.0));
        assert!(!frameless(WS_THICKFRAME.0));
    }

    #[test]
    fn a_borderless_game_has_no_frame() {
        // WS_POPUP | WS_VISIBLE, nothing else
        assert!(frameless(0x8000_0000 | 0x1000_0000));
    }
}
