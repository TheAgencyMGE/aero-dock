# Changelog

All notable changes to Aero Dock are documented here.

The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project uses [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [1.4.1] - 2026-12-04

### Added

- **Language support**, which did not make it into 1.4.0. Every piece of
  text in the dock, the settings window, the widgets and the tray menu now
  comes from one catalog, and Settings, then Behavior, has a Language
  choice that follows Windows by default. English is the only language so
  far; CONTRIBUTING.md explains how to add one, and a partial translation
  works, with anything missing shown in English.
- Dates, times and relative times ("5 minutes ago") follow the chosen
  language, and so does the first day of the week in the calendar widget.

## [1.4.0] - 2026-11-27

### Added

- **Reserve the dock's space.** Maximized windows can now stop at the dock
  instead of sliding underneath it, the way they stop at the Windows
  taskbar. Off by default, since turning it on moves every maximized
  window, and set aside while auto-hide is on.
- **The dock steps aside for fullscreen.** Games, fullscreen video and F11
  in a browser no longer have the dock sitting over them. It comes back
  when they close. A maximized window is not mistaken for fullscreen, even
  with the Windows taskbar hidden.
- **Apps that need attention bounce.** When an app flashes its taskbar
  button, its icon hops a few times and its light turns amber until you
  look at it.
- **Weather place search.** Type a town instead of coordinates. It uses
  Open-Meteo's place lookup, the same provider as the weather, and only
  once the weather is allowed to use the network.
- A setting to turn window previews off.
- **Windows 7 glass light.** Soft diagonal streaks across the glass, fixed
  to the screen the way Windows 7 drew them, so they line up from the dock
  to the widgets and stay put while a widget is dragged under them. With
  them, an afterglow: a second colour from each theme rising from the bottom
  of the glass. Both have sliders, and both are gentler under Liquid.
- **The hover glow takes each icon's colour,** and sits under the pointer,
  sliding across as it moves, as the Windows 7 taskbar did.

### Changed

- Text on glass now glows rather than casting a shadow in one direction,
  as Windows 7 wrote on glass: dark text with a white halo in settings,
  light text with a dark halo on the dock and widgets.

### Fixed

- **Magnification did not make icons bigger** (#13). It widened each
  icon's slot, so icons spread apart, but the slot kept its height and the
  image stayed its normal size inside it. Icons now really grow from the
  dock edge, and the hover label rises with them.
- **Window previews appeared offset, then jumped into place** (#14). The
  thumbnails were placed while the preview was still animating open, at a
  spot it had already left. They are now placed once it has settled, and
  the preview opens faster so they arrive sooner.

### Privacy

- Place search is the second thing that can reach the network, behind the
  same switch as the weather itself. It sends only the name you type.

## [1.3.2] - 2026-09-29

### Added

- A support link, for anyone who wants to put something toward continued
  development. It sits beside the title in settings, on a card of its own
  further down, in About next to the GitHub link, and in the tray menu.
  Aero Dock stays free, with no paid tier and nothing held back, and there
  is no prompt on launch and nothing that asks twice.

### Fixed

- **A widget drag that never ended could stop the whole desktop taking
  clicks.** Dragging opens the overlay up so the pointer cannot slip out of
  it, and only the release put it back. If that release never arrived,
  because focus moved or the pointer capture was lost, the overlay kept
  swallowing every click on the desktop. It is now restored whatever
  becomes of the pointer.
- The clickable region went stale when the desktop changed shape. 1.3.1
  resized the overlay but never recalculated which parts of it were solid,
  so after a resolution change parts of the screen could stop responding
  while the overlay held space no widget was in.
- Right-clicking a widget started a drag and carried it off with the
  pointer. Only the primary button moves a widget now.
- Prose in settings wrapped by breaking words in half. The rule suited the
  long file path it was written for and nothing else; paths have their own.
- Corrected what the widget code says about its own coordinates. They are
  offsets from the corner of the overlay, not virtual-desktop positions,
  which matters to anyone taking the multi-monitor work further.

## [1.3.1] - 2026-09-29

### Fixed

- **Weather could reach the network without permission.** Setting
  coordinates was enough to make the widget fetch, so the switch in
  settings decided only what the settings window said, not what the
  widget did. The permission is now checked next to the request itself,
  and a widget that is not allowed says so on its face. This was the
  promise 1.3.0 made in its own release notes, and the code did not keep
  it.
- **"Use theme" did not clear a widget tint.** Clearing sent a null, which
  was indistinguishable from sending nothing at all by the time it reached
  the settings store, so the button did nothing. Clearing and not touching
  are now told apart.
- A widget could be dragged past the edge of the desktop until there was
  nothing left to grab it by. A drag now stops with part of the widget
  still reachable, and the saved position is held to the same rule however
  it was set.
- Resizing past the maximum size snapped back after the drop, because the
  frontend allowed what the settings store then clamped. Both ends now
  agree.
- The widget overlay kept the size of the desktop it was built for, so
  changing resolution or adding a monitor left widgets clipped and clicks
  landing in the wrong place. Its geometry is now rechecked whenever the
  widgets redraw.
- A latitude or longitude that is not a real coordinate is dropped rather
  than sent, where it would only have come back as an error.

## [1.3.0] - 2026-09-25

### Added

- **Aero Widgets.** Glass widgets that sit on the desktop: clock, calendar,
  weather, system stats and a music player. Drag one to move it, drag its
  bottom right corner to resize, and everywhere else on the desktop keeps
  working normally.
- Each widget picks its own material, Classic or Liquid, independently of
  the dock and the settings window, along with its own tint, opacity and
  ambient bubbles.
- The clock has an analogue face with a sweeping second hand or a digital
  readout, 12 or 24 hour. The calendar starts the week where your locale
  starts it. System stats reads processor, memory and uptime. The music
  widget follows whatever Windows is playing and can skip and pause it,
  with no per-app setup.
- Widgets are off until you turn them on, and turning them on adds a clock
  rather than leaving an empty desktop.

### Changed

- The Liquid material can now be applied to any element rather than only a
  whole window, which is what lets a single widget use it.

### Privacy

- Weather is the first and only part of Aero Dock that makes a network
  request, and it takes two deliberate steps to reach that point: adding
  the widget, and allowing it in settings. It then asks Open-Meteo for
  conditions at coordinates you type in, and sends nothing else. There is
  no account and no key. Every other widget runs entirely offline, and the
  rest of the app still makes no network requests at all.

### Notes

- All the widgets share one window rather than taking one each. A second
  webview costs about what the dock costs in memory, so five of them would
  have undone the work in 1.2.1. The shared window covers the whole desktop
  and is given a region matching the widget rectangles, so Windows treats
  it as existing only where a widget actually is.

## [1.2.2] - 2026-09-20

### Changed

- The Liquid material now actually refracts. It bends what is behind it
  through a generated displacement map rather than only blurring, which is
  the difference between glass and frosted plastic. Technique from
  "Liquid Glass in CSS and SVG" by ekino.
- Cards in the settings window carry the refraction, and the bubbles
  behind them are larger so there is something worth bending. Bending a
  smooth gradient only produces another smooth gradient.
- Under Liquid the bubbles hold still and the travelling light sweep stands
  down. Anything moving behind a refracting card forces it to redraw on
  every frame, which costs more than the motion is worth.
- The dock keeps the same rim treatment: one continuous inner glow instead
  of a top bevel, no gloss cap, and more transparency.

### Known limitation

- The dock cannot refract. A backdrop filter can only bend what is painted
  behind it inside the page, and the dock is a transparent window, so
  Windows never hands it the desktop pixels. The dock gets the rim and the
  transparency; the bending happens only in the settings window.

## [1.2.1] - 2026-09-18

### Changed

- Uses much less memory. Measured on the same machine, the dock went from
  about 240 MB to about 180 MB while in use, and to about 140 MB once it
  has been left alone for a minute.
- The dock now renders in software. The GPU process was the single largest
  cost, and most of it was cache. In testing this made no measurable
  difference to CPU use, to the transparent window, or to the ripples, bursts
  and ambient scenes, which still run.
- After 45 seconds with no interaction the dock asks WebView2 to drop its
  caches, and goes back to normal the moment the cursor returns. A WebView2
  runtime too old to support this just keeps its caches, as before.

## [1.2.0] - 2026-09-08

Modes, and the two things a mode is made of.

### Added

- **Per-app audio.** Scroll an app on the dock to change that app's
  volume, middle-click to mute or unmute it, and right-click to pick an
  output. A readout appears while you scroll and a muted app keeps a
  badge so silence never looks like a broken app. This is the same knob
  the Windows volume mixer shows, so the two always agree. An app that
  holds several audio sessions, which is normal for browsers and games,
  is treated as one.
- **Workspace snapshots.** Save which apps are open, where their windows
  sit, how big they are and which monitor they are on, then put it all
  back. Windows that are still open are moved rather than relaunched,
  apps that have closed are opened once, and anything saved on a monitor
  that is no longer plugged in comes back onto a screen that exists
  instead of off the edge of the desktop.
- **Dock Modes.** A mode holds its own pinned apps, its own workspace and
  its own per-app volumes. Switching restores all three from the tile on
  the dock. Modes can also switch on their own: name the apps that belong
  to a mode and bringing one of them to the front loads it. Automatic
  switching changes pins and volumes only, never window positions, so it
  cannot fight the app you just clicked on.
- Settings gained a Modes card for making, renaming, deleting and
  switching modes, and an App volume card that mirrors the dock.
- **Two glass materials.** Classic is the glossy, beveled Aero panel the
  app has always used. Liquid keeps the same palette but renders as thin
  glass: most of the tint leaves the body and the light moves to the rim,
  with deeper corners and no hard gloss cap. The dock and the settings
  window pick their material separately, so either can be glossy while
  the other is a lens. Both start on Classic, so upgrading changes
  nothing on screen; Liquid is one control away in Settings, then Theme.
- Each mode picks its own tile icon from a grid of presets grouped by
  what people name modes after, or any character you type. Without one it
  falls back to the first letter of the mode's name.

### Changed

- Picking an output for an app records the choice on the mode and opens
  the Windows page that performs the routing. Windows has no public API
  for per-application endpoint routing, so the last step is its own.
- The settings file gained a `modes` section. It is dormant on upgrade:
  existing configs load unchanged and the dock behaves exactly as it did
  until Modes is switched on, at which point the current dock becomes the
  first mode.

## [1.1.0] - 2026-09-07

### Added

- A portable build. Unpack the zip anywhere and run it; settings, pinned
  apps and the icon cache go in a `data` folder beside the exe instead of
  `%APPDATA%`, and WebView2 is pointed at that folder too, so a portable
  copy leaves nothing on the host machine. The switch is a `portable.txt`
  file next to the executable, so one binary covers both. Settings, then
  About, shows which mode is active and where the files are.

## [1.0.1] - 2026-09-04

### Fixed

- Windows Search, the Start menu, the input host and other shell surfaces
  no longer appear in the dock as if they were running apps. Filtering now
  matches on process name, window class and package identity, and drops
  ApplicationFrameHost frames that carry no AppUserModelID.
- **Open file location** opens the real folder with the file selected.
  Explorer needs its `/select,` path quoted inside the same argument and
  passed through verbatim; the previous call was escaped in a way Explorer
  answered by opening Documents. Packaged apps open the Apps folder, and a
  pin whose target has gone falls back to the parent folder.
- Dragging an icon to reorder tracks the cursor with no lag. Drag momentum
  and elasticity are off, neighbours move on a stiffer spring, and icons
  snap to their base size at drag start instead of animating down while
  the cursor is on top of them.
- Icons from apps that ship only a 16 or 32 px resource, such as Core Temp,
  are cropped to their drawn pixels and scaled up, so every tile carries
  the same optical weight. Non-square icons are padded rather than
  stretched, at any dock size. The icon cache is versioned, so existing
  installs regenerate on upgrade.
- Auto-hide no longer slides the dock away while files are being dragged
  onto it, which was the one moment it moved out from under the cursor on
  purpose.
- Quitting is reliable and easier to find. The tray menu keeps its Quit,
  now below a separator, and Settings gained a **Quit** button next to the
  settings file controls. Both paths restore the Windows taskbar before
  exiting, so an unclean shutdown cannot leave you without one.

### Changed

- The auto-hide delay is configurable, from 200ms to 5 seconds. It was
  fixed at 1.4 seconds before.
- The built-in dock items can each be turned off: search button, settings
  button, clock and date, and the battery, network, volume and Recycle Bin
  glyphs. They were always shown before.
- The search and settings icons are drawn as glass, with a gradient body,
  a specular highlight and a seated centre, to match the app icons beside
  them. They still take their colour from the active theme.

## [1.0.0] - 2026-08-26

First public release.

### Added

- **Floating glass dock** on any screen edge (bottom, top, left, or right),
  floating or flush, with per-monitor DPI-aware positioning and a monitor
  picker for multi-display setups.
- **Cursor magnification** with spring physics, idle float, launch bounce,
  glass tooltips, and icon reflections.
- **Live running-app tracking** via a Windows shell hook: running indicators,
  click to focus, cycle, or minimize, and a window list in the context menu.
- **Live window previews**: real DWM thumbnails framed in glass, opened by
  hovering an app with open windows. Click a preview to focus that window.
- **Pinning**: drag to reorder, drop apps, files, or folders from Explorer,
  folder flyouts with a bloom-open grid, and stacks that group several pinned
  items behind one tile.
- **Search overlay** covering installed apps (including packaged/UWP apps) and
  recent files, keyboard-first.
- **System corner**: clock, battery, network, scroll-to-adjust volume, and the
  Recycle Bin.
- **Six themes** (Aero, Ocean, Forest, Aurora, Sunset, Night) plus optional
  wallpaper color sync and sliders for glass, bloom, reflections, particles,
  and animation speed.
- **Ambient scenes**: dust, rain, snow, bubbles, or aurora drifting behind the
  dock, all density-scaled and frame-capped.
- **Effects engine** (WebGL): click ripples and launch bursts, with a ticker
  that stops entirely when nothing is animating.
- **Auto-hide** with an 8px reveal strip, a tray icon, and launch-at-sign-in.
- **First-run welcome** offering to import a starter set of apps or start empty.
- Settings export and import as a plain JSON file.
- Optional Windows taskbar auto-hide, restored when Aero Dock quits.

### Notes

- Aero Dock makes no network requests and contains no telemetry or analytics.
  All state is a single JSON file in your app config directory.
- Packaged (UWP) apps are grouped by AppUserModelID. This covers the common
  cases and misses a few. See the README.

[1.4.1]: https://github.com/TheAgencyMGE/aero-dock/releases/tag/v1.4.1
[1.4.0]: https://github.com/TheAgencyMGE/aero-dock/releases/tag/v1.4.0
[1.3.2]: https://github.com/TheAgencyMGE/aero-dock/releases/tag/v1.3.2
[1.3.1]: https://github.com/TheAgencyMGE/aero-dock/releases/tag/v1.3.1
[1.3.0]: https://github.com/TheAgencyMGE/aero-dock/releases/tag/v1.3.0
[1.2.2]: https://github.com/TheAgencyMGE/aero-dock/releases/tag/v1.2.2
[1.2.1]: https://github.com/TheAgencyMGE/aero-dock/releases/tag/v1.2.1
[1.2.0]: https://github.com/TheAgencyMGE/aero-dock/releases/tag/v1.2.0
[1.1.0]: https://github.com/TheAgencyMGE/aero-dock/releases/tag/v1.1.0
[1.0.1]: https://github.com/TheAgencyMGE/aero-dock/releases/tag/v1.0.1
[1.0.0]: https://github.com/TheAgencyMGE/aero-dock/releases/tag/v1.0.0
