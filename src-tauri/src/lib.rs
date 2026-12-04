pub mod commands;
pub mod core;
pub mod platform;

use tauri::Manager;

use crate::commands::dock::DockGeometry;
use crate::core::settings::SettingsStore;

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    // A portable copy takes WebView2's profile with it. Left alone, WebView2
    // writes one under %LOCALAPPDATA% on whatever machine it was plugged into.
    #[cfg(windows)]
    if let Some(dir) = core::paths::webview_dir() {
        let _ = std::fs::create_dir_all(&dir);
        std::env::set_var("WEBVIEW2_USER_DATA_FOLDER", &dir);
    }

    tauri::Builder::default()
        .plugin(tauri_plugin_single_instance::init(|app, _args, _cwd| {
            // Second launch: just make sure the existing dock is visible.
            if let Some(window) = app.get_webview_window("dock") {
                let _ = window.show();
            }
        }))
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_autostart::init(
            tauri_plugin_autostart::MacosLauncher::LaunchAgent,
            None,
        ))
        .manage(DockGeometry::default())
        .setup(|app| {
            let handle = app.handle().clone();
            let store = SettingsStore::load(&handle)?;
            app.manage(store);

            let window = app
                .get_webview_window("dock")
                .expect("dock window declared in tauri.conf.json");

            #[cfg(windows)]
            {
                let hwnd = window.hwnd()?;
                platform::windows::dock_window::apply_dock_styles(
                    windows::Win32::Foundation::HWND(hwnd.0),
                )?;
            }

            commands::dock::position_dock(&handle)?;
            window.show()?;

            #[cfg(windows)]
            platform::windows::running::start(handle.clone());
            #[cfg(windows)]
            platform::windows::fullscreen::start(handle.clone());
            commands::system_cmd::start_poller(handle.clone());
            setup_tray(app)?;

            // honor the taskbar preference from the last session, and if it
            // is off, force the taskbar back: a previous crash while hidden
            // must not leave the user without one
            if app.state::<SettingsStore>().get().hide_taskbar {
                platform::windows::taskbar::set_taskbar_autohide(true);
            } else {
                platform::windows::taskbar::restore_taskbar();
            }
            // Widgets were on last time, so put them back. Spawned
            // because building a webview inside setup would deadlock on
            // the thread the webview needs.
            if app.state::<SettingsStore>().get().widgets.enabled {
                let handle = handle.clone();
                tauri::async_runtime::spawn(async move {
                    if let Err(e) = commands::widgets::open_widget_layer(handle).await {
                        log::warn!("could not restore the widget layer: {e}");
                    }
                });
            }
            commands::apps::warm_app_cache();
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            commands::settings::get_settings,
            commands::settings::set_settings,
            commands::settings::pin_item,
            commands::settings::unpin_item,
            commands::settings::reorder_pinned,
            commands::settings::first_run_import,
            commands::settings::export_settings,
            commands::settings::export_settings_file,
            commands::settings::import_settings,
            commands::settings::open_settings,
            commands::settings::storage_info,
            commands::apps::list_apps,
            commands::apps::resolve_icons,
            commands::apps::launch,
            commands::apps::icon_tints,
            set_tray_labels,
            commands::apps::launch_as_admin,
            commands::apps::open_file_location,
            commands::apps::resolve_drop,
            commands::apps::list_folder,
            commands::apps::list_recent_files,
            commands::dock::resize_dock,
            commands::dock::list_monitors,
            commands::dock::set_dock_focusable,
            commands::dock::set_taskbar_hidden,
            commands::dock::quit_app,
            commands::dock::set_memory_saver,
            commands::windows_cmd::get_running,
            commands::windows_cmd::activate_window,
            commands::windows_cmd::minimize_window,
            commands::windows_cmd::close_window,
            commands::windows_cmd::show_window_previews,
            commands::windows_cmd::hide_window_previews,
            commands::system_cmd::get_system_status,
            commands::system_cmd::set_volume,
            commands::system_cmd::open_recycle_bin,
            commands::system_cmd::empty_recycle_bin,
            commands::system_cmd::get_wallpaper_accent,
            commands::audio::list_app_audio,
            commands::audio::get_app_audio,
            commands::audio::set_app_audio,
            commands::audio::nudge_app_volume,
            commands::audio::toggle_app_mute,
            commands::audio::list_audio_devices,
            commands::audio::set_app_output_device,
            commands::modes::enable_modes,
            commands::modes::create_mode,
            commands::modes::rename_mode,
            commands::modes::delete_mode,
            commands::modes::switch_mode,
            commands::modes::capture_workspace,
            commands::modes::restore_workspace,
            commands::modes::clear_workspace,
            commands::modes::set_mode_apps,
            commands::modes::set_auto_switch,
            commands::modes::set_restore_workspace_on_switch,
            commands::modes::foreground_changed,
            commands::widgets::widget_desktop_bounds,
            commands::widgets::open_widget_layer,
            commands::widgets::close_widget_layer,
            commands::widgets::set_widget_hit_rects,
            commands::widgets::set_widget_drag_mode,
            commands::widgets::enable_widgets,
            commands::widgets::add_widget,
            commands::widgets::remove_widget,
            commands::widgets::place_widget,
            commands::widgets::style_widget,
            commands::widgets::allow_weather_network,
            commands::widgets::widget_system_load,
            commands::widgets::widget_now_playing,
            commands::widgets::widget_media_control,
        ])
        .build(tauri::generate_context!())
        .expect("error while building Aero Dock")
        .run(|_app, event| {
            // leaving? give the user their taskbar back
            if let tauri::RunEvent::ExitRequested { .. } = event {
                // always restore, not only when the pref is on: the user may
                // have toggled it off mid-session without the bar coming back
                platform::windows::taskbar::restore_taskbar();
                // and hand back any screen space the dock reserved
                platform::windows::appbar::release();
            }
        });
}

