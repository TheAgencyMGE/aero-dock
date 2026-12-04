/**
 * The settings window: a Frutiger Aero control panel. Every change goes
 * through the settings store → Rust → broadcast, so the dock restyles
 * live while you drag a slider.
 */

import { disable, enable, isEnabled } from "@tauri-apps/plugin-autostart";
import { useEffect, useRef, useState } from "react";
import { useLiquidGlass } from "../../engine/glass/useLiquidGlass";
import { applyAppearance } from "../../engine/themes/applyTheme";
import { THEMES } from "../../engine/themes/themes";
import { ipc } from "../../ipc/commands";
import type {
  DockEdge,
  MonitorInfoEx,
  Settings,
  StorageInfo,
  SurfaceStyle,
} from "../../ipc/types";
import { useSettings } from "../../state/settingsStore";
import { LANGUAGES, useT, type MessageKey } from "../../i18n";
import { KOFI_URL, REPO_URL } from "../../links";
import { AudioCard } from "./AudioCard";
import { ModesCard } from "./ModesCard";
import { WidgetsCard } from "./WidgetsCard";
import { AeroSegmented, AeroSlider, AeroToggle } from "./controls";
import "./settings.css";


const pctFmt = (v: number) => `${Math.round(v * 100)}%`;

/** One inline status line under the settings-file controls. The window
 * has room to say what happened, so nothing here needs a modal. */
interface Status {
  tone: "ok" | "error";
  text: string;
}

