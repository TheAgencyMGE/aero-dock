/**
 * TypeScript mirrors of the Rust IPC types (src-tauri/src/core/settings.rs,
 * platform/mod.rs, platform/windows/monitors.rs). Keep both sides in sync
 * in the same change, always.
 */

export type DockEdge = "top" | "bottom" | "left" | "right";

export interface DockSettings {
  edge: DockEdge;
  monitor: string | null;
  iconSize: number;
  magnification: boolean;
  magnificationScale: number;
  autoHide: boolean;
  /** Pointer-away delay before the dock slides out, in milliseconds. */
  autoHideDelayMs: number;
  floating: boolean;
  floatingMargin: number;
  showRunningApps: boolean;
  /** Built-in dock controls, each independently hideable. */
  showSearchButton: boolean;
  showSettingsButton: boolean;
  showClock: boolean;
  /** Battery, network, volume and Recycle Bin glyphs. */
  showSystemStatus: boolean;
  /** Live window previews when dwelling on an app with open windows. */
  showWindowPreviews: boolean;
  /** Claim the dock's strip of screen so maximized windows stop at it. */
  reserveSpace: boolean;
  /** Step aside while a fullscreen app or game is in front. */
  hideForFullscreen: boolean;
  /** Bounce an icon when its app asks for attention. */
  attentionBounce: boolean;
}

/** How a surface is rendered. Both are Frutiger Aero; they differ in how
 *  thick the material reads. "aero" is the glossy beveled panel, "liquid"
 *  keeps the palette but renders as a thin lens. */
export type SurfaceStyle = "aero" | "liquid";

export interface AppearanceSettings {
  theme: string;
  transparency: number;
  glassIntensity: number;
  bloomAmount: number;
  reflectionStrength: number;
  /** Windows 7 light streaks on the glass, fixed to the screen. 0..1 */
  glassStreaks: number;
  /** The second colour mixed under the glass tint. 0..1 */
  afterglow: number;
  particleDensity: number;
  scene: string;
  animationSpeed: number;
  wallpaperSync: boolean;
  /** Material for the dock, its flyouts and its controls. */
  dockSurface: SurfaceStyle;
  /** Material for the settings window, independent of the dock. */
  settingsSurface: SurfaceStyle;
}

export type PinKind = "app" | "file" | "folder" | "stack";

export interface PinnedItem {
  id: string;
  kind: PinKind;
  path: string;
  name: string;
  icon: string | null;
  children: PinnedItem[];
}

/** One app's remembered audio inside a mode. */
export interface AppAudioPref {
  exe: string;
  volume: number;
  muted: boolean;
  deviceId: string | null;
}

export type WindowState = "normal" | "minimized" | "maximized";

