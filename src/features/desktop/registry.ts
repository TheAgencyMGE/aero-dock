/**
 * The widget catalogue.
 *
 * Adding a kind means adding a component and one line here. Nothing else
 * in the desktop layer knows what kinds exist: the frame, the dragging,
 * the materials and the settings list all read from this table.
 */

import type { ComponentType } from "react";
import type { MessageKey } from "../../i18n";
import type { WidgetInstance, WidgetKind } from "../../ipc/types";
import { CalendarWidget } from "./widgets/CalendarWidget";
import { ClockWidget } from "./widgets/ClockWidget";
import { MusicWidget } from "./widgets/MusicWidget";
import { StatsWidget } from "./widgets/StatsWidget";
import { WeatherWidget } from "./widgets/WeatherWidget";

/** Every widget component gets the instance it is rendering. */
export interface WidgetProps {
  widget: WidgetInstance;
  /** Whether the user has allowed the one widget that goes online to do
   *  so. Passed to every widget rather than read globally, so a kind that
   *  needs the network cannot forget to ask. */
  allowNetwork: boolean;
}

export interface WidgetDefinition {
  kind: WidgetKind;
  /** Catalog key for the widget's name; show it with t(). */
  label: MessageKey;
  /** Catalog key for one line in the settings list. */
  description: MessageKey;
  component: ComponentType<WidgetProps>;
  /** Smallest size that still reads, in CSS pixels. */
  minWidth: number;
  minHeight: number;
  /** True for anything that leaves the machine. Only weather does. */
  network?: boolean;
}

export const WIDGETS: WidgetDefinition[] = [
  {
    kind: "clock",
    label: "widget.clock.name",
    description: "widget.clock.description",
    component: ClockWidget,
    minWidth: 140,
    minHeight: 140,
  },
  {
    kind: "calendar",
    label: "widget.calendar.name",
    description: "widget.calendar.description",
    component: CalendarWidget,
    minWidth: 210,
    minHeight: 210,
  },
  {
    kind: "weather",
    label: "widget.weather.name",
    description: "widget.weather.description",
    component: WeatherWidget,
    minWidth: 200,
    minHeight: 150,
    network: true,
  },
  {
    kind: "systemStats",
    label: "widget.systemStats.name",
    description: "widget.systemStats.description",
    component: StatsWidget,
    minWidth: 190,
    minHeight: 160,
  },
  {
    kind: "music",
    label: "widget.music.name",
    description: "widget.music.description",
    component: MusicWidget,
    minWidth: 240,
    minHeight: 120,
  },
];

const BY_KIND = new Map(WIDGETS.map((w) => [w.kind, w]));

export function definitionFor(kind: WidgetKind): WidgetDefinition | undefined {
  return BY_KIND.get(kind);
}
