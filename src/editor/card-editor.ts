/**
 * Visual editor of the card (HA's "Edit card" dialog, `getConfigElement`).
 * The config logic lives in editor-config.ts; this file only renders and sends `config-changed`.
 */
import { LitElement, css, html, nothing, type TemplateResult } from "lit";
import type { CardConfig } from "../config.js";
import type { Hass } from "../hass.js";
import { LANGUAGES } from "../i18n/index.js";
import { programAvailable } from "../model/programs.js";
import type { ProgramId } from "../model/types.js";
import { applies, fromConfig, isZone, PROGRAM_IDS, shownPrograms, toConfig, withHidden, type EditorState, type ProgramDetails, type ScalarKey } from "./editor-config.js";
import { editorStrings, type EditorStrings } from "./strings.js";

export const EDITOR_TAG = "ebusd-time-program-card-editor";

const PROGRAM_SHORT: Record<ProgramId, string> = { z1: "Z1", z2: "Z2", z3: "Z3", hwc: "HWC", cc: "CC", cool1: "COOL Z1", cool2: "COOL Z2", cool3: "COOL Z3", silent: "SIL" };
const MESSAGE_PREFIX: Record<ProgramId, string> = {
  z1: "Z1Timer",
  z2: "Z2Timer",
  z3: "Z3Timer",
  hwc: "HwcTimer",
  cc: "CcTimer",
  cool1: "CoolingTimer",
  cool2: "Z2CoolingTimer",
  cool3: "Z3CoolingTimer",
  silent: "SilentTimer",
};

const LANGUAGE_NAMES: Record<string, string> = {
  en: "English",
  "en-GB": "English (UK)",
  de: "Deutsch",
  fr: "Français",
  es: "Español",
  it: "Italiano",
  nl: "Nederlands",
  pl: "Polski",
  hu: "Magyar",
  ro: "Română",
  uk: "Українська",
  sv: "Svenska",
  da: "Dansk",
  el: "Ελληνικά",
};

/** Small picture of each theme for the theme tiles. */
const THEME_TILES = [
  { id: "vaillant", bg: "#16181b", fg: "#e9e9ea", accent: "#3fa38f", bar: "#d9534f" },
  { id: "saunier-duval", bg: "#ffffff", fg: "#222222", accent: "#d2232a", bar: "#d2232a" },
  { id: "saunier-duval-dark", bg: "#1b1b1d", fg: "#eeeeee", accent: "#e0383e", bar: "#e0383e" },
  { id: "default", bg: "var(--card-background-color, #fff)", fg: "var(--primary-text-color, #222)", accent: "var(--primary-color, #03a9f4)", bar: "var(--primary-color, #03a9f4)" },
] as const;

const SOURCES = ["mqtt", "vaillant_ebus", "arotherm_genia_ebusd"] as const;

type EntityPickerEvent = CustomEvent<{ value?: string }>;

export class EbusdTimeProgramCardEditor extends LitElement {
  static override properties = {
    hass: { attribute: false },
    _state: { state: true },
    _open: { state: true },
    _openProgram: { state: true },
    _pickerReady: { state: true },
  };

  declare hass: Hass | undefined;
  declare _state: EditorState | undefined;
  declare _open: Set<string>;
  declare _openProgram: ProgramId | null;
  declare _pickerReady: boolean;
  private _config: CardConfig | undefined;

  constructor() {
    super();
    this._open = new Set(["general", "programs", "mode"]);
    this._openProgram = null;
    this._pickerReady = !!customElements.get("ha-entity-picker");
  }

  /** Called by HA with the card config; throws for invalid ones (HA then offers the YAML editor). */
  setConfig(config: CardConfig): void {
    this._state = fromConfig(config, this._state);
    this._config = config;
  }

  override connectedCallback(): void {
    super.connectedCallback();
    if (!this._pickerReady) void this._loadEntityPicker();
  }

