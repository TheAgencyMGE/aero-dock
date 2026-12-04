/**
 * Pin an element's glass light to the screen rather than to the element.
 *
 * Windows 7 drew its glass streaks as one image stretched over the whole
 * desktop, and every pane of glass showed the part of it behind that pane.
 * That is why the streaks lined up from one window to the next, and why a
 * window dragged across the screen slid underneath the light rather than
 * carrying it along. Here each light layer is told where it sits on the
 * screen, as `--sx` and `--sy`, and offsets its texture by that much.
 *
 * Measured on mount, when the window resizes, and when `deps` change: a
 * widget passes its position, so dragging it re-measures every frame and
 * the streaks hold still while the glass moves under them. Nothing polls.
 */

import { useEffect, type RefObject } from "react";

export function useScreenAnchor(ref: RefObject<HTMLElement | null>, deps: unknown[] = []): void {
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    let last = "";
    const place = () => {
      const r = el.getBoundingClientRect();
      const sx = Math.round(window.screenX + r.left);
      const sy = Math.round(window.screenY + r.top);
      const key = `${sx},${sy}`;
      if (key === last) return;
      last = key;
      el.style.setProperty("--sx", `${sx}px`);
      el.style.setProperty("--sy", `${sy}px`);
    };
    place();
    window.addEventListener("resize", place);
    return () => window.removeEventListener("resize", place);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);
}
