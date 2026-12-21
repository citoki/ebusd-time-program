import "../src/ebusd-time-program-card.js";
import { resolveConfig, type CardConfig } from "../src/config.js";
import type { Hass } from "../src/hass.js";
import { FakeEbusd, type CoolingSim } from "../test/fake-ebusd.js";
import { SAMPLE_COOL, SAMPLE_SILENT, SAMPLE_WEEKS, sampleStates } from "../test/fixtures/hass-states.js";
import { DAYS, type ProgramId, type Week } from "../src/model/types.js";
import { mountScenarioBar } from "./scenarios.js";
import { applyHaTheme, mountSettingsBar } from "./settings-bar.js";

// URL params:
//   tab=1  days=saturday,sunday  prefix=vaillant
//   delay=300            ms per simulated bus operation
//   ignore=Z1Timer_Tuesday,...   writes the fake controller ACKs but never applies (-> failure)
//   timeout=5            verify timeout in s (default 30)
//   nomqtt=1             hass without callService
//   source=vaillant_ebus|arotherm_genia_ebusd  read/write through the (fake) integration's actions instead of MQTT
//   refresh=60           service sources: seconds between reads (default 300)
//   state=startup|weekend|slot|offline|noslotmsg|nohwc   start in a sensor-state scenario (toolbar on the page)
//   programs=z1,z2,hwc   programs to show (the fake system has no Z2/Z3 sensors;
//                        cool1,cool2,cool3,silent need source=arotherm_genia_ebusd)
//   cooling=off          aroTHERM & GeniaAir: cooling switch of all circuits off (the controller ignores cooling slots)
//   coolreport=none|unknown  what read_time_program reports in `enabled`: nothing (before 1.5.1) or null;
//                        default: the switch state, and writes while it is off are refused (1.5.1+)
//   lang=de|fr|en-GB|…   card language (default: hass.language = en)
//   mode=preview  stacked=1   read-only preview card (stacked: all programs, no tabs);
//                        without mode=preview three preview cards (week, today + tomorrow, today) are shown next to the edit cards
//   labels=always|never  temperatures inside the bars (preview mode, default auto)
//   range=today|today_tomorrow  preview rows (default week)   nolabel=1  hide the detail line
//   layout=wide|narrow   force a layout (default auto)
//   sample=touching      sample week with touching slots (runs of 2–4, as on a real VRC 720 Monday)
//   theme=default        HA theme instead of the vaillant look; theme=saunier-duval light red look; theme=saunier-duval-dark dark red look; ha=light fakes a light HA theme
//   (lang, theme and ha can also be switched with the selectors at the top of the page)
const params = new URLSearchParams(location.search);

const config: CardConfig = { type: "custom:ebusd-time-program-card" };
const prefix = params.get("prefix");
if (prefix) config.mqtt_prefix = prefix;
const theme = params.get("theme");
if (theme) config.theme = theme as NonNullable<CardConfig["theme"]>;
const programs = params.get("programs");
if (programs) config.programs = programs.split(",") as NonNullable<CardConfig["programs"]>;
const lang = params.get("lang");
if (lang) config.language = lang;
const mode = params.get("mode");
if (mode) config.mode = mode as NonNullable<CardConfig["mode"]>;
if (params.get("stacked")) config.stacked = true;
const labels = params.get("labels");
if (labels) config.temp_labels = labels as NonNullable<CardConfig["temp_labels"]>;
const range = params.get("range");
if (range) config.preview_days = range as NonNullable<CardConfig["preview_days"]>;
if (params.get("nolabel")) config.preview_label = false;
const layout = params.get("layout");
if (layout) config.layout = layout as NonNullable<CardConfig["layout"]>;
applyHaTheme(params.get("ha"));
const source = params.get("source");
if (source) config.source = source as NonNullable<CardConfig["source"]>;
const refresh = params.get("refresh");
if (refresh) config.refresh_interval = Number(refresh);
const timeout = params.get("timeout");
if (timeout) config.verify_timeout = Number(timeout);

/** Touching slots: changing only the temperature, runs of 2, 3 and 4, same and different temperatures. */
const z1 = (...slots: [string, string, number][]) => slots.map(([start, end, temp]) => ({ start, end, temp }));
const TOUCHING: Partial<Record<ProgramId, Week>> = {
  z1: {
    monday: z1(["00:00", "02:00", 22], ["02:40", "04:20", 20], ["04:20", "04:30", 20], ["04:40", "05:50", 20], ["05:50", "06:10", 20], ["06:30", "21:30", 24.5], ["21:30", "24:00", 22]),
    tuesday: z1(["06:00", "08:00", 21], ["08:00", "12:00", 19], ["16:00", "22:00", 21]),
    wednesday: z1(["05:00", "09:00", 21], ["09:00", "13:00", 19], ["13:00", "17:00", 21], ["17:00", "23:00", 22]),
    thursday: z1(["06:00", "12:00", 21], ["12:00", "18:00", 21]),
    friday: z1(["06:00", "08:00", 21], ["16:00", "22:00", 21]),
    saturday: z1(["07:30", "12:00", 21.5], ["12:00", "15:00", 20], ["15:00", "22:30", 21.5]),
    sunday: z1(["07:30", "12:00", 21.5], ["15:00", "22:30", 21.5]),
  },
  hwc: SAMPLE_WEEKS.hwc!,
  cc: Object.fromEntries(
    DAYS.map((d) => [d, [{ start: "06:00", end: "06:30" }, { start: "06:30", end: "07:00" }, { start: "18:00", end: "18:10" }]]),
  ) as Week,
};

