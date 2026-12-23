import { DEFAULTS, SOURCES, type CardConfig } from "../src/config.js";
import { PROGRAM_IDS } from "../src/editor/editor-config.js";
import { LANGUAGES } from "../src/i18n/index.js";
import { programAvailable } from "../src/model/programs.js";
import type { ProgramId } from "../src/model/types.js";

/** Dev page only: switch language, card theme, the faked HA theme, source and programs without editing the URL. */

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

/** A light HA theme with its own primary/accent colours, to see what `theme: default` takes over. */
const HA_LIGHT: Record<string, string> = {
  "--primary-color": "#03a9f4",
  "--accent-color": "#ff9800",
  "--card-background-color": "#ffffff",
  "--secondary-background-color": "#eef0f2",
  "--primary-text-color": "#212121",
  "--secondary-text-color": "#727272",
  "--divider-color": "rgba(0, 0, 0, 0.12)",
};

export function applyHaTheme(mode: string | null): void {
  const root = document.documentElement.style;
  const light = mode === "light";
  for (const [k, v] of Object.entries(HA_LIGHT)) {
    if (light) root.setProperty(k, v);
    else root.removeProperty(k); // back to the dark variables of index.html
  }
  document.body.style.background = light ? "#fafafa" : "";
  document.body.classList.toggle("ha-light", light);
}

interface Choice {
  label: string;
  param: string;
  options: [value: string, text: string][];
  /** Value when the URL parameter is absent. */
  fallback: string;
  apply: (value: string) => void;
}

/** The dev page's toolbar: a heading with the link to the visual editor, then titled rows of controls. */
export interface Toolbar {
  /** Adds a row below the existing ones. */
  row(title: string): HTMLElement;
}

export function mountSettingsBar(config: CardConfig, reconfigure: () => void): Toolbar {
  const choices: Choice[] = [
    {
      label: "Language",
      param: "lang",
      fallback: "",
      options: [["", "HA language (en)"], ...Object.keys(LANGUAGES).map((k): [string, string] => [k, `${LANGUAGE_NAMES[k] ?? k} (${k})`])],
      apply: (v) => {
        if (v) config.language = v;
        else delete config.language;
        reconfigure();
      },
    },
    {
      label: "Card theme",
      param: "theme",
      fallback: "vaillant",
      options: [
        ["vaillant", "vaillant"],
        ["saunier-duval", "saunier-duval"],
        ["saunier-duval-dark", "saunier-duval-dark"],
        ["default", "default (HA theme)"],
      ],
      apply: (v) => {
        config.theme = v as NonNullable<CardConfig["theme"]>;
        reconfigure();
      },
    },
    {
      label: "HA theme",
      param: "ha",
      fallback: "dark",
      options: [
        ["dark", "dark"],
        ["light", "light (blue / orange)"],
      ],
      apply: (v) => applyHaTheme(v),
    },
  ];

  const bar = document.createElement("header");
  bar.className = "toolbar";
  const head = document.createElement("div");
  head.className = "toolbar-head";
  const title = document.createElement("strong");
  title.textContent = "eBUSd Time Program Card – dev";
  const links = document.createElement("span");
  links.className = "page-links";
  links.append(...docLinks(), pageLink("Visual editor →", "editor.html"));
  head.append(title, links);
  bar.append(head);
  const row = (text: string): HTMLElement => {
    const t = document.createElement("span");
    t.className = "row-title";
    t.textContent = text;
    const r = document.createElement("div");
    r.className = "row";
    bar.append(t, r);
    return r;
  };

  const display = row("Display");
  const params = new URLSearchParams(location.search);
  for (const c of choices) {
    const label = document.createElement("label");
    label.textContent = `${c.label}: `;
    const select = document.createElement("select");
    for (const [value, text] of c.options) select.add(new Option(text, value));
    select.value = params.get(c.param) ?? c.fallback;
    select.addEventListener("change", () => {
      c.apply(select.value);
      const url = new URL(location.href);
      if (select.value === c.fallback) url.searchParams.delete(c.param);
      else url.searchParams.set(c.param, select.value);
      history.replaceState(null, "", url);
    });
    label.append(select);
    display.append(label);
  }
  row("Data").append(...sourceAndPrograms(config, reconfigure));
  document.body.prepend(bar);
  return { row };
}

