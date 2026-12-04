/**
 * The volume mixer, mirroring what scrolling a dock icon does.
 *
 * Only apps that currently hold an audio session appear, which is the
 * same rule the Windows mixer follows: an app that is not making sound
 * has no volume to set.
 */

import { useEffect } from "react";
import { ipc } from "../../ipc/commands";
import { t, tp, useT } from "../../i18n";
import type { Settings } from "../../ipc/types";
import { useAppAudio } from "../../state/audioStore";
import { AeroSlider } from "./controls";

interface Props {
  settings: Settings;
  onStatus: (tone: "ok" | "error", text: string) => void;
}

export function AudioCard({ settings, onStatus }: Props) {
  useT();
  const levels = useAppAudio((a) => a.levels);
  const refresh = useAppAudio((a) => a.refresh);
  const setLevel = useAppAudio((a) => a.setLevel);
  const toggleMute = useAppAudio((a) => a.toggleMute);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const apps = Object.values(levels).sort((a, b) => a.name.localeCompare(b.name));
  const activeMode = settings.modes.modes.find((m) => m.id === settings.modes.activeId);

  return (
    <section className="settings-card glass">
      <h2>{t("audio.title")}</h2>
      <p className="settings-note">
        {t("audio.howTo")}
      </p>

      {apps.length === 0 ? (
        <p className="settings-note">
          {t("audio.nothing")}{" "}
          <button className="aero-button-link" onClick={() => void refresh()}>
            {t("audio.checkAgain")}
          </button>
        </p>
      ) : (
        <>
          {apps.map((app) => (
            <div key={app.exe} className="audio-row">
              <AeroSlider
                label={app.name}
                value={app.muted ? 0 : app.volume}
                min={0}
                max={100}
                step={1}
                format={(v) => (app.muted ? t("menu.muted") : `${Math.round(v)}%`)}
                onChange={(v) => void setLevel(app.exe, Math.round(v))}
              />
              <button
                className="aero-button"
                onClick={() => void toggleMute(app.exe)}
              >
                {app.muted ? t("menu.unmute") : t("menu.mute")}
              </button>
            </div>
          ))}
          <button className="aero-button" onClick={() => void refresh()}>
            {t("audio.refresh")}
          </button>
        </>
      )}

      {activeMode && (
        <p className="settings-note">
          {activeMode.audio.length === 0
            ? t("audio.modeNone", { mode: activeMode.name })
            : tp("audio.modeRemembers", activeMode.audio.length, { mode: activeMode.name })}
        </p>
      )}

      {!settings.modes.enabled && (
        <p className="settings-note">
          {t("audio.modesHint")}{" "}
          <button
            className="aero-button-link"
            onClick={() =>
              ipc
                .enableModes(true)
                .then(() => onStatus("ok", t("audio.modesOn")))
                .catch((e) => onStatus("error", t("audio.modesFailed", { error: String(e) })))
            }
          >
            {t("audio.turnOnModes")}
          </button>
        </p>
      )}
    </section>
  );
}