// cooling and silent mode (programs=…,cool1,silent with source=arotherm_genia_ebusd)
const weeks = {
  ...(params.get("sample") === "touching" ? TOUCHING : SAMPLE_WEEKS),
  cool1: SAMPLE_COOL,
  cool2: SAMPLE_COOL,
  cool3: SAMPLE_COOL,
  silent: SAMPLE_SILENT,
};
const REPORTS: [CoolingSim["report"], string][] = [
  ["state", "its state (1.5.1+)"],
  ["unknown", "unknown (null)"],
  ["none", "nothing (before 1.5.1)"],
];
const cooling = (): CoolingSim => ({
  on: params.get("cooling") !== "off",
  report: REPORTS.find(([r]) => r === params.get("coolreport"))?.[0] ?? "state",
});
const ebusd = new FakeEbusd(resolveConfig(config), sampleStates(weeks), {
  delay: Number(params.get("delay") ?? 300),
  ignoreWrites: new Set((params.get("ignore") ?? "").split(",").filter(Boolean)),
  cooling: cooling(),
});
const hassFor = (h: Hass): Hass => (params.get("nomqtt") ? { states: h.states, language: "en" } : h);

const cards: HTMLElementTagNameMap["ebusd-time-program-card"][] = [];
ebusd.onUpdate = (h) => {
  for (const card of cards) (card as unknown as { hass: Hass }).hass = hassFor(h);
};
// log the integration's actions the card calls
const hassOf = ebusd.hass.bind(ebusd);
ebusd.hass = () => {
  const hass = hassOf();
  return {
    ...hass,
    callService: (domain, name, data, ...rest) => {
      if (domain === "vaillant_ebus" || domain === "arotherm_genia_ebusd") console.info(`${domain}.${name}`, data);
      return hass.callService!(domain, name, data, ...rest);
    },
  };
};
// log what the card publishes, like the MQTT broker would see it
const publish = ebusd.publish.bind(ebusd);
ebusd.publish = (topic, payload) => {
  console.info(`mqtt.publish ${topic} ← ${payload}`);
  return publish(topic, payload);
};

// Edit mode: also show a preview card next to the edit cards (same fake controller, so writes show up there).
const withPreview = config.mode !== "preview";
const PREVIEW_FRAMES: Record<string, { title: string; config: Partial<CardConfig> }> = {
  preview: { title: "Preview (400 px)", config: { mode: "preview" } },
  "preview-today": { title: "Preview today + tomorrow (400 px)", config: { mode: "preview", preview_days: "today_tomorrow" } },
  "preview-today-only": { title: "Preview today (400 px)", config: { mode: "preview", preview_days: "today" } },
};
const configFor = (id: string): CardConfig => ({ ...config, ...PREVIEW_FRAMES[id]?.config });
if (withPreview) {
  // stacked in one column next to the edit cards
  const column = document.createElement("div");
  column.className = "preview-column";
  for (const [id, { title }] of Object.entries(PREVIEW_FRAMES)) {
    const frame = document.createElement("div");
    frame.className = "frame preview";
    frame.id = id;
    frame.innerHTML = `<h1>${title}</h1>`;
    column.append(frame);
  }
  document.body.append(column);
}

const frameIds = withPreview ? ["narrow", "wide", ...Object.keys(PREVIEW_FRAMES)] : ["narrow", "wide"];
for (const id of frameIds) {
  const card = document.createElement("ebusd-time-program-card");
  card.dataset.frame = id;
  card.setConfig(configFor(id));
  card.hass = hassFor(ebusd.hass());
  cards.push(card);
  document.getElementById(id)!.append(card);

  const tab = Number(params.get("tab") ?? 0);
  const days = params.get("days");
  void card.updateComplete.then(() => {
    const root = card.shadowRoot!;
    if (tab) root.querySelectorAll<HTMLButtonElement>(".tab")[tab]?.click();
    if (days) {
      // emulate chip clicks: clear, then select requested days
      const want = new Set(days.split(","));
      const chips = root.querySelectorAll<HTMLButtonElement>(".chip");
      const order = ["monday", "tuesday", "wednesday", "thursday", "friday", "saturday", "sunday"];
      chips.forEach((chip, i) => {
        const on = chip.getAttribute("aria-checked") === "true";
        if (on !== want.has(order[i]!)) chip.click();
      });
    }
  });
}

// language / theme selectors: re-apply the config to all cards (resets their selection)
const toolbar = mountSettingsBar(config, () => cards.forEach((card) => card.setConfig(configFor(card.dataset.frame!))));
mountScenarioBar(ebusd, resolveConfig(config), params.get("state"), toolbar.row("Simulation"));

// cooling switch (aroTHERM & GeniaAir): changes the fake controller only; the cards see it on their
// next read (refresh interval, "Check again", or after a failed cooling write), like in HA
{
  const row = toolbar.row("Cooling (aroTHERM)");
  const choice = (label: string, id: string, param: string, fallback: string, options: [string, string][]) => {
    const l = document.createElement("label");
    l.textContent = `${label}: `;
    const select = document.createElement("select");
    select.id = id;
    for (const [value, text] of options) select.add(new Option(text, value));
    select.value = params.get(param) ?? fallback;
    select.addEventListener("change", () => {
      const url = new URL(location.href);
      if (select.value === fallback) url.searchParams.delete(param);
      else url.searchParams.set(param, select.value);
      history.replaceState(null, "", url);
      params.set(param, select.value);
      ebusd.cooling = cooling();
    });
    l.append(select);
    row.append(l);
  };
  choice("Switch", "cooling-switch", "cooling", "on", [["on", "on"], ["off", "off"]]);
  choice("Integration reports", "cooling-report", "coolreport", "state", REPORTS);
}