/** Link (styled as a button) to the other dev page, keeping the language and HA theme. */
export function pageLink(text: string, path: string): HTMLAnchorElement {
  const a = document.createElement("a");
  a.className = "page-link";
  a.textContent = text;
  const update = () => {
    const current = new URLSearchParams(location.search);
    const keep = new URLSearchParams();
    for (const key of ["lang", "ha"]) {
      const value = current.get(key);
      if (value) keep.set(key, value);
    }
    a.href = keep.size ? `${path}?${keep}` : path;
  };
  update();
  // the selectors change the URL with replaceState: read it again when the link is used
  a.addEventListener("pointerdown", update);
  a.addEventListener("focus", update);
  return a;
}

/** Links (styled as buttons) to the README preview and the documentation, served by the dev server (scripts/dev-artifacts.mjs). */
export function docLinks(): HTMLAnchorElement[] {
  return [
    ["README", "/readme/"],
    ["Docs", "/docs/"],
  ].map(([text, href]) => {
    const a = document.createElement("a");
    a.className = "page-link";
    a.textContent = text!;
    a.href = href!;
    a.target = "_blank";
    return a;
  });
}

/** Sets a URL parameter, or removes it when it has the default value. */
function setParam(param: string, value: string, fallback: string): void {
  const url = new URL(location.href);
  if (value === fallback) url.searchParams.delete(param);
  else url.searchParams.set(param, value);
  history.replaceState(null, "", url);
}

/**
 * Source select and one checkbox per program (in PROGRAM_IDS order, the tab order).
 * Programs the source doesn't offer (cool1–3/silent without arotherm) are unchecked and disabled,
 * as the card would reject the config. At least one program stays checked.
 */
function sourceAndPrograms(config: CardConfig, reconfigure: () => void): HTMLElement[] {
  const label = document.createElement("label");
  label.textContent = "Source: ";
  const select = document.createElement("select");
  for (const s of SOURCES) select.add(new Option(s, s));
  select.value = config.source ?? "mqtt";
  label.append(select);

  const group = document.createElement("span");
  group.className = "programs";
  group.append("Programs: ");
  const initial = (config.programs ?? DEFAULTS.programs).map((p) => (typeof p === "string" ? p : p.id));
  const boxes = PROGRAM_IDS.map((id) => {
    const box = document.createElement("input");
    box.type = "checkbox";
    box.value = id;
    box.checked = initial.includes(id);
    const l = document.createElement("label");
    l.append(box, ` ${id}`);
    group.append(l);
    return box;
  });

  const checked = () => boxes.filter((b) => b.checked).map((b) => b.value as ProgramId);
  const sync = () => {
    const source = select.value;
    for (const b of boxes) {
      const ok = programAvailable(source, b.value as ProgramId);
      b.disabled = !ok;
      if (!ok) b.checked = false;
    }
    if (!checked().length) boxes.find((b) => !b.disabled)!.checked = true;
    const programs = checked();
    const isDefault = programs.join(",") === DEFAULTS.programs.join(",");
    config.source = source as NonNullable<CardConfig["source"]>;
    if (isDefault) delete config.programs;
    else config.programs = programs;
    setParam("source", source, "mqtt");
    setParam("programs", programs.join(","), DEFAULTS.programs.join(","));
  };
  // checkboxes of unavailable programs disabled from the start (without touching the URL's order)
  for (const b of boxes) b.disabled = !programAvailable(select.value, b.value as ProgramId);

  select.addEventListener("change", () => {
    sync();
    reconfigure();
  });
  for (const b of boxes) {
    b.addEventListener("change", () => {
      sync();
      reconfigure();
    });
  }
  return [label, group];
}