export interface SnapRect {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

export interface WindowSnapshot {
  exe: string;
  title: string;
  aumid: string | null;
  monitor: string;
  rect: SnapRect;
  state: WindowState;
}

export interface WorkspaceSnapshot {
  windows: WindowSnapshot[];
  /** Unix seconds. 0 means nothing has been saved yet. */
  capturedAt: number;
}

/** One saved way of working: its own pins, layout and per-app audio. */
export interface DockMode {
  id: string;
  name: string;
  glyph: string;
  pinned: PinnedItem[];
  audio: AppAudioPref[];
  workspace: WorkspaceSnapshot;
  autoSwitchApps: string[];
}

export interface ModesSettings {
  enabled: boolean;
  activeId: string;
  modes: DockMode[];
  autoSwitch: boolean;
  restoreWorkspaceOnSwitch: boolean;
}

export type WidgetKind = "clock" | "calendar" | "weather" | "systemStats" | "music";

/** Per-kind settings. Flat and optional so a kind can add one without a
 *  migration; each widget reads only the fields it cares about. */
export interface WidgetOptions {
  seconds: boolean;
  twentyFourHour: boolean;
  analog: boolean;
  latitude: number | null;
  longitude: number | null;
  place: string | null;
  celsius: boolean;
}

/** One widget on the desktop. Position is CSS pixels inside the overlay,
 *  whose origin is the top left of the virtual desktop. */
export interface WidgetInstance {
  id: string;
  kind: WidgetKind;
  x: number;
  y: number;
  width: number;
  height: number;
  opacity: number;
  surface: SurfaceStyle;
  accent: string | null;
  ambient: boolean;
  locked: boolean;
  options: WidgetOptions;
}

export interface WidgetsSettings {
  enabled: boolean;
  widgets: WidgetInstance[];
  /** Weather is the only widget that leaves the machine. */
  allowWeatherNetwork: boolean;
}

/** Appearance changes, all optional so the UI sends only what changed. */
export interface WidgetStyle {
  opacity?: number;
  surface?: SurfaceStyle;
  /** null clears the tint back to the theme accent. */
  accent?: string | null;
  ambient?: boolean;
  locked?: boolean;
  options?: WidgetOptions;
}

export interface DesktopBounds {
  x: number;
  y: number;
  width: number;
  height: number;
}

/** Physical-pixel rectangle the overlay accepts clicks in. */
export interface HitRect {
  x: number;
  y: number;
  width: number;
  height: number;
  radius: number;
}

export interface SystemLoad {
  cpuPercent: number;
  memoryPercent: number;
  memoryUsedMb: number;
  memoryTotalMb: number;
  uptimeSeconds: number;
}

export interface NowPlaying {
  active: boolean;
  title: string;
  artist: string;
  album: string;
  playing: boolean;
  source: string;
}

export type MediaAction = "playpause" | "next" | "previous";

export interface Settings {
  schemaVersion: number;
  dock: DockSettings;
  appearance: AppearanceSettings;
  pinned: PinnedItem[];
  launchAtStartup: boolean;
  hideTaskbar: boolean;
  onboardingComplete: boolean;
  modes: ModesSettings;
  widgets: WidgetsSettings;
  /** Interface language code ("en", "uk", …) or "system" to follow Windows. */
  language: string;
}

export interface AppEntry {
  name: string;
  shortcutPath: string | null;
  targetPath: string;
  args: string;
  icon: string | null;
  source: "start-menu" | "desktop" | "folder" | "apps-folder";
}

export interface Rect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface MonitorInfoEx {
  name: string;
  bounds: Rect;
  workArea: Rect;
  scale: number;
  isPrimary: boolean;
}

export interface WindowInfo {
  hwnd: number;
  title: string;
  exe: string;
  pid: number;
  /** AppUserModelID for UWP windows (hosted by ApplicationFrameHost). */
  aumid: string | null;
}

export interface RunningSnapshot {
  windows: WindowInfo[];
  focused: number;
}

export interface RecentFile {
  name: string;
  path: string;
  icon: string;
  usedAt: number;
}

export interface SystemStatus {
  battery: { present: boolean; percent: number; charging: boolean };
  internet: boolean;
  volume: { available: boolean; level: number; muted: boolean };
  recycleBin: { items: number; bytes: number };
}

/** One app in the Windows volume mixer, rolled up across its sessions. */
export interface AppAudio {
  exe: string;
  path: string;
  name: string;
  /** 0..=100 */
  volume: number;
  muted: boolean;
  sessions: number;
}

/** An output endpoint an app can be sent to. */
export interface AudioDevice {
  id: string;
  name: string;
  isDefault: boolean;
}

/** What a mode switch managed to do. */
export interface SwitchReport {
  modeId: string;
  modeName: string;
  audioApplied: number;
  windowsMoved: number;
  appsLaunched: number;
  settings: Settings;
}

/** What a workspace restore managed to do. */
export interface RestoreReport {
  moved: number;
  launched: number;
  missing: number;
}

/** Windows has no public per-app routing API; this says what happened. */
export interface OutputChoice {
  exe: string;
  deviceId: string | null;
  openedSettings: boolean;
}

/** Where this copy keeps settings.json and the icon cache. */
export interface StorageInfo {
  portable: boolean;
  dataDir: string;
}

/** Event channel names pushed from Rust. */
export const EVENTS = {
  settingsChanged: "settings://changed",
  runningChanged: "apps://running-changed",
  /** An app flashed its taskbar button. Payload: the window's HWND. */
  attention: "apps://attention",
  systemStatus: "system://status",
} as const;
