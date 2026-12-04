//! Dock window geometry. The frontend measures its content (which changes
//! with icon count, size, and magnification headroom) and asks Rust to fit
//! the OS window; Rust owns edge/monitor math so the window always lands
//! inside the target monitor's work area.

use parking_lot::Mutex;
use tauri::{AppHandle, Manager, PhysicalPosition, PhysicalSize};

use crate::core::settings::{DockEdge, SettingsStore};
use crate::core::{AeroError, AeroResult};
use crate::platform::windows::monitors::{enumerate_monitors, pick_monitor, MonitorInfoEx};

/// Last content size requested by the frontend, in logical pixels.
pub struct DockGeometry {
    content_size: Mutex<(f64, f64)>,
}

impl Default for DockGeometry {
    fn default() -> Self {
        Self {
            // sensible pre-first-measure footprint
            content_size: Mutex::new((720.0, 160.0)),
        }
    }
}

/// Frontend reports its content size; window is resized and repositioned.
#[tauri::command]
pub fn resize_dock(app: AppHandle, width: f64, height: f64) -> AeroResult<()> {
    let geometry = app.state::<DockGeometry>();
    *geometry.content_size.lock() = (width.max(1.0), height.max(1.0));
    position_dock(&app)
}

/// Recompute and apply the dock window's position from current settings.
/// Called on resize requests, settings changes, and WM_DISPLAYCHANGE.
pub fn position_dock(app: &AppHandle) -> AeroResult<()> {
    let settings = app.state::<SettingsStore>().get();
    let geometry = app.state::<DockGeometry>();
    let (logical_w, logical_h) = *geometry.content_size.lock();

    let monitors = enumerate_monitors()?;
    let monitor = pick_monitor(&monitors, settings.dock.monitor.as_deref());

    let scale = monitor.scale;
    let margin = if settings.dock.floating {
        (settings.dock.floating_margin as f64 * scale).round() as i32
    } else {
        0
    };

    let w = (logical_w * scale).round() as i32;
    let h = (logical_h * scale).round() as i32;

    let window = app
        .get_webview_window("dock")
        .ok_or_else(|| AeroError::other("dock window missing"))?;

    // Reserving space makes the strip come out of the work area, so the
    // dock is anchored to the strip it was granted rather than the work
    // area. Anchoring to the work area would move the dock off its own
    // reservation and leave an empty band where it used to be.
    let reserve = settings.dock.reserve_space && !settings.dock.auto_hide;
    let (x, y) = match reserve.then(|| reserved_strip(&window, monitor, settings.dock.edge, settings.dock.icon_size, margin)).flatten() {
        Some(granted) => {
            if granted.changed {
                // The shell shrinks the work area after this returns, and
                // Windows pulls the dock back inside it, off its own strip.
                // Put it back once that has happened. The second pass finds
                // the reservation unchanged, so this cannot loop.
                let app = app.clone();
                std::thread::spawn(move || {
                    std::thread::sleep(std::time::Duration::from_millis(350));
                    if let Err(e) = position_dock(&app) {
                        log::warn!("could not settle the dock on its strip: {e}");
                    }
                });
            }
            place_in_strip(monitor, settings.dock.edge, w, h, margin, granted.strip)
        }
        None => {
            #[cfg(windows)]
            crate::platform::windows::appbar::release();
            place_on_edge(monitor, settings.dock.edge, w, h, margin)
        }
    };

    window.set_size(PhysicalSize::new(w.max(1) as u32, h.max(1) as u32))?;
    window.set_position(PhysicalPosition::new(x, y))?;
    Ok(())
}

/// Logical padding across the bar, matching PAD_CROSS in DockBar.tsx.
const BAR_PAD_CROSS: f64 = 10.0;

/// The depth of strip to reserve: the bar at rest plus its margin. Only the
/// bar, not the window, which is taller to leave room for magnified icons
/// and tooltips that should never take space from other apps.
pub fn reserved_depth(icon_size: u32, scale: f64, margin: i32) -> i32 {
    ((icon_size as f64 + BAR_PAD_CROSS * 2.0) * scale).round() as i32 + margin
}

#[cfg(windows)]
fn reserved_strip(
    window: &tauri::WebviewWindow,
    monitor: &MonitorInfoEx,
    edge: DockEdge,
    icon_size: u32,
    margin: i32,
) -> Option<crate::platform::windows::appbar::Granted> {
    let hwnd = windows::Win32::Foundation::HWND(window.hwnd().ok()?.0);
    let b = monitor.bounds;
    let bounds = windows::Win32::Foundation::RECT {
        left: b.x,
        top: b.y,
        right: b.x + b.width,
        bottom: b.y + b.height,
    };
    crate::platform::windows::appbar::reserve(
        hwnd,
        edge,
        bounds,
        reserved_depth(icon_size, monitor.scale, margin),
    )
}

#[cfg(not(windows))]
fn reserved_strip(
    _: &tauri::WebviewWindow,
    _: &MonitorInfoEx,
    _: DockEdge,
    _: u32,
    _: i32,
) -> Option<crate::platform::windows::appbar::Granted> {
    None
}

/// Placement while reserving: the bar sits on the outer edge of the strip
/// it was granted, and stays centred along the dock axis.
fn place_in_strip(
    monitor: &MonitorInfoEx,
    edge: DockEdge,
    w: i32,
    h: i32,
    margin: i32,
    strip: windows::Win32::Foundation::RECT,
) -> (i32, i32) {
    let wa = monitor.work_area;
    match edge {
        DockEdge::Bottom => (wa.x + (wa.width - w) / 2, strip.bottom - h - margin),
        DockEdge::Top => (wa.x + (wa.width - w) / 2, strip.top + margin),
        DockEdge::Left => (strip.left + margin, wa.y + (wa.height - h) / 2),
        DockEdge::Right => (strip.right - w - margin, wa.y + (wa.height - h) / 2),
    }
}

