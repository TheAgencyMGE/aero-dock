/**
 * A single dock icon: cursor-distance magnification, hover label,
 * launch bounce, idle float. All motion is springs on transform.
 */

import {
  animate,
  motion,
  useMotionValue,
  useSpring,
  useTransform,
  type MotionStyle,
  type MotionValue,
} from "motion/react";
import { useCallback, useEffect, useRef, useState } from "react";
import { springs } from "../../engine/animation/springs";
import { effectsBus } from "../../engine/effects/effectsBus";
import type { DockEdge } from "../../ipc/types";
import type { DockItemView } from "../../state/dockStore";
import { exeKey, useAppAudio } from "../../state/audioStore";
import { useRunning } from "../../state/runningStore";
import { useDockIcons } from "../../state/dockStore";
import { useMenu } from "./menuStore";
import { t } from "../../i18n";

interface DockIconProps {
  item: DockItemView;
  /** Cursor position along the dock axis; Infinity = cursor away. */
  mouseAxis: MotionValue<number>;
  iconSize: number;
  magnify: boolean;
  magScale: number;
  vertical: boolean;
  edge: DockEdge;
  /** A reorder drag is in progress somewhere in the dock. */
  dragging: boolean;
  index: number;
  onLaunch: (item: DockItemView, target?: HTMLElement) => void;
  onContext: (item: DockItemView, target: HTMLElement) => void;
  /** Fired after dwelling on an icon that has open windows. */
  onHoverPreview: (item: DockItemView, target: HTMLElement) => void;
  /** Bounce when the app asks for attention. */
  attentionBounce: boolean;
}

const PREVIEW_DWELL_MS = 550;
/** An app asking for attention gets a few hops, then the indicator stays
 *  amber until it is looked at. Bouncing forever would be a nag. */
const ATTENTION_HOPS = 4;
const ATTENTION_GAP_MS = 900;
/** How long a scroll keeps the window previews away. Matches the volume
 *  indicator's own lifetime so the two never overlap. */
const VOLUME_PREVIEW_MUTE_MS = 1500;

/** Speaker with the waves dropped when muted, drawn to match the glass
 *  controls rather than a font glyph. */
function Speaker({ muted }: { muted: boolean }) {
  return (
    <svg viewBox="0 0 16 16" className="dock-volume-icon" aria-hidden>
      <path
        d="M3.4 6.2h2.2L8.4 3.6v8.8L5.6 9.8H3.4z"
        fill="currentColor"
        stroke="currentColor"
        strokeWidth="1.1"
        strokeLinejoin="round"
      />
      {muted ? (
        <path
          d="M10.6 6.2l3.2 3.6M13.8 6.2l-3.2 3.6"
          stroke="currentColor"
          strokeWidth="1.4"
          strokeLinecap="round"
          fill="none"
        />
      ) : (
        <>
          <path d="M10.5 5.9a3 3 0 0 1 0 4.2" stroke="currentColor" strokeWidth="1.3" fill="none" strokeLinecap="round" />
          <path d="M12.4 4.3a5.6 5.6 0 0 1 0 7.4" stroke="currentColor" strokeWidth="1.3" fill="none" strokeLinecap="round" />
        </>
      )}
    </svg>
  );
}

/** Icons grow away from the edge the dock sits on. */
const GROW_FROM: Record<DockEdge, string> = {
  bottom: "50% 100%",
  top: "50% 0%",
  left: "0% 50%",
  right: "100% 50%",
};

/** Tooltip entrance offset: the pill drifts in from the dock's edge.
 * Centering lives in CSS `translate` because motion owns `transform`. */
function labelFrom(edge: DockEdge): { x: number; y: number } {
  switch (edge) {
    case "bottom":
      return { x: 0, y: 6 };
    case "top":
      return { x: 0, y: -6 };
    case "left":
      return { x: -6, y: 0 };
    case "right":
      return { x: 6, y: 0 };
  }
}