  /**
   * `ha-entity-picker` is loaded lazily by HA. Asking a built-in card for its editor loads it;
   * until then (or if that fails) the fields are plain text inputs.
   */
  private async _loadEntityPicker(): Promise<void> {
    try {
      const entities = customElements.get("hui-entities-card") as unknown as { getConfigElement?: () => Promise<unknown> } | undefined;
      await entities?.getConfigElement?.();
      await Promise.race([customElements.whenDefined("ha-entity-picker"), new Promise((r) => setTimeout(r, 3000))]);
    } catch {
      // keep the text inputs
    }
    this._pickerReady = !!customElements.get("ha-entity-picker");
  }

  private get _t(): EditorStrings {
    return editorStrings(this.hass?.locale?.language ?? this.hass?.language);
  }

  private _update(state: EditorState): void {
    this._state = state;
    const config = toConfig(state, this._config ?? {});
    this._config = config;
    this.dispatchEvent(new CustomEvent("config-changed", { detail: { config }, bubbles: true, composed: true }));
  }

  private _set<K extends ScalarKey>(key: K, value: EditorState[K]): void {
    if (!this._state) return;
    this._update({ ...this._state, [key]: value });
  }

  private _setPrograms(programs: ProgramId[]): void {
    if (!this._state) return;
    this._update({ ...this._state, programs: withHidden(this._state, programs) });
  }

  private _setDetail(id: ProgramId, key: keyof ProgramDetails, value: string): void {
    if (!this._state) return;
    const details = { ...this._state.details, [id]: { ...this._state.details[id], [key]: value } };
    this._update({ ...this._state, details });
  }

  private _toggle(section: string): void {
    const open = new Set(this._open);
    if (open.has(section)) open.delete(section);
    else open.add(section);
    this._open = open;
  }

  // ---------- building blocks ----------

  private _panel(id: string, icon: string, title: string, subtitle: string, body: () => TemplateResult): TemplateResult {
    const open = this._open.has(id);
    return html`<section class="panel">
      <button class="panel-head" @click=${() => this._toggle(id)} aria-expanded=${open ? "true" : "false"}>
        <span class="icon" aria-hidden="true">${icon}</span>
        <span class="panel-title">${title}<small>${subtitle}</small></span>
        <span class="chevron ${open ? "open" : ""}" aria-hidden="true">▾</span>
      </button>
      ${open ? html`<div class="panel-body">${body()}</div>` : nothing}
    </section>`;
  }

  private _text(label: string, value: string, onInput: (v: string) => void, opts: { placeholder?: string; helper?: string; mono?: boolean } = {}): TemplateResult {
    return html`<label class="field">
      <span class="field-label">${label}</span>
      <input class=${opts.mono ? "mono" : ""} .value=${value} placeholder=${opts.placeholder ?? ""}
        @change=${(e: Event) => onInput((e.target as HTMLInputElement).value)} />
      ${opts.helper ? html`<span class="helper">${opts.helper}</span>` : nothing}
    </label>`;
  }

  private _number(label: string, value: number, onInput: (v: number) => void, opts: { min: number; max: number; unit: string; helper?: string }): TemplateResult {
    return html`<label class="field">
      <span class="field-label">${label}</span>
      <span class="with-unit">
        <input type="number" min=${opts.min} max=${opts.max} .value=${String(value)}
          @change=${(e: Event) => {
            const n = (e.target as HTMLInputElement).valueAsNumber;
            onInput(Number.isFinite(n) ? Math.min(opts.max, Math.max(opts.min, n)) : NaN);
          }} />
        <span class="unit">${opts.unit}</span>
      </span>
      ${opts.helper ? html`<span class="helper">${opts.helper}</span>` : nothing}
    </label>`;
  }

  private _entity(label: string, value: string, placeholder: string, helper: string, onChange: (v: string) => void): TemplateResult {
    if (!this._pickerReady || !this.hass) return this._text(label, value, onChange, { placeholder, helper, mono: true });
    return html`<div class="field">
      <ha-entity-picker
        .hass=${this.hass}
        .value=${value}
        .label=${label}
        .placeholder=${placeholder}
        .includeDomains=${["sensor", "number", "input_number"]}
        allow-custom-entity
        @value-changed=${(e: EntityPickerEvent) => onChange(e.detail.value ?? "")}
      ></ha-entity-picker>
      <span class="helper">${helper}${value ? "" : ` · ${placeholder}`}</span>
    </div>`;
  }