export function SettingsApp() {
  const t = useT();
  const { settings, hydrate, apply } = useSettings();
  const [status, setStatus] = useState<Status | null>(null);
  const [monitors, setMonitors] = useState<MonitorInfoEx[]>([]);
  const [storage, setStorage] = useState<StorageInfo | null>(null);
  const importRef = useRef<HTMLInputElement>(null);

  const [hydrateFailed, setHydrateFailed] = useState(false);
  useEffect(() => {
    hydrate().catch((e) => {
      console.error("settings hydrate failed", e);
      setHydrateFailed(true);
    });
    ipc
      .listMonitors()
      .then(setMonitors)
      .catch((e) => console.warn("monitor list unavailable", e));
    ipc
      .storageInfo()
      .then(setStorage)
      .catch((e) => console.warn("storage info unavailable", e));
  }, [hydrate]);

  // settings window uses the same token system for its own glass
  useEffect(() => {
    if (settings) applyAppearance(settings, null, "settings");
  }, [settings]);

  // the refracting backdrop, sized per card
  useLiquidGlass(settings?.appearance.settingsSurface === "liquid");

  // The window paints its sky immediately; this is what fills it until
  // settings arrive from Rust (or says so if they never do).
  if (!settings) {
    return (
      <div className="settings-root settings-root-centered">
        {hydrateFailed ? (
          <div className="settings-splash">
            <span className="settings-orb" aria-hidden />
            <p>{t("settings.splash.failed")}</p>
            <p className="settings-splash-hint">{t("settings.splash.failedHint")}</p>
          </div>
        ) : (
          <div className="settings-splash">
            <span className="settings-orb settings-orb-pulse" aria-hidden />
            <p>{t("settings.splash.loading")}</p>
          </div>
        )}
      </div>
    );
  }
  const { dock, appearance } = settings;

  const set = (fn: (draft: Settings) => void) => {
    apply(fn).catch((e) => {
      console.error("settings update failed", e);
      setStatus({ tone: "error", text: t("settings.status.saveFailed", { error: String(e) }) });
    });
  };

  const toggleStartup = async (on: boolean) => {
    try {
      if (on) await enable();
      else await disable();
      const actual = await isEnabled();
      set((d) => {
        d.launchAtStartup = actual;
      });
    } catch (e) {
      console.error("autostart toggle failed", e);
      setStatus({ tone: "error", text: t("settings.status.startupFailed", { error: String(e) }) });
    }
  };

  const doImport = async (file: File) => {
    try {
      const json = await file.text();
      await ipc.importSettings(json);
      setStatus({ tone: "ok", text: t("settings.status.imported", { file: file.name }) });
    } catch (e) {
      console.error("import failed", e);
      setStatus({ tone: "error", text: t("settings.status.importFailed", { error: String(e) }) });
    }
  };

  const openLink = (url: string) =>
    ipc
      .launch(url)
      .catch((e) => setStatus({ tone: "error", text: t("settings.status.browserFailed", { error: String(e) }) }));

  return (
    <div className="settings-root">
      {/* ambient scenery: slow bubbles rising through the light */}
      <div className="settings-bubbles" aria-hidden>
        {[0, 1, 2, 3, 4].map((i) => (
          <span key={i} className="settings-bubble" style={{ ["--i" as string]: i }} />
        ))}
      </div>
      <header className="settings-header">
        <span className="settings-orb" aria-hidden />
        <div>
          <h1>Aero Dock</h1>
          <p>{t("settings.tagline")}</p>
        </div>
        <button
          className="settings-support-chip"
          title={t("support.chipTitle")}
          onClick={() => void openLink(KOFI_URL)}
        >
          <span aria-hidden>☕</span>
          {t("support.chip")}
        </button>
      </header>

      <main className="settings-scroll">
        {/* ---- themes ---- */}
        <section className="settings-card glass">
          <h2>{t("settings.theme.title")}</h2>
          <div className="theme-grid">
            {THEMES.map((theme) => (
              <button
                key={theme.id}
                className="theme-swatch"
                data-active={appearance.theme === theme.id}
                onClick={() => set((d) => void (d.appearance.theme = theme.id))}
              >
                <span
                  className="theme-swatch-preview"
                  style={{ background: `linear-gradient(150deg, ${theme.preview[0]}, ${theme.preview[1]})` }}
                />
                <span className="theme-swatch-name">{t(`theme.${theme.id}` as MessageKey)}</span>
              </button>
            ))}
          </div>

          <AeroSegmented<SurfaceStyle>
            label={t("settings.theme.dockMaterial")}
            value={appearance.dockSurface}
            options={[
              { value: "aero", label: t("material.classic") },
              { value: "liquid", label: t("material.liquid") },
            ]}
            onChange={(v) => set((d) => void (d.appearance.dockSurface = v))}
          />
          <AeroSegmented<SurfaceStyle>
            label={t("settings.theme.settingsMaterial")}
            value={appearance.settingsSurface}
            options={[
              { value: "aero", label: t("material.classic") },
              { value: "liquid", label: t("material.liquid") },
            ]}
            onChange={(v) => set((d) => void (d.appearance.settingsSurface = v))}
          />
          <p className="settings-note">{t("settings.theme.materialNote")}</p>

        </section>

        {/* ---- dock ---- */}
        <section className="settings-card glass">
          <h2>{t("settings.dock.title")}</h2>
          <AeroSegmented<DockEdge>
            label={t("settings.dock.position")}
            value={dock.edge}
            options={[
              { value: "bottom", label: t("edge.bottom") },
              { value: "top", label: t("edge.top") },
              { value: "left", label: t("edge.left") },
              { value: "right", label: t("edge.right") },
            ]}
            onChange={(edge) => set((d) => void (d.dock.edge = edge))}
          />
          {monitors.length > 1 && (
            <AeroSegmented<string>
              label={t("settings.dock.monitor")}
              value={dock.monitor ?? ""}
              options={monitors.map((m) => ({
                value: m.isPrimary ? "" : m.name,
                label: `${m.name.replace(/^\\\\\.\\/, "")}${m.isPrimary ? ` ${t("settings.dock.primary")}` : ""}`,
              }))}
              onChange={(name) => set((d) => void (d.dock.monitor = name || null))}
            />
          )}
          <AeroSlider
            label={t("settings.dock.iconSize")}
            value={dock.iconSize}
            min={32}
            max={80}
            step={2}
            format={(v) => `${v}px`}
            onChange={(v) => set((d) => void (d.dock.iconSize = v))}
          />
          <AeroToggle
            label={t("settings.dock.magnification")}
            checked={dock.magnification}
            onChange={(v) => set((d) => void (d.dock.magnification = v))}
          />
          {dock.magnification && (
            <AeroSlider
              label={t("settings.dock.magnificationAmount")}
              value={dock.magnificationScale}
              min={1.1}
              max={1.9}
              step={0.05}
              format={(v) => `${Math.round((v - 1) * 100)}%`}
              onChange={(v) => set((d) => void (d.dock.magnificationScale = v))}
            />
          )}
          <AeroToggle
            label={t("settings.dock.floating")}
            checked={dock.floating}
            onChange={(v) => set((d) => void (d.dock.floating = v))}
          />
          <AeroToggle
            label={t("settings.dock.runningApps")}
            checked={dock.showRunningApps}
            onChange={(v) => set((d) => void (d.dock.showRunningApps = v))}
          />
          <AeroToggle
            label={t("settings.dock.autoHide")}
            checked={dock.autoHide}
            hint={t("settings.dock.autoHideHint")}
            onChange={(v) => set((d) => void (d.dock.autoHide = v))}
          />
          {dock.autoHide && (
            <AeroSlider
              label={t("settings.dock.hideAfter")}
              value={dock.autoHideDelayMs}
              min={200}
              max={5000}
              step={100}
              format={(v) => (v >= 1000 ? `${(v / 1000).toFixed(1)}s` : `${v}ms`)}
              onChange={(v) => set((d) => void (d.dock.autoHideDelayMs = v))}
            />
          )}
          {!dock.autoHide && (
            <AeroToggle
              label={t("settings.dock.reserveSpace")}
              checked={dock.reserveSpace}
              hint={t("settings.dock.reserveSpaceHint")}
              onChange={(v) => set((d) => void (d.dock.reserveSpace = v))}
            />
          )}
          <AeroToggle
            label={t("settings.dock.hideForFullscreen")}
            checked={dock.hideForFullscreen}
            hint={t("settings.dock.hideForFullscreenHint")}
            onChange={(v) => set((d) => void (d.dock.hideForFullscreen = v))}
          />
          <AeroToggle
            label={t("settings.dock.previews")}
            checked={dock.showWindowPreviews}
            hint={t("settings.dock.previewsHint")}
            onChange={(v) => set((d) => void (d.dock.showWindowPreviews = v))}
          />
          <AeroToggle
            label={t("settings.dock.attention")}
            checked={dock.attentionBounce}
            hint={t("settings.dock.attentionHint")}
            onChange={(v) => set((d) => void (d.dock.attentionBounce = v))}
          />
        </section>

        {/* ---- what the dock shows ---- */}
        <section className="settings-card glass">
          <h2>{t("settings.items.title")}</h2>
          <AeroToggle
            label={t("settings.items.search")}
            checked={dock.showSearchButton}
            onChange={(v) => set((d) => void (d.dock.showSearchButton = v))}
          />
          <AeroToggle
            label={t("settings.items.settings")}
            checked={dock.showSettingsButton}
            onChange={(v) => set((d) => void (d.dock.showSettingsButton = v))}
          />
          <AeroToggle
            label={t("settings.items.clock")}
            checked={dock.showClock}
            onChange={(v) => set((d) => void (d.dock.showClock = v))}
          />
          <AeroToggle
            label={t("settings.items.status")}
            checked={dock.showSystemStatus}
            onChange={(v) => set((d) => void (d.dock.showSystemStatus = v))}
          />
        </section>

        {/* ---- appearance ---- */}
        <section className="settings-card glass">
          <h2>{t("settings.glass.title")}</h2>
          <AeroSlider
            label={t("settings.glass.opacity")}
            value={appearance.transparency}
            min={0.3}
            max={1}
            format={pctFmt}
            onChange={(v) => set((d) => void (d.appearance.transparency = v))}
          />
          <AeroSlider
            label={t("settings.glass.intensity")}
            value={appearance.glassIntensity}
            min={0}
            max={1}
            format={pctFmt}
            onChange={(v) => set((d) => void (d.appearance.glassIntensity = v))}
          />
          <AeroSlider
            label={t("settings.glass.bloom")}
            value={appearance.bloomAmount}
            min={0}
            max={1}
            format={pctFmt}
            onChange={(v) => set((d) => void (d.appearance.bloomAmount = v))}
          />
          <AeroSlider
            label={t("settings.glass.reflections")}
            value={appearance.reflectionStrength}
            min={0}
            max={1}
            format={pctFmt}
            onChange={(v) => set((d) => void (d.appearance.reflectionStrength = v))}
          />
          <AeroSlider
            label={t("settings.glass.streaks")}
            value={appearance.glassStreaks}
            min={0}
            max={1}
            format={pctFmt}
            onChange={(v) => set((d) => void (d.appearance.glassStreaks = v))}
          />
          <AeroSlider
            label={t("settings.glass.afterglow")}
            value={appearance.afterglow}
            min={0}
            max={1}
            format={pctFmt}
            onChange={(v) => set((d) => void (d.appearance.afterglow = v))}
          />
          <AeroSegmented<string>
            label={t("settings.glass.scene")}
            value={appearance.scene}
            options={[
              { value: "none", label: t("scene.none") },
              { value: "dust", label: t("scene.dust") },
              { value: "rain", label: t("scene.rain") },
              { value: "snow", label: t("scene.snow") },
              { value: "bubbles", label: t("scene.ocean") },
              { value: "aurora", label: t("scene.aurora") },
            ]}
            onChange={(v) => set((d) => void (d.appearance.scene = v))}
          />
          <AeroSlider
            label={t("settings.glass.particles")}
            value={appearance.particleDensity}
            min={0}
            max={1}
            format={pctFmt}
            onChange={(v) => set((d) => void (d.appearance.particleDensity = v))}
          />
          <AeroToggle
            label={t("settings.glass.wallpaperTint")}
            checked={appearance.wallpaperSync}
            hint={t("settings.glass.wallpaperTintHint")}
            onChange={(v) => set((d) => void (d.appearance.wallpaperSync = v))}
          />
          <AeroSlider
            label={t("settings.glass.speed")}
            value={appearance.animationSpeed}
            min={0.5}
            max={2}
            format={(v) => `${v.toFixed(2)}×`}
            onChange={(v) => set((d) => void (d.appearance.animationSpeed = v))}
          />
        </section>

        {/* ---- behavior ---- */}
        <section className="settings-card glass">
          <h2>{t("settings.behavior.title")}</h2>
          <AeroSegmented<string>
            label={t("settings.behavior.language")}
            value={LANGUAGES.some((l) => l.code === settings.language) ? settings.language : "system"}
            options={[
              { value: "system", label: t("settings.behavior.languageSystem") },
              ...LANGUAGES.map((l) => ({ value: l.code, label: l.name })),
            ]}
            onChange={(v) => set((d) => void (d.language = v))}
          />
          <AeroToggle
            label={t("settings.behavior.startup")}
            checked={settings.launchAtStartup}
            onChange={toggleStartup}
          />
          <AeroToggle
            label={t("settings.behavior.hideTaskbar")}
            checked={settings.hideTaskbar}
            hint={t("settings.behavior.hideTaskbarHint")}
            onChange={(v) => {
              ipc.setTaskbarHidden(v).catch((e) => {
                console.error("taskbar toggle failed", e);
                setStatus({ tone: "error", text: t("settings.status.taskbarFailed", { error: String(e) }) });
              });
              set((d) => void (d.hideTaskbar = v));
            }}
          />
          <div className="ctl-row">
            <span className="ctl-label">{t("settings.behavior.file")}</span>
            <div className="ctl-actions">
              <button
                className="aero-button"
                onClick={() =>
                  ipc
                    .exportSettingsFile()
                    .then((path) => setStatus({ tone: "ok", text: t("settings.status.exported", { path }) }))
                    .catch((e) => {
                      console.error("export failed", e);
                      setStatus({ tone: "error", text: t("settings.status.exportFailed", { error: String(e) }) });
                    })
                }
              >
                {t("settings.behavior.export")}
              </button>
              <button className="aero-button" onClick={() => importRef.current?.click()}>
                {t("settings.behavior.import")}
              </button>
              <input
                ref={importRef}
                type="file"
                accept=".json"
                hidden
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) doImport(f);
                  e.target.value = "";
                }}
              />
            </div>
          </div>
          <div className="ctl-row">
            <span className="ctl-label">{t("settings.behavior.quitLabel")}</span>
            <div className="ctl-actions">
              <button
                className="aero-button aero-button-danger"
                onClick={() =>
                  ipc
                    .quitApp()
                    .catch((e) =>
                      setStatus({ tone: "error", text: t("settings.status.quitFailed", { error: String(e) }) }),
                    )
                }
              >
                {t("settings.behavior.quit")}
              </button>
            </div>
          </div>
          <p className="settings-note">{t("settings.behavior.quitNote")}</p>
          {status && (
            <p className="settings-note" data-tone={status.tone} role="status">
              {status.text}
            </p>
          )}
        </section>

        <ModesCard
          settings={settings}
          onStatus={(tone, text) => setStatus({ tone, text })}
        />

        <AudioCard
          settings={settings}
          onStatus={(tone, text) => setStatus({ tone, text })}
        />

        <WidgetsCard
          settings={settings}
          onStatus={(tone, text) => setStatus({ tone, text })}
        />

        {/* ---- support ---- */}
        <section className="settings-card glass settings-support">
          <h2>
            {t("support.title")} <span aria-hidden>☕</span>
          </h2>
          <p className="settings-note settings-support-copy">{t("support.copy")}</p>
          <div className="settings-support-actions">
            <button className="settings-support-cta" onClick={() => void openLink(KOFI_URL)}>
              {t("support.cta")} <span aria-hidden>&rarr;</span>
            </button>
          </div>
        </section>

        {/* ---- about ---- */}
        <section className="settings-card glass">
          <h2>{t("settings.about.title")}</h2>
          <div className="ctl-row">
            <span className="ctl-label">{t("settings.about.version")}</span>
            <span className="settings-about-value">Aero Dock {__APP_VERSION__}</span>
          </div>
          {storage && (
            <>
              <div className="ctl-row">
                <span className="ctl-label">{t("settings.about.storage")}</span>
                <span className="settings-about-value">
                  {storage.portable ? t("settings.about.portable") : t("settings.about.installed")}
                </span>
              </div>
              <p className="settings-note settings-path">{storage.dataDir}</p>
            </>
          )}
          <div className="ctl-row">
            <span className="ctl-label">{t("settings.about.project")}</span>
            <div className="ctl-actions">
              <button className="aero-button" onClick={() => void openLink(REPO_URL)}>
                {t("settings.about.github")}
              </button>
              <button className="aero-button" onClick={() => void openLink(KOFI_URL)}>
                {t("support.cta")}
              </button>
            </div>
          </div>
        </section>

        <footer className="settings-footer">
          {t("settings.footer", { version: __APP_VERSION__ })}
        </footer>
      </main>
    </div>
  );
}
