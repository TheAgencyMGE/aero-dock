/**
 * Managing Dock Modes from the settings window.
 *
 * A mode owns its pins, its saved window layout and its per-app volumes.
 * Everything here goes through a Rust command and comes back as the full
 * settings struct on `settings://changed`, so nothing is mirrored twice.
 */

import { useState } from "react";
import { ipc } from "../../ipc/commands";
import { ago, t, tp, useT } from "../../i18n";
import type { DockMode, Settings } from "../../ipc/types";
import { ModeIconPicker, isPictorial, resolveGlyph } from "./ModeIconPicker";
import { AeroToggle } from "./controls";

interface Props {
  settings: Settings;
  onStatus: (tone: "ok" | "error", text: string) => void;
}

/** "saved just now", "saved 12 minutes ago", "saved 3 days ago". */
function savedAgo(capturedAt: number): string {
  if (capturedAt === 0) return t("modes.savedNever");
  const seconds = Math.max(0, Math.floor(Date.now() / 1000) - capturedAt);
  if (seconds < 60) return t("modes.savedJustNow");
  return t("modes.saved", { when: ago(seconds) });
}

function ModeRow({
  mode,
  active,
  onStatus,
}: {
  mode: DockMode;
  active: boolean;
  onStatus: Props["onStatus"];
}) {
  const t = useT();
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState(mode.name);
  const [glyph, setGlyph] = useState(mode.glyph);
  const [apps, setApps] = useState(mode.autoSwitchApps.join(", "));

  const fail = (what: string) => (e: unknown) => onStatus("error", `${what}: ${e}`);

  return (
    <div className="mode-card" data-active={active}>
      <div className="mode-card-head">
        <span
          className="mode-card-glyph"
          data-emoji={isPictorial(resolveGlyph(mode.name, mode.glyph))}
        >
          {resolveGlyph(mode.name, mode.glyph)}
        </span>
        <div className="mode-card-title">
          <strong>{mode.name}</strong>
          <span className="mode-card-meta">
            {tp("modes.meta.pinned", mode.pinned.length)} · {tp("modes.meta.windows", mode.workspace.windows.length)} ·{" "}
            {tp("modes.meta.volumes", mode.audio.length)}
          </span>
        </div>
        {active ? (
          <span className="mode-card-badge">{t("modes.active")}</span>
        ) : (
          <button
            className="aero-button"
            onClick={() =>
              ipc
                .switchMode(mode.id)
                .then((r) => onStatus("ok", t("modes.status.switched", { name: r.modeName })))
                .catch(fail(t("modes.status.switchFailed")))
            }
          >
            {t("modes.switchTo")}
          </button>
        )}
      </div>

      <p className="settings-note">{t("modes.workspace", { saved: savedAgo(mode.workspace.capturedAt) })}</p>

      <div className="mode-card-actions">
        <button
          className="aero-button"
          onClick={() =>
            ipc
              .captureWorkspace(mode.id)
              .then(() => onStatus("ok", t("modes.status.saved", { name: mode.name })))
              .catch(fail(t("modes.status.saveFailed")))
          }
        >
          {t("modes.saveWindows")}
        </button>
        <button
          className="aero-button"
          disabled={mode.workspace.windows.length === 0}
          onClick={() =>
            ipc
              .restoreWorkspace(mode.id)
              .then((r) =>
                onStatus(
                  "ok",
                  [
                    tp("modes.restore.placed", r.moved),
                    r.launched > 0 ? tp("modes.restore.opened", r.launched) : null,
                    r.missing > 0 ? tp("modes.restore.missing", r.missing) : null,
                  ]
                    .filter(Boolean)
                    .join(t("modes.restore.separator")) + t("modes.restore.end"),
                ),
              )
              .catch(fail(t("modes.status.restoreFailed")))
          }
        >
          {t("modes.restoreWindows")}
        </button>
        <button
          className="aero-button"
          disabled={mode.workspace.windows.length === 0}
          onClick={() =>
            ipc
              .clearWorkspace(mode.id)
              .then(() => onStatus("ok", t("modes.status.cleared", { name: mode.name })))
              .catch(fail(t("modes.status.clearFailed")))
          }
        >
          {t("modes.clear")}
        </button>
        <button className="aero-button" onClick={() => setEditing((v) => !v)}>
          {editing ? t("common.done") : t("common.edit")}
        </button>
      </div>

      {editing && (
        <div className="mode-card-edit">
          <label className="ctl-row">
            <span className="ctl-label">{t("modes.name")}</span>
            <input
              className="ctl-text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              onBlur={() =>
                ipc
                  .renameMode(mode.id, name, glyph)
                  .catch(fail(t("modes.status.renameFailed")))
              }
            />
          </label>
          <div className="mode-icon-field">
            <span className="ctl-label">{t("modes.tileIcon")}</span>
            <ModeIconPicker
              name={name}
              glyph={glyph}
              onChange={(next) => {
                setGlyph(next);
                ipc.renameMode(mode.id, name, next).catch(fail(t("modes.status.iconFailed")));
              }}
            />
          </div>
          <label className="ctl-row ctl-row-stacked">
            <span className="ctl-label">{t("modes.apps")}</span>
            <input
              className="ctl-text"
              value={apps}
              placeholder="code.exe, slack.exe"
              onChange={(e) => setApps(e.target.value)}
              onBlur={() =>
                ipc
                  .setModeApps(
                    mode.id,
                    apps
                      .split(",")
                      .map((a) => a.trim())
                      .filter(Boolean),
                  )
                  .catch(fail(t("modes.status.appsFailed")))
              }
            />
          </label>
          <p className="settings-note">{t("modes.appsNote")}</p>
          <div className="mode-card-actions">
            <button
              className="aero-button aero-button-danger"
              onClick={() =>
                ipc
                  .deleteMode(mode.id)
                  .then(() => onStatus("ok", t("modes.status.deleted", { name: mode.name })))
                  .catch(fail(t("modes.status.deleteFailed")))
              }
            >
              {t("modes.delete")}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

export function ModesCard({ settings, onStatus }: Props) {
  const t = useT();
  const [newName, setNewName] = useState("");
  const modes = settings.modes;

  return (
    <section className="settings-card glass">
      <h2>{t("modes.title")}</h2>
      <AeroToggle
        label={t("modes.use")}
        checked={modes.enabled}
        hint={t("modes.useHint")}
        onChange={(v) =>
          ipc
            .enableModes(v)
            .then(() =>
              onStatus(
                "ok",
                v
                  ? t("modes.status.on")
                  : t("modes.status.off"),
              ),
            )
            .catch((e) => onStatus("error", t("modes.status.toggleFailed", { error: String(e) })))
        }
      />

      {modes.enabled && (
        <>
          <AeroToggle
            label={t("modes.restoreOnSwitch")}
            checked={modes.restoreWorkspaceOnSwitch}
            hint={t("modes.restoreOnSwitchHint")}
            onChange={(v) =>
              ipc
                .setRestoreWorkspaceOnSwitch(v)
                .catch((e) => onStatus("error", t("modes.status.changeFailed", { error: String(e) })))
            }
          />
          <AeroToggle
            label={t("modes.autoSwitch")}
            checked={modes.autoSwitch}
            hint={t("modes.autoSwitchHint")}
            onChange={(v) =>
              ipc
                .setAutoSwitch(v)
                .catch((e) => onStatus("error", t("modes.status.changeFailed", { error: String(e) })))
            }
          />
          {modes.autoSwitch && (
            <p className="settings-note">
              {t("modes.autoSwitchNote")}
            </p>
          )}

          <div className="mode-list">
            {modes.modes.map((mode) => (
              <ModeRow
                key={mode.id}
                mode={mode}
                active={mode.id === modes.activeId}
                onStatus={onStatus}
              />
            ))}
          </div>

          <div className="ctl-row">
            <span className="ctl-label">{t("modes.new")}</span>
            <div className="ctl-actions">
              <input
                className="ctl-text ctl-text-mid"
                value={newName}
                placeholder={t("modes.newPlaceholder")}
                onChange={(e) => setNewName(e.target.value)}
              />
              <button
                className="aero-button"
                disabled={!newName.trim()}
                onClick={() =>
                  ipc
                    .createMode(newName.trim(), null, false)
                    .then(() => {
                      onStatus("ok", t("modes.status.added", { name: newName.trim() }));
                      setNewName("");
                    })
                    .catch((e) => onStatus("error", t("modes.status.addFailed", { error: String(e) })))
                }
              >
                {t("modes.addEmpty")}
              </button>
              <button
                className="aero-button"
                disabled={!newName.trim()}
                onClick={() =>
                  ipc
                    .createMode(newName.trim(), null, true)
                    .then(() => {
                      onStatus("ok", t("modes.status.addedCopy", { name: newName.trim() }));
                      setNewName("");
                    })
                    .catch((e) => onStatus("error", t("modes.status.addFailed", { error: String(e) })))
                }
              >
                {t("modes.copyCurrent")}
              </button>
            </div>
          </div>
          <p className="settings-note">
            {t("modes.newNote")}
          </p>
        </>
      )}
    </section>
  );
}