  private _segmented(label: string, value: string, options: [string, string][], onChange: (v: string) => void, opts: { disabled?: string; helper?: string } = {}): TemplateResult {
    return html`<div class="field ${opts.disabled ? "disabled" : ""}">
      <span class="field-label">${label}</span>
      <div class="segmented" role="radiogroup" aria-label=${label}>
        ${options.map(
          ([v, t]) => html`<button role="radio" aria-checked=${v === value ? "true" : "false"} ?disabled=${!!opts.disabled} @click=${() => onChange(v)}>${t}</button>`,
        )}
      </div>
      ${opts.disabled ? html`<span class="helper why">⚠ ${opts.disabled}</span>` : opts.helper ? html`<span class="helper">${opts.helper}</span>` : nothing}
    </div>`;
  }

  private _switch(label: string, helper: string, value: boolean, onChange: (v: boolean) => void): TemplateResult {
    return html`<label class="switch-row">
      <span><span class="switch-label">${label}</span><span class="helper">${helper}</span></span>
      <input type="checkbox" role="switch" .checked=${value} @change=${(e: Event) => onChange((e.target as HTMLInputElement).checked)} />
    </label>`;
  }

  // ---------- sections ----------

  private _renderGeneral(s: EditorState, t: EditorStrings): TemplateResult {
    const modes = [
      ["edit", "✎", t.modeEdit, t.modeEditHint],
      ["preview", "▤", t.modePreview, t.modePreviewHint],
    ] as const;
    return html`
      ${this._text(t.title, s.title, (v) => this._set("title", v), { placeholder: t.titlePlaceholder })}
      <div class="field">
        <span class="field-label">${t.mode}</span>
        <div class="tiles two" role="radiogroup" aria-label=${t.mode}>
          ${modes.map(
            ([id, icon, label, hint]) => html`<button class="tile" role="radio" aria-checked=${s.mode === id ? "true" : "false"} @click=${() => this._set("mode", id)}>
              <span class="tile-icon" aria-hidden="true">${icon}</span><b>${label}</b><small>${hint}</small>
            </button>`,
          )}
        </div>
      </div>`;
  }

  private _renderPrograms(s: EditorState, t: EditorStrings): TemplateResult {
    const programs = shownPrograms(s);
    const missing = PROGRAM_IDS.filter((id) => programAvailable(s.source, id) && !programs.includes(id));
    const move = (i: number, d: -1 | 1) => {
      const list = [...programs];
      [list[i], list[i + d]] = [list[i + d]!, list[i]!];
      this._setPrograms(list);
    };
    const service = s.source !== "mqtt";
    return html`
      <ul class="programs">
        ${programs.map((id, i) => {
          const d = s.details[id] ?? {};
          const open = this._openProgram === id;
          const name = d.name?.trim();
          const missingEntity = service && ((isZone(id) && !d.setback_entity?.trim()) || (id === "hwc" && !d.temp_entity?.trim()));
          return html`<li class=${open ? "open" : ""}>
            <div class="program-row">
              <span class="order">
                <button title=${t.moveUp} aria-label=${t.moveUp} ?disabled=${i === 0} @click=${() => move(i, -1)}>▲</button>
                <button title=${t.moveDown} aria-label=${t.moveDown} ?disabled=${i === programs.length - 1} @click=${() => move(i, 1)}>▼</button>
              </span>
              <span class="badge">${PROGRAM_SHORT[id]}</span>
              <span class="program-name">
                ${name || t.program[id]}
                ${name ? html`<small>${t.program[id]}</small>` : nothing}
                ${missingEntity ? html`<small class="why">⚠ ${isZone(id) ? t.setbackMissing : t.tempMissing}</small>` : nothing}
              </span>
              <button class="icon-btn" title=${t.settings} aria-label=${t.settings} aria-expanded=${open ? "true" : "false"}
                @click=${() => (this._openProgram = open ? null : id)}>⚙</button>
              <button class="icon-btn" title=${programs.length === 1 ? t.removeLast : t.remove} aria-label=${t.remove}
                ?disabled=${programs.length === 1} @click=${() => this._setPrograms(programs.filter((x) => x !== id))}>✕</button>
            </div>
            ${open ? this._renderProgramDetails(s, t, id) : nothing}
          </li>`;
        })}
      </ul>
      ${missing.length
        ? html`<div class="add-row">
            <span class="field-label">${t.add}</span>
            ${missing.map((id) => html`<button class="chip" @click=${() => this._setPrograms([...programs, id])}>+ ${t.program[id]}</button>`)}
          </div>`
        : nothing}
      <p class="helper">${t.programsHelp}</p>`;
  }

