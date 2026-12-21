/**
 * Pure logic of the visual editor: card config <-> editor state, and which options apply.
 *
 * - Options that don't apply to the current choice (mode, source, week chart) are hidden in the
 *   editor; their values stay in the editor state while editing but are not written.
 * - Default values are not written.
 * - Keys the editor doesn't know (HA's `grid_options`, `visibility`, …) are kept as they are.
 */
import { resolveConfig, type CardConfig, type ProgramConfig } from "../config.js";
import { programAvailable } from "../model/programs.js";
import type { ProgramId } from "../model/types.js";

export const PROGRAM_IDS: readonly ProgramId[] = ["z1", "z2", "z3", "hwc", "cc", "cool1", "cool2", "cool3", "silent"];
export const isZone = (id: ProgramId): boolean => id === "z1" || id === "z2" || id === "z3";
export const DEFAULT_PROGRAMS: readonly ProgramId[] = ["z1", "hwc", "cc"];

export type ProgramDetails = Omit<ProgramConfig, "id">;

export interface EditorState {
  title: string;
  mode: "edit" | "preview";
  programs: ProgramId[];
  /** Settings per program, also of programs not in the list (so remove + add restores them). */
  details: Partial<Record<ProgramId, ProgramDetails>>;
  default_days: "weekdays" | "weekend" | "all" | "today";
  show_preview: boolean;
  layout: "auto" | "wide" | "narrow";
  verify_timeout: number;
  stacked: boolean;
  preview_days: "week" | "today" | "today_tomorrow";
  preview_label: boolean;
  temp_labels: "auto" | "always" | "never";
  theme: "vaillant" | "saunier-duval" | "saunier-duval-dark" | "default";
  accent: string;
  language: string;
  source: "mqtt" | "vaillant_ebus" | "arotherm_genia_ebusd";
  mqtt_prefix: string;
  circuit: string;
  entity_template: string;
  topic_template: string;
  count_message: string;
  entry_id: string;
  refresh_interval: number;
}

export type ScalarKey = Exclude<keyof EditorState, "programs" | "details">;

export const DEFAULT_STATE: Readonly<EditorState> = {
  title: "",
  mode: "edit",
  programs: [...DEFAULT_PROGRAMS],
  details: {},
  default_days: "weekdays",
  show_preview: true,
  layout: "auto",
  verify_timeout: 30,
  stacked: false,
  preview_days: "week",
  preview_label: true,
  temp_labels: "auto",
  theme: "vaillant",
  accent: "",
  language: "",
  source: "mqtt",
  mqtt_prefix: "ebusd",
  circuit: "ctlv2",
  entity_template: "",
  topic_template: "",
  count_message: "",
  entry_id: "",
  refresh_interval: 300,
};

/** Scalar options in the order they are written. */
const SCALAR_ORDER: readonly ScalarKey[] = [
  "title", "mode", "default_days", "show_preview", "layout", "stacked", "preview_days", "preview_label",
  "temp_labels", "theme", "accent", "language", "source", "entry_id", "refresh_interval", "mqtt_prefix",
  "circuit", "entity_template", "topic_template", "count_message", "verify_timeout",
];

/** All top-level keys the editor owns (written by toConfig or deliberately dropped). */
const OWN_KEYS = new Set<string>(["type", "programs", "setback_entity", ...SCALAR_ORDER]);

const THEME_ALIASES: Record<string, EditorState["theme"]> = { brand: "vaillant" };

/** Whether an option applies to the current choice: the single source of truth for show/hide and output. */
export function applies(s: EditorState, key: ScalarKey): boolean {
  const edit = s.mode === "edit";
  const mqtt = s.source === "mqtt";
  switch (key) {
    case "default_days":
    case "show_preview":
    case "layout":
    case "verify_timeout":
      return edit;
    case "stacked":
    case "preview_days":
    case "preview_label":
      return !edit;
    case "temp_labels":
      return !edit || s.show_preview;
    case "mqtt_prefix":
    case "circuit":
    case "entity_template":
    case "topic_template":
    case "count_message":
      return mqtt;
    case "entry_id":
    case "refresh_interval":
      return !mqtt;
    default:
      return true;
  }
}

/**
 * The programs the card shows with the current source. Programs the source doesn't offer
 * (cool1–3/silent without arotherm_genia_ebusd) stay in `s.programs` but are hidden and not
 * written, so switching the source back restores them. When none is left: the defaults,
 * as the card then uses them.
 */
export function shownPrograms(s: EditorState): ProgramId[] {
  const shown = s.programs.filter((id) => programAvailable(s.source, id));
  return shown.length ? shown : [...DEFAULT_PROGRAMS];
}

