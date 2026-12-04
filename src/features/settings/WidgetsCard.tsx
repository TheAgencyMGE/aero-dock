/**
 * Managing desktop widgets from the settings window.
 *
 * Every control here goes through a Rust command and comes back as the
 * whole settings struct on `settings://changed`, so nothing is mirrored
 * twice and the overlay redraws itself.
 */

import { useState } from "react";
import { WIDGETS } from "../desktop/registry";
import { ipc } from "../../ipc/commands";
import { useT } from "../../i18n";
import type { Settings, SurfaceStyle, WidgetInstance, WidgetKind } from "../../ipc/types";
import { AeroSegmented, AeroSlider, AeroToggle } from "./controls";

interface Props {
  settings: Settings;
  onStatus: (tone: "ok" | "error", text: string) => void;
}

const DEFAULT_ACCENT = "#2f9de3";

interface Place {
  name: string;
  /** Region and country, for telling Springfields apart. */
  detail: string;
  latitude: number;
  longitude: number;
}

/**
 * Find a place by name instead of typing coordinates. Uses Open-Meteo's
 * geocoding service, the same provider the weather itself comes from, with
 * no account and no key. It sends only what was typed, and only once the
 * weather permission is on: with it off, nothing here touches the network.
 */
function PlaceSearch({
  allowed,
  onPick,
}: {
  allowed: boolean;
  onPick: (place: Place) => void;
}) {
  const t = useT();
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<Place[] | null>(null);
  const [state, setState] = useState<"idle" | "busy" | "failed">("idle");

  const search = async () => {
    const q = query.trim();
    if (!allowed || q.length < 2) return;
    setState("busy");
    try {
      const url =
        "https://geocoding-api.open-meteo.com/v1/search" +
        `?name=${encodeURIComponent(q)}&count=6&format=json`;
      const res = await fetch(url);
      if (!res.ok) throw new Error(`place search responded ${res.status}`);
      const json = (await res.json()) as {
        results?: {
          name: string;
          latitude: number;
          longitude: number;
          admin1?: string;
          country?: string;
        }[];
      };
      setResults(
        (json.results ?? []).map((r) => ({
          name: r.name,
          detail: [r.admin1, r.country].filter(Boolean).join(", "),
          latitude: Math.round(r.latitude * 1000) / 1000,
          longitude: Math.round(r.longitude * 1000) / 1000,
        })),
      );
      setState("idle");
    } catch {
      setState("failed");
    }
  };

  return (
    <div className="ctl-row ctl-row-stacked">
      <span className="ctl-label">{t("widgets.place.find")}</span>
      <div className="place-search">
        <div className="ctl-actions">
          <input
            className="ctl-text"
            value={query}
            disabled={!allowed}
            placeholder={allowed ? t("widgets.place.placeholder") : t("widgets.place.needsNetwork")}
            aria-label={t("widgets.place.inputLabel")}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") void search();
            }}
          />
          <button
            className="aero-button"
            disabled={!allowed || query.trim().length < 2 || state === "busy"}
            onClick={() => void search()}
          >
            {state === "busy" ? t("widgets.place.searching") : t("widgets.place.search")}
          </button>
        </div>
        {state === "failed" && (
          <p className="settings-note">{t("widgets.place.failed")}</p>
        )}
        {results && results.length === 0 && state === "idle" && (
          <p className="settings-note">{t("widgets.place.none")}</p>
        )}
        {results && results.length > 0 && (
          <ul className="place-results">
            {results.map((p) => (
              <li key={`${p.latitude},${p.longitude}`}>
                <button
                  className="place-result"
                  onClick={() => {
                    onPick(p);
                    setResults(null);
                    setQuery("");
                  }}
                >
                  <strong>{p.name}</strong>
                  {p.detail && <span>{p.detail}</span>}
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}

function WidgetRow({
  widget,
  allowWeather,
  onStatus,
}: {
  widget: WidgetInstance;
  allowWeather: boolean;
  onStatus: Props["onStatus"];
}) {
  const t = useT();
  const [open, setOpen] = useState(false);
  const def = WIDGETS.find((w) => w.kind === widget.kind);
  const name = def ? t(def.label) : widget.kind;
  const fail = (what: string) => (e: unknown) => onStatus("error", `${what}: ${e}`);
  const style = (patch: Parameters<typeof ipc.styleWidget>[1]) =>
    ipc.styleWidget(widget.id, patch).catch(fail(t("widgets.status.changeFailed")));

  const opts = widget.options;

  return (
    <div className="mode-card">
      <div className="mode-card-head">
        <span className="mode-card-glyph">{name.charAt(0)}</span>
        <div className="mode-card-title">
          <strong>{name}</strong>
          <span className="mode-card-meta">
            {Math.round(widget.width)} × {Math.round(widget.height)} ·{" "}
            {widget.surface === "liquid" ? t("material.liquid") : t("material.classic")}
            {widget.locked && ` · ${t("widgets.locked")}`}
          </span>
        </div>
        <button className="aero-button" onClick={() => setOpen((v) => !v)}>
          {open ? t("common.done") : t("common.edit")}
        </button>
      </div>

      {open && (
        <div className="mode-card-edit">
          <AeroSegmented<SurfaceStyle>
            label={t("widgets.material")}
            value={widget.surface}
            options={[
              { value: "aero", label: t("material.classic") },
              { value: "liquid", label: t("material.liquid") },
            ]}
            onChange={(v) => void style({ surface: v })}
          />
          <AeroSlider
            label={t("widgets.opacity")}
            value={widget.opacity}
            min={0.3}
            max={1}
            step={0.02}
            format={(v) => `${Math.round(v * 100)}%`}
            onChange={(v) => void style({ opacity: v })}
          />
          <div className="ctl-row">
            <span className="ctl-label">{t("widgets.tint")}</span>
            <div className="ctl-actions">
              <input
                type="color"
                className="ctl-colour"
                aria-label={t("widgets.tintLabel")}
                value={widget.accent ?? DEFAULT_ACCENT}
                onChange={(e) => void style({ accent: e.target.value })}
              />
              <button className="aero-button" onClick={() => void style({ accent: null })}>
                {t("widgets.useTheme")}
              </button>
            </div>
          </div>
          <AeroToggle
            label={t("widgets.ambient")}
            checked={widget.ambient}
            hint={t("widgets.ambientHint")}
            onChange={(v) => void style({ ambient: v })}
          />
          <AeroToggle
            label={t("widgets.lock")}
            checked={widget.locked}
            onChange={(v) => void style({ locked: v })}
          />

          {widget.kind === "clock" && (
            <>
              <AeroSegmented<string>
                label={t("widgets.clock.face")}
                value={opts.analog ? "analog" : "digital"}
                options={[
                  { value: "analog", label: t("widgets.clock.analogue") },
                  { value: "digital", label: t("widgets.clock.digital") },
                ]}
                onChange={(v) => void style({ options: { ...opts, analog: v === "analog" } })}
              />
              <AeroToggle
                label={t("widgets.clock.seconds")}
                checked={opts.seconds}
                onChange={(v) => void style({ options: { ...opts, seconds: v } })}
              />
              <AeroToggle
                label={t("widgets.clock.24h")}
                checked={opts.twentyFourHour}
                onChange={(v) => void style({ options: { ...opts, twentyFourHour: v } })}
              />
            </>
          )}

          {widget.kind === "weather" && (
            <>
              <AeroSegmented<string>
                label={t("widgets.weather.units")}
                value={opts.celsius ? "c" : "f"}
                options={[
                  { value: "c", label: t("widgets.weather.celsius") },
                  { value: "f", label: t("widgets.weather.fahrenheit") },
                ]}
                onChange={(v) => void style({ options: { ...opts, celsius: v === "c" } })}
              />
              <PlaceSearch
                allowed={allowWeather}
                onPick={(p) =>
                  void style({
                    options: {
                      ...opts,
                      latitude: p.latitude,
                      longitude: p.longitude,
                      place: p.name,
                    },
                  })
                }
              />
              <label className="ctl-row">
                <span className="ctl-label">{t("widgets.weather.placeName")}</span>
                <input
                  key={`place-${opts.place ?? ""}`}
                  className="ctl-text"
                  defaultValue={opts.place ?? ""}
                  placeholder={t("widgets.weather.placeNameHint")}
                  onBlur={(e) => void style({ options: { ...opts, place: e.target.value || null } })}
                />
              </label>
              <div className="ctl-row">
                <span className="ctl-label">{t("widgets.weather.coordinates")}</span>
                <div className="ctl-actions">
                  <input
                    key={`lat-${opts.latitude ?? ""}`}
                    className="ctl-text ctl-text-short"
                    defaultValue={opts.latitude ?? ""}
                    placeholder="51.5"
                    aria-label={t("widgets.weather.latitude")}
                    onBlur={(e) =>
                      void style({
                        options: {
                          ...opts,
                          latitude: e.target.value.trim() === "" ? null : Number(e.target.value),
                        },
                      })
                    }
                  />
                  <input
                    key={`lon-${opts.longitude ?? ""}`}
                    className="ctl-text ctl-text-short"
                    defaultValue={opts.longitude ?? ""}
                    placeholder="-0.13"
                    aria-label={t("widgets.weather.longitude")}
                    onBlur={(e) =>
                      void style({
                        options: {
                          ...opts,
                          longitude: e.target.value.trim() === "" ? null : Number(e.target.value),
                        },
                      })
                    }
                  />
                </div>
              </div>
              {!allowWeather && (
                <p className="settings-note">{t("widgets.weather.offlineNote")}</p>
              )}
            </>
          )}

          <div className="mode-card-actions">
            <button
              className="aero-button aero-button-danger"
              onClick={() =>
                ipc
                  .removeWidget(widget.id)
                  .then(() => onStatus("ok", t("widgets.status.removed", { name })))
                  .catch(fail(t("widgets.status.removeFailed")))
              }
            >
              {t("common.remove")}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

export function WidgetsCard({ settings, onStatus }: Props) {
  const t = useT();
  const w = settings.widgets;
  const fail = (what: string) => (e: unknown) => onStatus("error", `${what}: ${e}`);
  const hasWeather = w.widgets.some((x) => x.kind === "weather");

  return (
    <section className="settings-card glass">
      <h2>{t("widgets.title")}</h2>
      <AeroToggle
        label={t("widgets.show")}
        checked={w.enabled}
        hint={t("widgets.showHint")}
        onChange={(v) =>
          ipc
            .enableWidgets(v)
            .then(() =>
              onStatus("ok", v ? t("widgets.status.on") : t("widgets.status.off")),
            )
            .catch(fail(t("widgets.status.toggleFailed")))
        }
      />

      {w.enabled && (
        <>
          <p className="settings-note">{t("widgets.howTo")}</p>

          <div className="mode-list">
            {w.widgets.map((widget) => (
              <WidgetRow
                key={widget.id}
                widget={widget}
                allowWeather={w.allowWeatherNetwork}
                onStatus={onStatus}
              />
            ))}
          </div>

          <div className="ctl-row ctl-row-stacked">
            <span className="ctl-label">{t("widgets.add")}</span>
            <div className="widget-add">
              {WIDGETS.map((def) => (
                <button
                  key={def.kind}
                  className="aero-button"
                  title={t(def.description)}
                  onClick={() =>
                    ipc
                      .addWidget(def.kind as WidgetKind)
                      .then(() => onStatus("ok", t("widgets.status.added", { name: t(def.label) })))
                      .catch(fail(t("widgets.status.addFailed")))
                  }
                >
                  {t(def.label)}
                </button>
              ))}
            </div>
          </div>

          <AeroToggle
            label={t("widgets.network")}
            checked={w.allowWeatherNetwork}
            hint={t("widgets.networkHint")}
            onChange={(v) =>
              ipc
                .allowWeatherNetwork(v)
                .then(() =>
                  onStatus(
                    "ok",
                    v ? t("widgets.status.networkOn") : t("widgets.status.networkOff"),
                  ),
                )
                .catch(fail(t("widgets.status.networkFailed")))
            }
          />
          <p className="settings-note">
            {hasWeather ? t("widgets.privacyNote") : t("widgets.privacyNoteNoWeather")}
          </p>
        </>
      )}
    </section>
  );
}