  private _renderProgramDetails(s: EditorState, t: EditorStrings, id: ProgramId): TemplateResult {
    const d = s.details[id] ?? {};
    const mqtt = s.source === "mqtt";
    const prefix = `${s.mqtt_prefix || "ebusd"}_${s.circuit || "ctlv2"}`.toLowerCase();
    return html`<div class="program-details">
      ${this._text(t.name, d.name ?? "", (v) => this._setDetail(id, "name", v), { placeholder: t.program[id], helper: t.nameHelp })}
      ${isZone(id)
        ? this._entity(t.setbackEntity, d.setback_entity ?? "", mqtt ? `sensor.${prefix}_${id}setbacktemp` : "number.…", t.setbackEntityHelp, (v) =>
            this._setDetail(id, "setback_entity", v),
          )
        : nothing}
      ${id === "hwc"
        ? this._entity(t.tempEntity, d.temp_entity ?? "", mqtt ? `sensor.${prefix}_hwctempdesired` : "number.…", t.tempEntityHelp, (v) =>
            this._setDetail(id, "temp_entity", v),
          )
        : nothing}
      ${mqtt
        ? this._text(t.messagePrefix, d.message_prefix ?? "", (v) => this._setDetail(id, "message_prefix", v), {
            mono: true,
            placeholder: MESSAGE_PREFIX[id],
            helper: t.messagePrefixHelp,
          })
        : nothing}
      ${!isZone(id) && id !== "hwc" && !mqtt ? html`<p class="helper">${t.noMoreSettings}</p>` : nothing}
    </div>`;
  }

  private _renderModeOptions(s: EditorState, t: EditorStrings): TemplateResult {
    const tempLabels = this._segmented(
      t.tempLabels,
      s.temp_labels,
      [["auto", t.tempLabelsAuto], ["always", t.tempLabelsAlways], ["never", t.tempLabelsNever]],
      (v) => this._set("temp_labels", v as EditorState["temp_labels"]),
      applies(s, "temp_labels") ? { helper: t.tempLabelsHelp } : { disabled: t.tempLabelsDisabled },
    );
    if (s.mode === "edit") {
      return html`
        ${this._segmented(t.defaultDays, s.default_days, [["weekdays", t.daysWeekdays], ["weekend", t.daysWeekend], ["all", t.daysAll], ["today", t.daysToday]], (v) =>
          this._set("default_days", v as EditorState["default_days"]),
        )}
        ${this._segmented(t.layout, s.layout, [["auto", t.layoutAuto], ["wide", t.layoutWide], ["narrow", t.layoutNarrow]], (v) => this._set("layout", v as EditorState["layout"]), {
          helper: t.layoutHelp,
        })}
        ${this._switch(t.weekChart, t.weekChartHelp, s.show_preview, (v) => this._set("show_preview", v))}
        ${tempLabels}
      `;
    }
    return html`
      ${this._segmented(t.rows, s.preview_days, [["week", t.rowsWeek], ["today_tomorrow", t.rowsTodayTomorrow], ["today", t.rowsToday]], (v) =>
        this._set("preview_days", v as EditorState["preview_days"]),
      )}
      ${this._switch(t.stacked, t.stackedHelp, s.stacked, (v) => this._set("stacked", v))}
      ${this._switch(t.previewLabel, t.previewLabelHelp, s.preview_label, (v) => this._set("preview_label", v))}
      ${tempLabels}
    `;
  }

