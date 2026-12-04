/**
 * First-launch welcome: a glass card blooming above the empty dock.
 * One choice, zero clutter: bring your apps over, or start clean.
 */

import { motion } from "motion/react";
import { useState } from "react";
import { ipc } from "../../ipc/commands";
import { t, useT } from "../../i18n";
import { KOFI_URL } from "../../links";
import type { DockEdge } from "../../ipc/types";
import { bloomOffset, edgePanelStyle } from "../dock/menuStore";
import { springs } from "../../engine/animation/springs";
import { notify } from "../feedback/toastStore";
import { importStarterApps, startEmpty } from "./firstRun";
import "./welcome.css";

export function Welcome({ edge }: { edge: DockEdge }) {
  useT();
  const [busy, setBusy] = useState(false);

  const run = (action: () => Promise<void>) => {
    setBusy(true);
    action().catch((e) => {
      notify.error(t("welcome.setupFailed"), e);
      setBusy(false);
    });
    // success needs no cleanup: the settings event flips
    // onboardingComplete and this card unmounts
  };

  return (
    <motion.div
      className="welcome-card glass"
      style={{
        ...edgePanelStyle(edge, "calc(var(--icon-size) * 1.2 + 52px)"),
        width: 380,
        zIndex: 90,
      }}
      initial={{ opacity: 0, scale: 0.85, ...bloomOffset(edge) }}
      animate={{ opacity: 1, scale: 1, x: 0, y: 0 }}
      exit={{ opacity: 0, scale: 0.94, filter: "blur(6px)", transition: { duration: 0.2 } }}
      transition={{ ...springs.bloom, delay: 0.25 }}
    >
      <span className="welcome-orb" aria-hidden />
      <h1>{t("welcome.title")}</h1>
      <p>{t("welcome.lead")}</p>
      <div className="welcome-actions">
        <button className="welcome-primary" disabled={busy} onClick={() => run(importStarterApps)}>
          {busy ? t("welcome.importing") : t("welcome.import")}
        </button>
        <button className="welcome-secondary" disabled={busy} onClick={() => run(startEmpty)}>
          {t("welcome.empty")}
        </button>
      </div>
      <p className="welcome-hint">
        {t("welcome.tip")}
      </p>
      <p className="welcome-support">
        {t("welcome.support")}{" "}
        <button
          className="welcome-support-link"
          onClick={() =>
            ipc
              .launch(KOFI_URL)
              .catch((e) => notify.error(t("welcome.browserFailed"), e))
          }
        >
          {t("support.cta")} ☕
        </button>
      </p>
    </motion.div>
  );
}
