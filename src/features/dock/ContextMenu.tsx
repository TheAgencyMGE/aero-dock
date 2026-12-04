/**
 * Aero context menu: a glass sheet that blooms open above the icon and
 * dissolves closed. Window list on top (for running apps), then actions.
 */

import { AnimatePresence, motion } from "motion/react";
import { useEffect, useState } from "react";
import { springs } from "../../engine/animation/springs";
import { ipc } from "../../ipc/commands";
import { t, useT } from "../../i18n";
import { notify } from "../feedback/toastStore";
import type { AudioDevice, Settings } from "../../ipc/types";
import { exeKey, useAppAudio } from "../../state/audioStore";
import type { DockItemView } from "../../state/dockStore";
import { bloomOffset, flyoutStyle, useMenu } from "./menuStore";
import "./contextmenu.css";

const MENU_WIDTH = 240;

/** The output an app is set to in the active mode, if any. */
function chosenDevice(settings: Settings, exe: string): string | null {
  const key = exeKey(exe);
  const mode = settings.modes.modes.find((m) => m.id === settings.modes.activeId);
  return mode?.audio.find((a) => a.exe === key)?.deviceId ?? null;
}

interface ContextMenuProps {
  settings: Settings;
  edge: Settings["dock"]["edge"];
}

interface Action {
  label: string;
  danger?: boolean;
  separatorAbove?: boolean;
  run: () => void | Promise<unknown>;
}

/** Merge a pinned item into (or onto) its left neighbor as a stack. */
async function stackWithPrevious(settings: Settings, itemId: string): Promise<unknown> {
  const pinned = structuredClone(settings.pinned);
  const idx = pinned.findIndex((p) => p.id === itemId);
  if (idx < 1) return;
  const current = pinned[idx];
  const prev = pinned[idx - 1];
  if (prev.kind === "stack") {
    prev.children.push(current);
  } else {
    pinned[idx - 1] = {
      id: `pin-${crypto.randomUUID()}`,
      kind: "stack",
      path: "",
      name: t("menu.stackName", { name: prev.name }),
      icon: null,
      children: [prev, current],
    };
  }
  pinned.splice(idx, 1);
  const next = structuredClone(settings);
  next.pinned = pinned;
  return ipc.setSettings(next);
}

/** Explode a stack back into its pinned children. */
async function unstack(settings: Settings, stackId: string): Promise<unknown> {
  const pinned = structuredClone(settings.pinned);
  const idx = pinned.findIndex((p) => p.id === stackId);
  if (idx === -1) return;
  const stack = pinned[idx];
  pinned.splice(idx, 1, ...stack.children);
  const next = structuredClone(settings);
  next.pinned = pinned;
  return ipc.setSettings(next);
}

function buildActions(item: DockItemView, settings: Settings): Action[] {
  const actions: Action[] = [];

  // stacks have their own compact menu
  if (item.kind === "stack") {
    actions.push({ label: t("menu.unstack"), run: () => unstack(settings, item.id) });
    actions.push({
      label: t("menu.unpin"),
      run: () => ipc.unpinItem(item.id),
    });
    actions.push({
      label: t("menu.settings"),
      separatorAbove: true,
      run: () => ipc.openSettings(),
    });
    return actions;
  }

  actions.push({
    label: item.windows.length > 0 ? t("menu.newWindow") : t("menu.open"),
    run: () => ipc.launch(item.target, item.args),
  });
  actions.push({
    label: t("menu.runAsAdmin"),
    run: () => ipc.launchAsAdmin(item.target, item.args),
  });
  actions.push({
    label: t("menu.openLocation"),
    run: () => ipc.openFileLocation(item.target),
  });

  if (item.pinned) {
    actions.push({
      label: t("menu.unpin"),
      separatorAbove: true,
      run: () => ipc.unpinItem(item.id),
    });
    const idx = settings.pinned.findIndex((p) => p.id === item.id);
    if (idx > 0) {
      actions.push({
        label:
          settings.pinned[idx - 1].kind === "stack"
            ? t("menu.addToStack")
            : t("menu.stackWithPrevious"),
        run: () => stackWithPrevious(settings, item.id),
      });
    }
  } else {
    actions.push({
      label: t("menu.pin"),
      separatorAbove: true,
      run: () =>
        ipc.pinItem(
          {
            id: `pin-${crypto.randomUUID()}`,
            kind: "app",
            path: item.target,
            name: item.name,
            icon: null,
            children: [],
          },
          settings.pinned.length,
        ),
    });
  }

  actions.push({
    label: t("menu.settings"),
    separatorAbove: true,
    run: () => ipc.openSettings(),
  });

  if (item.windows.length === 1) {
    actions.push({
      label: t("menu.minimize"),
      separatorAbove: true,
      run: () => ipc.minimizeWindow(item.windows[0].hwnd),
    });
    actions.push({
      label: t("menu.closeWindow"),
      danger: true,
      run: () => ipc.closeWindow(item.windows[0].hwnd),
    });
  } else if (item.windows.length > 1) {
    actions.push({
      label: t("menu.closeAll", { count: item.windows.length }),
      danger: true,
      separatorAbove: true,
      run: () => Promise.all(item.windows.map((w) => ipc.closeWindow(w.hwnd))),
    });
  }

  return actions;
}