  private _renderAppearance(s: EditorState, t: EditorStrings): TemplateResult {
    const hex = /^#[0-9a-f]{6}$/i.test(s.accent) ? s.accent : (THEME_TILES.find((x) => x.id === s.theme)?.accent ?? "#3fa38f");
    return html`
      <div class="field">
        <span class="field-label">${t.theme}</span>
        <div class="theme-tiles" role="radiogroup" aria-label=${t.theme}>
          ${THEME_TILES.map(
            (tile) => html`<button class="theme" role="radio" aria-checked=${s.theme === tile.id ? "true" : "false"} @click=${() => this._set("theme", tile.id)}>
              <svg viewBox="0 0 80 44" aria-hidden="true">
                <rect x=".5" y=".5" width="79" height="43" rx="6" fill=${tile.bg} stroke="rgba(127,127,127,.35)" />
                <rect x="8" y="7" width="28" height="4" rx="2" fill=${tile.fg} opacity=".8" />
                <circle cx="70" cy="9" r="3" fill=${s.accent && s.theme === tile.id ? s.accent : tile.accent} />
                ${[0, 1, 2].map(
                  (r) => html`<rect x="8" y=${18 + r * 7} width="64" height="4" rx="2" fill=${tile.fg} opacity=".12" />
                    <rect x=${14 + r * 9} y=${18 + r * 7} width=${22 + r * 6} height="4" rx="2" fill=${tile.bar} />`,
                )}
              </svg>
              <span>${t.themeNames[tile.id]}</span>
            </button>`,
          )}
        </div>
        ${s.theme === "default" ? html`<span class="helper">${t.themeDefaultHelp}</span>` : nothing}
      </div>
      <div class="field">
        <span class="field-label">${t.accent}</span>
        <span class="color-row">
          <input type="color" aria-label=${t.accent} .value=${hex.startsWith("#") ? hex : "#3fa38f"} @change=${(e: Event) => this._set("accent", (e.target as HTMLInputElement).value)} />
          <input class="mono" aria-label=${t.accent} .value=${s.accent} placeholder=${t.accentPlaceholder(t.themeNames[s.theme] ?? s.theme)}
            @change=${(e: Event) => this._set("accent", (e.target as HTMLInputElement).value)} />
          <button class="text-btn" ?disabled=${!s.accent} @click=${() => this._set("accent", "")}>${t.reset}</button>
        </span>
        <span class="helper">${t.accentHelp}</span>
      </div>
      <label class="field">
        <span class="field-label">${t.language}</span>
        <select @change=${(e: Event) => this._set("language", (e.target as HTMLSelectElement).value)}>
          <option value="" ?selected=${!s.language}>${t.languageAuto}</option>
          ${Object.keys(LANGUAGES).map((k) => html`<option value=${k} ?selected=${s.language === k}>${LANGUAGE_NAMES[k] ?? k} (${k})</option>`)}
          ${s.language && !LANGUAGES[s.language] ? html`<option value=${s.language} selected>${s.language}</option>` : nothing}
        </select>
      </label>
    `;
  }

  private _renderSource(s: EditorState, t: EditorStrings): TemplateResult {
    const mqtt = s.source === "mqtt";
    return html`
      <div class="tiles three" role="radiogroup" aria-label=${t.source}>
        ${SOURCES.map(
          (id) => html`<button class="tile" role="radio" aria-checked=${s.source === id ? "true" : "false"} @click=${() => this._set("source", id)}>
            <b>${t.sourceNames[id]}</b><small>${t.sourceHints[id]}</small>
          </button>`,
        )}
      </div>
      ${mqtt
        ? html`
            <div class="two-col">
              ${this._text(t.mqttPrefix, s.mqtt_prefix, (v) => this._set("mqtt_prefix", v.trim() || "ebusd"), { mono: true, helper: t.mqttPrefixHelp })}
              ${this._text(t.circuit, s.circuit, (v) => this._set("circuit", v.trim() || "ctlv2"), { mono: true, helper: t.circuitHelp })}
            </div>
            <details class="advanced" ?open=${!!(s.entity_template || s.topic_template || s.count_message)}>
              <summary>${t.advanced}</summary>
              <div class="advanced-body">
                ${this._text(t.entityTemplate, s.entity_template, (v) => this._set("entity_template", v), { mono: true, placeholder: "sensor.{prefix}_{circuit}_{message}_{field}" })}
                ${this._text(t.topicTemplate, s.topic_template, (v) => this._set("topic_template", v), { mono: true, placeholder: "{prefix}/{circuit}/{message}/{action}" })}
                ${this._text(t.countMessage, s.count_message, (v) => this._set("count_message", v), { mono: true, placeholder: t.countMessagePlaceholder })}
              </div>
            </details>`
        : html`
            ${this._number(t.refreshInterval, s.refresh_interval, (v) => this._set("refresh_interval", v), {
              min: 0, max: 86400, unit: t.seconds, helper: t.refreshIntervalHelp,
            })}
            ${this._text(t.entryId, s.entry_id, (v) => this._set("entry_id", v), { mono: true, helper: t.entryIdHelp })}
            <p class="note">${t.serviceNote}</p>`}
    `;
  }