export function DockIcon({
  item,
  mouseAxis,
  iconSize,
  magnify,
  magScale,
  vertical,
  edge,
  dragging,
  index,
  onLaunch,
  onContext,
  onHoverPreview,
  attentionBounce,
}: DockIconProps) {
  const ref = useRef<HTMLButtonElement>(null);
  const [hovered, setHovered] = useState(false);
  // a flyout already names what you're pointing at, and the pill would
  // otherwise float over its bottom edge
  const flyoutOpen = useMenu((m) => m.item !== null);
  const dwellTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  // While the volume is being adjusted the window previews stay out of the
  // way. They are a hover affordance, and a deliberate scroll outranks one.
  const previewMutedUntil = useRef(0);

  // per-app audio: scroll to change, middle-click to mute
  const audio = useAppAudio((a) => a.levels[exeKey(item.audioExe)]);
  const audioTick = useAppAudio((a) => a.tick);
  const nudgeVolume = useAppAudio((a) => a.nudge);
  const toggleMute = useAppAudio((a) => a.toggleMute);
  // `audioTick` is read so the indicator re-renders when its timer runs out
  void audioTick;
  const adjusting = useAppAudio.getState().isVisible(item.audioExe) && audio !== undefined;

  // distance from cursor to this icon's center along the dock axis
  const distance = useTransform(mouseAxis, (cursor) => {
    const el = ref.current;
    if (!el || !Number.isFinite(cursor)) return Infinity;
    const rect = el.getBoundingClientRect();
    const center = vertical ? rect.top + rect.height / 2 : rect.left + rect.width / 2;
    return cursor - center;
  });

  const reach = iconSize * 2.6;
  const peak = magnify ? magScale : 1;
  const targetWidth = useTransform(distance, [-reach, 0, reach], [
    iconSize,
    iconSize * peak,
    iconSize,
  ]);
  const width = useSpring(targetWidth, springs.magnify);
  // Magnification used to animate only the slot's width. The slot keeps its
  // height and the image letterboxes, so icons spread apart without ever
  // growing (#13). The width still drives the spreading; the icon itself is
  // scaled from the dock edge by the same amount, so it grows and stays square.
  const scale = useTransform(width, (w) => w / iconSize);
  // How far past the slot the magnified icon reaches, so the hover label can
  // sit above the icon rather than inside it.
  const lift = useTransform(width, (w) => `${Math.max(0, w - iconSize)}px`);

  // When a drag starts, every icon springs back to its base size. Letting
  // that animate resizes tiles under the cursor mid-drag, which is a big
  // part of what felt like lag, so jump straight to the end value.
  useEffect(() => {
    if (dragging) width.jump(iconSize);
  }, [dragging, iconSize, width]);

  // launch bounce (offset perpendicular to the dock edge); idle float
  // is pure CSS on the inner wrapper — zero JS per frame
  const bounce = useMotionValue(0);
  const y = useTransform(bounce, (b) => (vertical ? 0 : b));
  const x = useTransform(bounce, (b) => (vertical ? b : 0));

  // The hover glow takes the icon's own colour, as Windows 7's taskbar did.
  const tint = useDockIcons((d) => d.iconTints[item.target]);

  // An app flashed its taskbar button. The store clears this the moment
  // the app comes to the front.
  const asking = useRunning((r) => item.windows.some((w) => r.attention[w.hwnd] !== undefined));
  useEffect(() => {
    if (!asking || !attentionBounce) return;
    let stopped = false;
    let hops = 0;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const hop = () => {
      if (stopped) return;
      animate(bounce, vertical ? -12 : -18, springs.bounce).then(() => {
        animate(bounce, 0, springs.bounce);
        hops += 1;
        if (!stopped && hops < ATTENTION_HOPS) timer = setTimeout(hop, ATTENTION_GAP_MS);
      });
    };
    hop();
    return () => {
      stopped = true;
      clearTimeout(timer);
    };
  }, [asking, attentionBounce, bounce, vertical]);

  const handleClick = useCallback(
    (e: React.MouseEvent<HTMLButtonElement>) => {
      // water-drop bounce away from the edge, then settle
      animate(bounce, vertical ? -14 : -22, springs.bounce).then(() =>
        animate(bounce, 0, springs.bounce),
      );
      const r = e.currentTarget.getBoundingClientRect();
      const cx = r.left + r.width / 2;
      const win = { winW: window.innerWidth, winH: window.innerHeight };
      effectsBus.emit("ripple", { x: cx, y: r.bottom - 4, ...win });
      if (item.windows.length === 0 && item.kind !== "folder") {
        effectsBus.emit("burst", { x: cx, y: r.top + r.height / 2, ...win });
      }
      onLaunch(item, e.currentTarget);
    },
    [bounce, item, onLaunch, vertical],
  );

  const initial = item.name.trim().charAt(0).toUpperCase() || "?";

  return (
    <motion.button
      ref={ref}
      className="dock-icon"
      data-tinted={Boolean(tint)}
      style={
        vertical
          ? ({ height: width, width: "var(--icon-size)", x, y, "--mag-lift": lift, ...(tint ? { "--hot": tint } : {}) } as MotionStyle)
          : ({ width, x, y, "--mag-lift": lift, ...(tint ? { "--hot": tint } : {}) } as MotionStyle)
      }
      onMouseMove={(e) => {
        // the glow follows the pointer across the icon, brightest under it
        const r = e.currentTarget.getBoundingClientRect();
        const along = vertical ? (e.clientY - r.top) / r.height : (e.clientX - r.left) / r.width;
        e.currentTarget.style.setProperty("--hot-at", `${Math.round(Math.min(1, Math.max(0, along)) * 100)}%`);
      }}
      onClick={handleClick}
      onContextMenu={(e) => {
        e.preventDefault();
        onContext(item, e.currentTarget);
      }}
      onWheel={(e) => {
        // one notch per detent, up scrolls louder
        const notches = -Math.sign(e.deltaY);
        if (notches === 0) return;
        // a preview opened by hovering would sit right on top of the
        // readout, so retire it and keep it away while the pill is up
        clearTimeout(dwellTimer.current);
        previewMutedUntil.current = Date.now() + VOLUME_PREVIEW_MUTE_MS;
        const m = useMenu.getState();
        if (m.kind === "windows" && m.item?.id === item.id) m.close();
        void nudgeVolume(item.audioExe, notches);
      }}
      onMouseDown={(e) => {
        // stop the middle-button autoscroll cursor appearing
        if (e.button === 1) e.preventDefault();
      }}
      onAuxClick={(e) => {
        if (e.button !== 1) return;
        e.preventDefault();
        void toggleMute(item.audioExe);
      }}
      onMouseEnter={(e) => {
        setHovered(true);
        const m = useMenu.getState();
        if (m.kind === "windows" && m.item?.id === item.id) {
          // back onto the icon that owns the open preview: keep it
          m.cancelScheduledClose();
        } else if (item.windows.length > 0) {
          const el = e.currentTarget;
          dwellTimer.current = setTimeout(() => {
            if (Date.now() < previewMutedUntil.current) return;
            onHoverPreview(item, el);
          }, PREVIEW_DWELL_MS);
        }
      }}
      onMouseLeave={() => {
        setHovered(false);
        clearTimeout(dwellTimer.current);
        // leaving the icon that owns the open preview: dismiss it soon
        // unless the cursor lands on the flyout itself
        const m = useMenu.getState();
        if (m.kind === "windows" && m.item?.id === item.id) {
          m.scheduleClose(450);
        }
      }}
      aria-label={item.name}
    >
      {adjusting && audio ? (
        <motion.span
          className="dock-label dock-volume-pill"
          data-edge={edge}
          initial={{ opacity: 0, scale: 0.9, ...labelFrom(edge) }}
          animate={{ opacity: 1, scale: 1, x: 0, y: 0 }}
          transition={springs.bloom}
        >
          <Speaker muted={audio.muted} />
          <span className="dock-volume-value">
            {audio.muted ? t("dock.muted") : `${audio.volume}%`}
          </span>
          <span className="dock-volume-track" aria-hidden>
            <span
              className="dock-volume-fill"
              style={{ width: `${audio.muted ? 0 : audio.volume}%` }}
            />
          </span>
        </motion.span>
      ) : (
        hovered &&
        !flyoutOpen &&
        !dragging && (
          <motion.span
            className="dock-label"
            data-edge={edge}
            initial={{ opacity: 0, scale: 0.9, ...labelFrom(edge) }}
            animate={{ opacity: 1, scale: 1, x: 0, y: 0 }}
            transition={springs.bloom}
          >
            {item.name}
          </motion.span>
        )
      )}
      <motion.span
        className="dock-icon-scale"
        style={{ scale, transformOrigin: GROW_FROM[edge] }}
      >
      <span
        className="dock-icon-float"
        style={{ animationDelay: `${(index * -0.9).toFixed(2)}s` }}
      >
        {item.kind === "stack" ? (
          <span className="dock-stack">
            {item.children.slice(0, 4).map((child, i) =>
              item.childIcons[i] ? (
                <img key={child.id} src={item.childIcons[i]!} alt="" draggable={false} />
              ) : (
                <span key={child.id} className="dock-stack-slot" />
              ),
            )}
          </span>
        ) : item.iconSrc ? (
          <img src={item.iconSrc} alt="" draggable={false} />
        ) : (
          <span className="dock-icon-glyph">{initial}</span>
        )}
      </span>
      {audio?.muted && (
        <span className="dock-muted-badge" title={t("dock.appMuted", { name: item.name })}>
          <Speaker muted />
        </span>
      )}
      </motion.span>
      {item.windows.length > 0 && (
        <span className="dock-indicator" data-focused={item.focused} data-attention={asking} />
      )}
    </motion.button>
  );
}