/// Tray icon: the dock's home base. Left-click toggles dock visibility;
/// the menu covers show/hide, settings, and quit.
/// The tray menu's items, kept so the frontend can relabel them in the
/// interface language. Order: toggle, settings, support, quit.
struct TrayItems(parking_lot::Mutex<Option<[tauri::menu::MenuItem<tauri::Wry>; 4]>>);

#[derive(serde::Deserialize)]
struct TrayLabels {
    toggle: String,
    settings: String,
    support: String,
    quit: String,
}

/// Relabel the tray menu. The text comes from the same catalog as the rest
/// of the interface, so a translation only ever has to be made in one place.
#[tauri::command]
fn set_tray_labels(app: tauri::AppHandle, labels: TrayLabels) -> crate::core::AeroResult<()> {
    let Some(items) = app.try_state::<TrayItems>() else {
        return Ok(());
    };
    if let Some(items) = items.0.lock().as_ref() {
        let texts = [&labels.toggle, &labels.settings, &labels.support, &labels.quit];
        for (item, text) in items.iter().zip(texts) {
            // a translation that left a label blank keeps the old one
            if !text.trim().is_empty() {
                item.set_text(text)?;
            }
        }
    }
    Ok(())
}

/// Where the support link points. Kept in step with `KOFI_URL` in
/// `src/links.ts`, which is what the windows themselves use.
const KOFI_URL: &str = "https://ko-fi.com/theagencymge";

fn setup_tray(app: &tauri::App) -> tauri::Result<()> {
    use tauri::menu::{Menu, MenuItem, PredefinedMenuItem};
    use tauri::tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent};

    let toggle = MenuItem::with_id(app, "toggle", "Show/hide dock", true, None::<&str>)?;
    let settings = MenuItem::with_id(app, "settings", "Settings…", true, None::<&str>)?;
    let support = MenuItem::with_id(app, "support", "Support Aero Dock ☕", true, None::<&str>)?;
    let quit = MenuItem::with_id(app, "quit", "Quit Aero Dock", true, None::<&str>)?;
    let separator = PredefinedMenuItem::separator(app)?;
    let menu = Menu::with_items(app, &[&toggle, &settings, &support, &separator, &quit])?;
    app.manage(TrayItems(parking_lot::Mutex::new(Some([
        toggle.clone(),
        settings.clone(),
        support.clone(),
        quit.clone(),
    ]))));

    fn toggle_dock(app: &tauri::AppHandle) {
        // a deliberate show or hide outranks the fullscreen watcher
        platform::windows::fullscreen::forget_hidden();
        if let Some(w) = app.get_webview_window("dock") {
            match w.is_visible() {
                Ok(true) => {
                    let _ = w.hide();
                }
                _ => {
                    let _ = w.show();
                }
            }
        }
    }

    TrayIconBuilder::with_id("aero-dock-tray")
        .icon(
            app.default_window_icon()
                .expect("bundle has a default icon")
                .clone(),
        )
        .tooltip("Aero Dock (right-click for menu)")
        .menu(&menu)
        .show_menu_on_left_click(false)
        .on_menu_event(|app, event| match event.id.as_ref() {
            "toggle" => toggle_dock(app),
            "settings" => {
                let app = app.clone();
                tauri::async_runtime::spawn(async move {
                    if let Err(e) = commands::settings::open_settings(app).await {
                        log::error!("open settings from tray failed: {e}");
                    }
                });
            }
            "support" => {
                // the shell opens it in whatever browser the user uses;
                // nothing external is ever loaded into our own windows
                if let Err(e) = commands::apps::launch_target(KOFI_URL) {
                    log::warn!("could not open the support page: {e}");
                }
            }
            "quit" => commands::dock::quit_app(app.clone()),
            _ => {}
        })
        .on_tray_icon_event(|tray, event| {
            if let TrayIconEvent::Click {
                button: MouseButton::Left,
                button_state: MouseButtonState::Up,
                ..
            } = event
            {
                toggle_dock(tray.app_handle());
            }
        })
        .build(app)?;
    Ok(())
}