  private _renderWriting(s: EditorState, t: EditorStrings): TemplateResult {
    return this._number(t.verifyTimeout, s.verify_timeout, (v) => this._set("verify_timeout", v), {
      min: 5, max: 600, unit: t.verifyTimeoutUnit, helper: t.verifyTimeoutHelp,
    });
  }

  override render(): TemplateResult | typeof nothing {
    const s = this._state;
    if (!s) return nothing;
    const t = this._t;
    const edit = s.mode === "edit";
    return html`
      ${this._panel("general", "▣", t.general, s.title || t.generalSub, () => this._renderGeneral(s, t))}
      ${this._panel("programs", "☰", t.programs, s.programs.map((id) => s.details[id]?.name?.trim() || PROGRAM_SHORT[id]).join(" · "), () => this._renderPrograms(s, t))}
      ${this._panel("mode", edit ? "✎" : "▤", edit ? t.editMode : t.previewMode, edit ? t.editModeSub : t.previewModeSub, () => this._renderModeOptions(s, t))}
      ${this._panel("appearance", "◐", t.appearance, (t.themeNames[s.theme] ?? s.theme) + (s.language ? ` · ${s.language}` : ""), () => this._renderAppearance(s, t))}
      ${this._panel("source", "⇄", t.source, t.sourceNames[s.source] ?? s.source, () => this._renderSource(s, t))}
      ${edit ? this._panel("writing", "✓", t.writing, t.writingSub(s.verify_timeout), () => this._renderWriting(s, t)) : nothing}
    `;
  }