/** A new list of shown programs, plus the hidden ones of `s` (kept at the end). */
export function withHidden(s: EditorState, shown: readonly ProgramId[]): ProgramId[] {
  return [...shown, ...s.programs.filter((id) => !programAvailable(s.source, id) && !shown.includes(id))];
}

/** Per-program settings that apply to a program with the current source. */
export function programDetailApplies(s: EditorState, id: ProgramId, key: keyof ProgramDetails): boolean {
  switch (key) {
    case "message_prefix":
      return s.source === "mqtt";
    case "setback_entity":
      return isZone(id);
    case "temp_entity":
      return id === "hwc";
    default:
      return true;
  }
}

const clean = (v: unknown): string => (typeof v === "string" ? v.trim() : "");

/**
 * Editor state of a card config. Throws (ConfigError) for configs the card itself rejects, so HA
 * falls back to the YAML editor with the message. `prev`: the state before, whose hidden values
 * are kept when the config doesn't have them (HA calls setConfig with each config the editor sends).
 */
export function fromConfig(config: CardConfig, prev?: EditorState): EditorState {
  resolveConfig(config);
  const raw = config as unknown as Record<string, unknown>;
  const s: EditorState = { ...structuredClone(DEFAULT_STATE) as EditorState };
  for (const key of SCALAR_ORDER) {
    if (raw[key] === undefined || raw[key] === null) continue;
    (s as unknown as Record<string, unknown>)[key] = typeof raw[key] === "string" ? raw[key].trim() : raw[key];
  }
  s.theme = THEME_ALIASES[s.theme] ?? s.theme;

  // hidden options without a value in the config: keep what the user entered before
  if (prev) {
    for (const key of SCALAR_ORDER) {
      if (raw[key] === undefined && !applies(s, key)) (s as unknown as Record<string, unknown>)[key] = prev[key];
    }
  }

  const entries = config.programs ?? DEFAULT_PROGRAMS;
  s.programs = entries.map((e) => (typeof e === "string" ? e : e.id));
  // programs hidden for this source are not in the config: keep them from before
  if (prev) {
    const hidden = prev.programs.filter((id) => !programAvailable(s.source, id) && !s.programs.includes(id));
    if (hidden.length && config.programs === undefined && !prev.programs.some((id) => programAvailable(s.source, id))) {
      s.programs = [...prev.programs];
    } else {
      for (const id of hidden) s.programs.splice(Math.min(prev.programs.indexOf(id), s.programs.length), 0, id);
    }
  }
  s.details = { ...(prev?.details ?? {}) };
  for (const entry of entries) {
    const { id, ...rest } = typeof entry === "string" ? { id: entry } : entry;
    const kept = prev?.details[id] ?? {};
    // listed programs: what the config says; hidden settings (message_prefix with a service source) from before
    const details: ProgramDetails = { ...rest };
    if (rest.message_prefix === undefined && s.source !== "mqtt" && kept.message_prefix) details.message_prefix = kept.message_prefix;
    s.details[id] = details;
  }
  // the top-level `setback_entity` belongs to zone 1: the editor shows and writes it there
  const z1Setback = clean(config.setback_entity);
  if (z1Setback && !s.details.z1?.setback_entity) s.details.z1 = { ...s.details.z1, setback_entity: z1Setback };
  return s;
}

/** The card config of an editor state; `original` supplies `type` and keys the editor doesn't know. */
export function toConfig(s: EditorState, original: Partial<CardConfig> = {}): CardConfig {
  const out: Record<string, unknown> = { type: original.type ?? "custom:ebusd-time-program-card" };
  for (const key of SCALAR_ORDER) {
    if (!applies(s, key)) continue;
    if (key === "mode") writePrograms(s, out); // programs right after mode, like the docs
    let value: unknown = s[key];
    if (typeof value === "string") value = value.trim();
    if (typeof value === "number" && !Number.isFinite(value)) continue;
    if (value === "" || value === DEFAULT_STATE[key]) continue;
    out[key] = value;
  }
  for (const [key, value] of Object.entries(original)) {
    if (!OWN_KEYS.has(key)) out[key] = value;
  }
  return out as unknown as CardConfig;
}

function writePrograms(s: EditorState, out: Record<string, unknown>): void {
  const programs = shownPrograms(s).map((id): ProgramId | ProgramConfig => {
    const entry: ProgramConfig = { id };
    const d = s.details[id] ?? {};
    for (const key of ["name", "message_prefix", "setback_entity", "temp_entity"] as const) {
      const value = clean(d[key]);
      if (value && programDetailApplies(s, id, key)) entry[key] = value;
    }
    return Object.keys(entry).length === 1 ? id : entry;
  });
  if (JSON.stringify(programs) !== JSON.stringify(DEFAULT_PROGRAMS)) out.programs = programs;
}
