//! Reserving the dock's strip of the screen, so maximized windows stop at
//! the dock instead of sliding underneath it.
//!
//! This is the same mechanism the Windows taskbar uses: an "appbar" asks the
//! shell for a strip along one edge, and the shell takes that strip out of
//! the work area every other window is laid out in. The dock window itself
//! is registered, with no callback message, because nothing here needs the
//! shell's notifications: the strip only changes when the dock's own
//! settings or the monitor do, and both already reposition the dock.
//!
//! The reservation must always be handed back. It is released on quit, on
//! the exit event, whenever the setting goes off, and whenever auto-hide is
//! on, since a dock that slides away has nothing to reserve.

use std::sync::atomic::{AtomicBool, AtomicIsize, Ordering};

use parking_lot::Mutex;
use windows::Win32::Foundation::{HWND, RECT};
use windows::Win32::UI::Shell::{
    SHAppBarMessage, ABE_BOTTOM, ABE_LEFT, ABE_RIGHT, ABE_TOP, ABM_NEW, ABM_QUERYPOS,
    ABM_REMOVE, ABM_SETPOS, APPBARDATA,
};

use crate::core::settings::DockEdge;

static REGISTERED: AtomicBool = AtomicBool::new(false);
static OWNER: AtomicIsize = AtomicIsize::new(0);

/// The last strip asked for, so an unchanged request does not make the
/// shell recompute the work area and re-lay out every window again.
static LAST: Mutex<Option<Request>> = Mutex::new(None);

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
struct Request {
    edge: DockEdge,
    monitor: (i32, i32, i32, i32),
    thickness: i32,
    granted: (i32, i32, i32, i32),
}

fn data(hwnd: HWND) -> APPBARDATA {
    APPBARDATA {
        cbSize: std::mem::size_of::<APPBARDATA>() as u32,
        hWnd: hwnd,
        ..Default::default()
    }
}

fn abe(edge: DockEdge) -> u32 {
    match edge {
        DockEdge::Bottom => ABE_BOTTOM,
        DockEdge::Top => ABE_TOP,
        DockEdge::Left => ABE_LEFT,
        DockEdge::Right => ABE_RIGHT,
    }
}

/// The strip along `edge` of `monitor`, `thickness` deep. Pure, so the
/// geometry can be tested without asking the shell for anything.
pub fn strip(edge: DockEdge, monitor: RECT, thickness: i32) -> RECT {
    let t = thickness.max(0);
    match edge {
        DockEdge::Bottom => RECT { top: monitor.bottom - t, ..monitor },
        DockEdge::Top => RECT { bottom: monitor.top + t, ..monitor },
        DockEdge::Left => RECT { right: monitor.left + t, ..monitor },
        DockEdge::Right => RECT { left: monitor.right - t, ..monitor },
    }
}

/// After the shell has moved a proposed strip out of other appbars' way,
/// restore its depth from the edge it ended up on. The shell only promises
/// to move the outer edge; the inner one is ours to set.
pub fn refit(edge: DockEdge, moved: RECT, thickness: i32) -> RECT {
    let t = thickness.max(0);
    match edge {
        DockEdge::Bottom => RECT { top: moved.bottom - t, ..moved },
        DockEdge::Top => RECT { bottom: moved.top + t, ..moved },
        DockEdge::Left => RECT { right: moved.left + t, ..moved },
        DockEdge::Right => RECT { left: moved.right - t, ..moved },
    }
}

fn key(r: RECT) -> (i32, i32, i32, i32) {
    (r.left, r.top, r.right, r.bottom)
}

/// What a reservation came back with.
pub struct Granted {
    /// The strip the shell granted. Can sit inward of the monitor edge when
    /// another appbar (usually the Windows taskbar) is already on that edge.
    pub strip: RECT,
    /// The shell was asked for something new, so the work area is about to
    /// change. Windows then pulls windows back inside the new work area,
    /// the dock included, so its position has to be applied again once that
    /// has happened.
    pub changed: bool,
}

/// Reserve `thickness` physical pixels along `edge` of `monitor` for the
/// window `hwnd`.
pub fn reserve(hwnd: HWND, edge: DockEdge, monitor: RECT, thickness: i32) -> Option<Granted> {
    let mut last = LAST.lock();
    if let Some(prev) = *last {
        if REGISTERED.load(Ordering::Acquire)
            && prev.edge == edge
            && prev.monitor == key(monitor)
            && prev.thickness == thickness
        {
            let (left, top, right, bottom) = prev.granted;
            return Some(Granted { strip: RECT { left, top, right, bottom }, changed: false });
        }
    }

    unsafe {
        if !REGISTERED.load(Ordering::Acquire) {
            let mut abd = data(hwnd);
            if SHAppBarMessage(ABM_NEW, &mut abd) == 0 {
                log::warn!("the shell refused to register the dock as an appbar");
                return None;
            }
            REGISTERED.store(true, Ordering::Release);
            OWNER.store(hwnd.0 as isize, Ordering::Release);
        }

        let mut abd = data(hwnd);
        abd.uEdge = abe(edge);
        abd.rc = strip(edge, monitor, thickness);
        SHAppBarMessage(ABM_QUERYPOS, &mut abd);
        abd.rc = refit(edge, abd.rc, thickness);
        SHAppBarMessage(ABM_SETPOS, &mut abd);

        *last = Some(Request {
            edge,
            monitor: key(monitor),
            thickness,
            granted: key(abd.rc),
        });
        Some(Granted { strip: abd.rc, changed: true })
    }
}

/// Give the strip back. Safe to call any number of times, including when
/// nothing was ever reserved.
pub fn release() {
    if !REGISTERED.swap(false, Ordering::AcqRel) {
        return;
    }
    let owner = OWNER.swap(0, Ordering::AcqRel);
    *LAST.lock() = None;
    let mut abd = data(HWND(owner as *mut _));
    unsafe {
        SHAppBarMessage(ABM_REMOVE, &mut abd);
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    const MON: RECT = RECT { left: 0, top: 0, right: 1920, bottom: 1080 };

    #[test]
    fn each_edge_takes_a_strip_of_the_right_depth() {
        assert_eq!(key(strip(DockEdge::Bottom, MON, 80)), (0, 1000, 1920, 1080));
        assert_eq!(key(strip(DockEdge::Top, MON, 80)), (0, 0, 1920, 80));
        assert_eq!(key(strip(DockEdge::Left, MON, 80)), (0, 0, 80, 1080));
        assert_eq!(key(strip(DockEdge::Right, MON, 80)), (1840, 0, 1920, 1080));
    }

    #[test]
    fn a_strip_pushed_inward_keeps_its_depth() {
        // the shell moved a bottom strip up above a 48px taskbar
        let moved = RECT { left: 0, top: 952, right: 1920, bottom: 1032 };
        let fixed = refit(DockEdge::Bottom, moved, 80);
        assert_eq!(fixed.bottom - fixed.top, 80);
        assert_eq!(fixed.bottom, 1032);
    }

    #[test]
    fn a_negative_depth_reserves_nothing() {
        let r = strip(DockEdge::Bottom, MON, -5);
        assert_eq!(r.top, r.bottom);
    }

    #[test]
    fn releasing_with_nothing_reserved_is_harmless() {
        release();
        release();
        assert!(!REGISTERED.load(Ordering::Acquire));
    }
}