  static override styles = css`
    :host {
      display: flex;
      flex-direction: column;
      gap: 8px;
      --etpe-accent: var(--primary-color, #03a9f4);
      --etpe-text: var(--primary-text-color, #212121);
      --etpe-muted: var(--secondary-text-color, #727272);
      --etpe-divider: var(--divider-color, rgba(0, 0, 0, 0.12));
      --etpe-field: var(--input-fill-color, var(--secondary-background-color, rgba(127, 127, 127, 0.1)));
      --etpe-warn: var(--warning-color, #e0a43a);
      color: var(--etpe-text);
    }
    button { font: inherit; color: inherit; }

    .panel { border: 1px solid var(--etpe-divider); border-radius: 12px; overflow: hidden; }
    .panel-head { all: unset; box-sizing: border-box; width: 100%; display: flex; gap: 12px; align-items: center; padding: 12px 16px; cursor: pointer; }
    .panel-head:focus-visible { outline: 2px solid var(--etpe-accent); outline-offset: -2px; }
    .icon { flex: none; width: 28px; height: 28px; border-radius: 8px; display: grid; place-items: center; background: color-mix(in srgb, var(--etpe-accent) 18%, transparent); color: var(--etpe-accent); font-size: 15px; }
    .panel-title { flex: 1; min-width: 0; display: flex; flex-direction: column; font-weight: 500; font-size: 15px; }
    .panel-title small { color: var(--etpe-muted); font-weight: 400; font-size: 12px; margin-top: 2px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .chevron { color: var(--etpe-muted); transition: transform 0.15s; }
    .chevron.open { transform: rotate(180deg); }
    .panel-body { padding: 4px 16px 16px; display: flex; flex-direction: column; gap: 14px; }

    .field { display: flex; flex-direction: column; gap: 4px; min-width: 0; }
    .field.disabled { opacity: 0.55; }
    .field-label { font-size: 12px; color: var(--etpe-muted); }
    .helper { font-size: 11.5px; color: var(--etpe-muted); line-height: 1.35; margin: 0; }
    .why { color: var(--etpe-warn); }
    input, select {
      font: inherit; font-size: 14px; color: var(--etpe-text); background: var(--etpe-field);
      border: none; border-bottom: 1px solid var(--etpe-muted); border-radius: 6px 6px 0 0; padding: 9px 10px; min-width: 0;
    }
    input:focus, select:focus { outline: none; border-bottom: 2px solid var(--etpe-accent); padding-bottom: 8px; }
    input.mono { font-family: ui-monospace, monospace; font-size: 13px; }
    input::placeholder { color: var(--etpe-muted); opacity: 0.8; }
    select option { background: var(--card-background-color, #fff); color: var(--etpe-text); }
    .with-unit { display: flex; align-items: center; gap: 8px; }
    .with-unit input { width: 110px; }
    .unit { color: var(--etpe-muted); font-size: 13px; }
    .two-col { display: grid; grid-template-columns: repeat(auto-fit, minmax(150px, 1fr)); gap: 12px; }

    .segmented { display: flex; flex-wrap: wrap; border: 1px solid var(--etpe-divider); border-radius: 18px; overflow: hidden; width: fit-content; max-width: 100%; }
    .segmented button { all: unset; cursor: pointer; padding: 6px 12px; font-size: 13px; border-right: 1px solid var(--etpe-divider); white-space: nowrap; }
    .segmented button:last-child { border-right: none; }
    .segmented button:focus-visible { outline: 2px solid var(--etpe-accent); outline-offset: -2px; }
    .segmented button[aria-checked="true"] { background: color-mix(in srgb, var(--etpe-accent) 25%, transparent); }
    .segmented button[aria-checked="true"]::before { content: "✓ "; }
    .segmented button:disabled { cursor: not-allowed; }

    .switch-row { display: flex; align-items: center; justify-content: space-between; gap: 12px; cursor: pointer; }
    .switch-row > span { display: flex; flex-direction: column; gap: 2px; }
    .switch-label { font-size: 14px; }
    input[type="checkbox"][role="switch"] {
      appearance: none; width: 36px; height: 20px; border-radius: 10px; padding: 0; border: none; flex: none; position: relative;
      background: var(--etpe-muted); transition: background 0.15s; cursor: pointer;
    }
    input[type="checkbox"][role="switch"]::after { content: ""; position: absolute; top: 3px; left: 3px; width: 14px; height: 14px; border-radius: 50%; background: #fff; transition: left 0.15s; }
    input[type="checkbox"][role="switch"]:checked { background: var(--etpe-accent); }
    input[type="checkbox"][role="switch"]:checked::after { left: 19px; }
    input[type="checkbox"][role="switch"]:focus-visible { outline: 2px solid var(--etpe-accent); outline-offset: 2px; }

    .tiles { display: grid; gap: 8px; }
    .tiles.two { grid-template-columns: repeat(auto-fit, minmax(150px, 1fr)); }
    .tiles.three { grid-template-columns: repeat(auto-fit, minmax(120px, 1fr)); }
    .tile { all: unset; box-sizing: border-box; cursor: pointer; border: 1px solid var(--etpe-divider); border-radius: 10px; padding: 10px; display: flex; flex-direction: column; gap: 3px; font-size: 13.5px; }
    .tile small { color: var(--etpe-muted); font-size: 11.5px; line-height: 1.3; overflow-wrap: anywhere; }
    .tile-icon { font-size: 18px; color: var(--etpe-accent); }
    .tile:focus-visible { outline: 2px solid var(--etpe-accent); outline-offset: 1px; }
    .tile[aria-checked="true"] { border-color: var(--etpe-accent); background: color-mix(in srgb, var(--etpe-accent) 12%, transparent); box-shadow: inset 0 0 0 1px var(--etpe-accent); }

    .theme-tiles { display: grid; grid-template-columns: repeat(auto-fit, minmax(88px, 1fr)); gap: 8px; }
    .theme { all: unset; cursor: pointer; display: flex; flex-direction: column; align-items: center; gap: 4px; font-size: 11.5px; text-align: center; padding: 4px; border-radius: 8px; border: 2px solid transparent; }
    .theme svg { width: 100%; }
    .theme:focus-visible { outline: 2px solid var(--etpe-accent); }
    .theme[aria-checked="true"] { border-color: var(--etpe-accent); }
    .color-row { display: flex; gap: 8px; align-items: center; }
    .color-row input[type="color"] { width: 40px; height: 36px; padding: 2px; border-radius: 6px; border: 1px solid var(--etpe-divider); flex: none; }
    .color-row input.mono { flex: 1; }
    .text-btn, .chip, .icon-btn, .order button { all: unset; cursor: pointer; }
    .text-btn { color: var(--etpe-accent); font-size: 13px; padding: 4px 6px; }
    .text-btn:disabled { opacity: 0.4; cursor: default; }

    .programs { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 6px; }
    .programs li { border: 1px solid var(--etpe-divider); border-radius: 10px; }
    .programs li.open { border-color: color-mix(in srgb, var(--etpe-accent) 60%, transparent); }
    .program-row { display: flex; align-items: center; gap: 10px; padding: 6px 8px; }
    .order { display: flex; flex-direction: column; }
    .order button { font-size: 9px; line-height: 1; padding: 2px 4px; color: var(--etpe-muted); }
    .order button:disabled { opacity: 0.25; cursor: default; }
    .badge { font-size: 11px; font-weight: 600; padding: 3px 7px; border-radius: 6px; background: color-mix(in srgb, var(--etpe-accent) 20%, transparent); color: var(--etpe-accent); min-width: 28px; text-align: center; }
    .program-name { flex: 1; min-width: 0; display: flex; flex-direction: column; font-size: 14px; }
    .program-name small { font-size: 11.5px; color: var(--etpe-muted); }
    .program-name small.why { color: var(--etpe-warn); }
    .icon-btn { width: 30px; height: 30px; border-radius: 50%; display: grid; place-items: center; color: var(--etpe-muted); flex: none; }
    .icon-btn:hover { background: var(--etpe-field); }
    .icon-btn:focus-visible, .order button:focus-visible, .chip:focus-visible, .text-btn:focus-visible { outline: 2px solid var(--etpe-accent); }
    .icon-btn:disabled { opacity: 0.3; cursor: not-allowed; }
    .icon-btn[aria-expanded="true"] { color: var(--etpe-accent); }
    .program-details { padding: 4px 12px 12px 48px; display: flex; flex-direction: column; gap: 12px; }
    .add-row { display: flex; flex-wrap: wrap; gap: 6px; align-items: center; }
    .chip { font-size: 12.5px; padding: 4px 10px; border-radius: 14px; border: 1px dashed var(--etpe-muted); }
    .chip:hover { border-color: var(--etpe-accent); color: var(--etpe-accent); }

    details.advanced { border-top: 1px solid var(--etpe-divider); padding-top: 8px; }
    details.advanced summary { cursor: pointer; font-size: 13px; color: var(--etpe-muted); }
    .advanced-body { display: flex; flex-direction: column; gap: 12px; margin-top: 10px; }
    .note { margin: 0; font-size: 12px; padding: 8px 10px; border-radius: 8px; background: color-mix(in srgb, var(--etpe-warn) 14%, transparent); }

    @media (max-width: 450px) {
      .program-details { padding-left: 12px; }
    }
  `;
}

if (!customElements.get(EDITOR_TAG)) customElements.define(EDITOR_TAG, EbusdTimeProgramCardEditor);

declare global {
  interface HTMLElementTagNameMap {
    [EDITOR_TAG]: EbusdTimeProgramCardEditor;
  }
}