/// Pure placement math: center the dock along the chosen work-area edge.
fn place_on_edge(
    monitor: &MonitorInfoEx,
    edge: DockEdge,
    w: i32,
    h: i32,
    margin: i32,
) -> (i32, i32) {
    let wa = monitor.work_area;
    match edge {
        DockEdge::Bottom => (wa.x + (wa.width - w) / 2, wa.y + wa.height - h - margin),
        DockEdge::Top => (wa.x + (wa.width - w) / 2, wa.y + margin),
        DockEdge::Left => (wa.x + margin, wa.y + (wa.height - h) / 2),
        DockEdge::Right => (wa.x + wa.width - w - margin, wa.y + (wa.height - h) / 2),
    }
}

/// List monitors so the settings UI can offer a monitor picker.
#[tauri::command]
pub fn list_monitors() -> AeroResult<Vec<MonitorInfoEx>> {
    enumerate_monitors()
}

/// Auto-hide the Windows taskbar (Aero Dock becomes the bar) or restore
/// it. Repositions the dock afterwards because the work area changes.
#[tauri::command]
pub async fn set_taskbar_hidden(app: AppHandle, hidden: bool) -> AeroResult<()> {
    crate::platform::windows::taskbar::set_taskbar_autohide(hidden);
    // the shell animates the taskbar away; re-measure once it settles
    tokio_sleep(600).await;
    position_dock(&app)
}

async fn tokio_sleep(ms: u64) {
    tauri::async_runtime::spawn_blocking(move || {
        std::thread::sleep(std::time::Duration::from_millis(ms))
    })
    .await
    .ok();
}

/// Shut Aero Dock down for real, from anywhere in the UI.
///
/// The taskbar is restored here as well as in the exit handler. Quitting
/// is the one action where leaving the shell taskbar hidden would strand
/// someone with no way back, so it is worth doing twice.
#[tauri::command]
pub fn quit_app(app: AppHandle) {
    crate::platform::windows::taskbar::restore_taskbar();
    crate::platform::windows::appbar::release();
    app.exit(0);
}

/// Let the dock take keyboard focus (search overlay) or give its
/// focus-immunity back when the overlay closes.
#[tauri::command]
pub fn set_dock_focusable(app: AppHandle, focusable: bool) -> AeroResult<()> {
    let window = app
        .get_webview_window("dock")
        .ok_or_else(|| AeroError::other("dock window missing"))?;
    let hwnd = window.hwnd()?;
    crate::platform::windows::dock_window::set_no_activate(
        windows::Win32::Foundation::HWND(hwnd.0),
        !focusable,
    )?;
    if focusable {
        window.set_focus()?;
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::platform::windows::monitors::Rect;

    fn monitor() -> MonitorInfoEx {
        MonitorInfoEx {
            name: r"\\.\DISPLAY1".into(),
            bounds: Rect { x: 0, y: 0, width: 2560, height: 1440 },
            work_area: Rect { x: 0, y: 0, width: 2560, height: 1392 }, // 48px taskbar
            scale: 1.25,
            is_primary: true,
        }
    }

    #[test]
    fn bottom_edge_sits_above_taskbar() {
        let (x, y) = place_on_edge(&monitor(), DockEdge::Bottom, 800, 200, 10);
        assert_eq!(x, (2560 - 800) / 2);
        assert_eq!(y, 1392 - 200 - 10);
    }

    #[test]
    fn the_reserved_depth_is_the_bar_not_the_window() {
        // 48px icons + 10px padding each side = 68, at 125% = 85, + 10px margin
        assert_eq!(reserved_depth(48, 1.25, 10), 95);
        // no margin when flush to the edge
        assert_eq!(reserved_depth(48, 1.0, 0), 68);
    }

    #[test]
    fn a_reserving_dock_sits_on_its_strip_not_above_it() {
        use windows::Win32::Foundation::RECT;
        // work area already shrunk by our own 85px reservation
        let mut m = monitor();
        m.work_area.height = 1392 - 85;
        let strip = RECT { left: 0, top: 1392 - 85, right: 2560, bottom: 1392 };
        let (_, y) = place_in_strip(&m, DockEdge::Bottom, 800, 200, 10, strip);
        // bottom of the window lands on the strip, not on the shrunk work area
        assert_eq!(y + 200 + 10, 1392);
    }

    #[test]
    fn left_edge_centers_vertically() {
        let (x, y) = place_on_edge(&monitor(), DockEdge::Left, 200, 800, 0);
        assert_eq!(x, 0);
        assert_eq!(y, (1392 - 800) / 2);
    }
}

/// Trim or restore the calling window's memory. The dock calls this with
/// `true` when it goes to sleep after a spell with no interaction, and
/// with `false` the moment the cursor comes back.
///
/// Best effort by design: an old WebView2 runtime without the API just
/// keeps its caches, which is what it did before this existed.
#[tauri::command]
pub fn set_memory_saver(webview: tauri::Webview, low: bool) {
    #[cfg(windows)]
    {
        let result = webview.with_webview(move |platform| {
            if let Err(e) =
                crate::platform::windows::memory::set_memory_target(&platform.controller(), low)
            {
                log::debug!("memory target not applied: {e}");
            }
        });
        if let Err(e) = result {
            log::debug!("could not reach the webview: {e}");
        }
    }
    #[cfg(not(windows))]
    let _ = (webview, low);
}
