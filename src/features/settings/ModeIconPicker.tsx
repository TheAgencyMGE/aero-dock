/**
 * Choosing a mode's tile icon.
 *
 * The grid is laid out inline rather than in a popover. A floating panel
 * has to win a positioning fight with whatever is around it, and it lost
 * that fight once already; a plain wrapped grid cannot be covered, cannot
 * be clipped, and works the same at every window size.
 */

import { useState } from "react";
import { useT, type MessageKey } from "../../i18n";

/** Emoji render as pictures; a letter has to be drawn as type. */
export function isPictorial(glyph: string): boolean {
  return /\p{Extended_Pictographic}/u.test(glyph);
}

/** What the tile shows: the chosen glyph, else the name's first letter. */
export function resolveGlyph(name: string, glyph: string): string {
  const trimmed = glyph.trim();
  if (trimmed) return trimmed;
  return name.trim().charAt(0).toUpperCase() || "M";
}

/** Ordered by theme so related icons sit together in the wrapped grid. */
const PRESETS: { glyph: string; label: string }[] = [
  { glyph: "💼", label: "icons.briefcase" },
  { glyph: "📊", label: "icons.chart" },
  { glyph: "📝", label: "icons.notes" },
  { glyph: "🗂️", label: "icons.files" },
  { glyph: "📅", label: "icons.calendar" },
  { glyph: "🏢", label: "icons.office" },
  { glyph: "✉️", label: "icons.mail" },
  { glyph: "🎯", label: "icons.focus" },
  { glyph: "💻", label: "icons.code" },
  { glyph: "🛠️", label: "icons.tools" },
  { glyph: "🧩", label: "icons.pieces" },
  { glyph: "⚙️", label: "icons.settings" },
  { glyph: "🎨", label: "icons.design" },
  { glyph: "✏️", label: "icons.draw" },
  { glyph: "🧪", label: "icons.experiment" },
  { glyph: "🚀", label: "icons.launch" },
  { glyph: "🎮", label: "icons.games" },
  { glyph: "🕹️", label: "icons.arcade" },
  { glyph: "🎧", label: "icons.headphones" },
  { glyph: "🎵", label: "icons.music" },
  { glyph: "🎬", label: "icons.film" },
  { glyph: "📷", label: "icons.photos" },
  { glyph: "📺", label: "icons.watching" },
  { glyph: "🎲", label: "icons.dice" },
  { glyph: "🫧", label: "icons.bubbles" },
  { glyph: "🌊", label: "icons.water" },
  { glyph: "🌿", label: "icons.leaf" },
  { glyph: "☀️", label: "icons.day" },
  { glyph: "🌙", label: "icons.night" },
  { glyph: "⚡", label: "icons.fast" },
  { glyph: "⭐", label: "icons.star" },
  { glyph: "🏠", label: "icons.home" },
];

interface Props {
  /** The mode's name, used for the letter fallback. */
  name: string;
  glyph: string;
  onChange: (glyph: string) => void;
}

export function ModeIconPicker({ name, glyph, onChange }: Props) {
  const t = useT();
  const [custom, setCustom] = useState("");
  const chosen = glyph.trim();
  const letter = resolveGlyph(name, "");

  return (
    <div className="icon-picker">
      <div className="icon-picker-grid">
        {/* the letter fallback sits first, as one of the choices */}
        <button
          type="button"
          className="icon-picker-option"
          data-active={!chosen}
          title={t("icons.useLetter", { letter })}
          aria-label={t("icons.useLetter", { letter })}
          onClick={() => onChange("")}
        >
          {letter}
        </button>
        {PRESETS.map((preset) => (
          <button
            key={preset.glyph}
            type="button"
            className="icon-picker-option"
            data-emoji="true"
            data-active={chosen === preset.glyph}
            title={t(preset.label as MessageKey)}
            aria-label={t(preset.label as MessageKey)}
            onClick={() => onChange(preset.glyph)}
          >
            {preset.glyph}
          </button>
        ))}
      </div>

      <div className="icon-picker-custom">
        <input
          className="ctl-text ctl-text-short"
          value={custom}
          maxLength={4}
          placeholder={t("icons.other")}
          aria-label={t("icons.custom")}
          onChange={(e) => setCustom(e.target.value)}
          onKeyDown={(e) => {
            if (e.key !== "Enter" || !custom.trim()) return;
            e.preventDefault();
            onChange(custom.trim());
            setCustom("");
          }}
        />
        <button
          type="button"
          className="aero-button"
          disabled={!custom.trim()}
          onClick={() => {
            onChange(custom.trim());
            setCustom("");
          }}
        >
          Use
        </button>
        {chosen && !PRESETS.some((p) => p.glyph === chosen) && (
          <span className="settings-note">Currently {chosen}</span>
        )}
      </div>
    </div>
  );
}