export function ContextMenu({ settings, edge }: ContextMenuProps) {
  useT();
  const { kind, item: openItem, anchor, close } = useMenu();
  const item = kind === "menu" ? openItem : null;

  const audio = useAppAudio((a) => (item ? a.levels[exeKey(item.audioExe)] : undefined));
  const toggleMute = useAppAudio((a) => a.toggleMute);
  const [devices, setDevices] = useState<AudioDevice[]>([]);
  const [showDevices, setShowDevices] = useState(false);

  // collapse the device list whenever the menu moves to another icon
  useEffect(() => {
    setShowDevices(false);
  }, [item?.id]);

  // endpoints are only listed once the user asks for them
  useEffect(() => {
    if (!showDevices || devices.length > 0) return;
    ipc
      .listAudioDevices()
      .then(setDevices)
      .catch((e) => console.warn("audio device list failed", e));
  }, [showDevices, devices.length]);

  // close on any click outside / Escape
  useEffect(() => {
    if (!item) return;
    const onDown = (e: MouseEvent) => {
      if (!(e.target as HTMLElement).closest(".aero-menu")) close();
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") close();
    };
    // clicks outside the OS window never reach us, so also dismiss when
    // the cursor leaves the window and doesn't come back promptly
    let leaveTimer: ReturnType<typeof setTimeout> | undefined;
    const onLeave = () => {
      leaveTimer = setTimeout(close, 450);
    };
    const onEnter = () => clearTimeout(leaveTimer);
    window.addEventListener("mousedown", onDown);
    window.addEventListener("keydown", onKey);
    document.documentElement.addEventListener("mouseleave", onLeave);
    document.documentElement.addEventListener("mouseenter", onEnter);
    return () => {
      clearTimeout(leaveTimer);
      window.removeEventListener("mousedown", onDown);
      window.removeEventListener("keydown", onKey);
      document.documentElement.removeEventListener("mouseleave", onLeave);
      document.documentElement.removeEventListener("mouseenter", onEnter);
    };
  }, [item, close]);

  const style = anchor ? flyoutStyle(edge, anchor, MENU_WIDTH, 12, 360) : {};
  const bloomFrom = bloomOffset(edge);

  return (
    <AnimatePresence>
      {item && anchor && (
        <motion.div
          className="aero-menu glass"
          style={style}
          initial={{ opacity: 0, scale: 0.82, ...bloomFrom }}
          animate={{ opacity: 1, scale: 1, x: 0, y: 0 }}
          exit={{ opacity: 0, scale: 0.94, filter: "blur(6px)", transition: { duration: 0.18 } }}
          transition={springs.bloom}
        >
          {item.windows.length > 1 && (
            <div className="aero-menu-windows">
              {item.windows.slice(0, 6).map((w) => (
                <button
                  key={w.hwnd}
                  className="aero-menu-item aero-menu-window"
                  onClick={() => {
                    ipc.activateWindow(w.hwnd).catch(notify.on(t("menu.status.focusFailed")));
                    close();
                  }}
                >
                  <span className="aero-menu-window-title">{w.title}</span>
                </button>
              ))}
              <div className="aero-menu-separator" />
            </div>
          )}
          {item.kind !== "stack" && (
            <div className="aero-menu-audio">
              {audio && (
                <button
                  className="aero-menu-item"
                  onClick={() => {
                    void toggleMute(item.audioExe);
                    close();
                  }}
                >
                  {audio.muted ? t("menu.unmute") : t("menu.mute")}
                  <span className="aero-menu-hint">
                    {audio.muted ? t("menu.muted") : `${audio.volume}%`}
                  </span>
                </button>
              )}
              <button
                className="aero-menu-item"
                aria-expanded={showDevices}
                onClick={() => setShowDevices((v) => !v)}
              >
                {t("menu.audioOutput")}
                <span className="aero-menu-hint">{showDevices ? t("menu.hide") : t("menu.choose")}</span>
              </button>
              {showDevices && (
                <div className="aero-menu-devices">
                  {devices.length === 0 && (
                    <div className="aero-menu-note">{t("menu.lookingForOutputs")}</div>
                  )}
                  {devices.map((d) => {
                    const current = chosenDevice(settings, item.audioExe);
                    const active = current === null ? d.isDefault : current === d.id;
                    return (
                      <button
                        key={d.id}
                        className="aero-menu-item aero-menu-device"
                        data-active={active}
                        onClick={() => {
                          ipc
                            .setAppOutputDevice(item.audioExe, d.id, true)
                            .then((choice) => {
                              if (choice.openedSettings) {
                                notify.info(
                                  t("menu.status.outputPickInWindows", { device: d.name, app: item.name }),
                                );
                              } else {
                                notify.info(t("menu.status.outputSaved", { device: d.name, app: item.name }));
                              }
                            })
                            .catch(notify.on(t("menu.status.outputFailed")));
                          close();
                        }}
                      >
                        <span className="aero-menu-device-name">{d.name}</span>
                        {d.isDefault && <span className="aero-menu-hint">{t("menu.systemDefault")}</span>}
                      </button>
                    );
                  })}
                  <div className="aero-menu-note">
                    {t("menu.outputNote")}
                  </div>
                </div>
              )}
              <div className="aero-menu-separator" />
            </div>
          )}
          {buildActions(item, settings).map((action) => (
            <div key={action.label}>
              {action.separatorAbove && <div className="aero-menu-separator" />}
              <button
                className="aero-menu-item"
                data-danger={action.danger}
                onClick={() => {
                  Promise.resolve(action.run()).catch(
                    notify.on(t("menu.status.actionFailed", { action: action.label })),
                  );
                  close();
                }}
              >
                {action.label}
              </button>
            </div>
          ))}
        </motion.div>
      )}
    </AnimatePresence>
  );
}
