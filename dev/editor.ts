/**
 * Dev page of the visual editor: the editor as in HA's "Edit card" dialog, the real card with the fake
 * controller, and the YAML. Like HA, every `config-changed` is fed back into editor.setConfig and card.setConfig.
 * URL: /editor.html   ?ha=light  light HA theme   &lang=de  editor language (hass.language)
 */
import "../src/ebusd-time-program-card.js";
import { resolveConfig, type CardConfig } from "../src/config.js";
import type { Hass } from "../src/hass.js";
import { FakeEbusd } from "../test/fake-ebusd.js";
import { SAMPLE_COOL, SAMPLE_SILENT, SAMPLE_WEEKS, sampleStates } from "../test/fixtures/hass-states.js";
import { applyHaTheme, docLinks, pageLink } from "./settings-bar.js";

const params = new URLSearchParams(location.search);
applyHaTheme(params.get("ha"));
const language = params.get("lang") ?? "en";

function yaml(cfg: CardConfig): string {
  const scalar = (v: unknown) =>
    typeof v === "string" && /^[\w./:-]+$/.test(v) && !/^(true|false|yes|no|null|\d.*)$/i.test(v) ? v : JSON.stringify(v);
  const lines: string[] = [];
  for (const [key, value] of Object.entries(cfg)) {
    if (!Array.isArray(value)) lines.push(`${key}: ${scalar(value)}`);
    else if (value.every((v) => typeof v === "string")) lines.push(`${key}: [${value.join(", ")}]`);
    else {
      lines.push(`${key}:`);
      for (const item of value) {
        if (typeof item !== "object") lines.push(`  - ${item}`);
        else Object.entries(item).forEach(([k, v], i) => lines.push(`${i === 0 ? "  - " : "    "}${k}: ${scalar(v)}`));
      }
    }
  }
  return lines.join("\n");
}

document.body.innerHTML = `
  <style>
    body { padding: 16px 24px; }
    main { display: flex; gap: 24px; align-items: flex-start; flex-wrap: wrap; }
    .editor { width: 460px; flex: none; background: var(--card-background-color); border-radius: 12px; padding: 16px; }
    .out { display: flex; flex-direction: column; gap: 12px; }
    .head { font-size: 12px; color: var(--secondary-text-color); display: flex; gap: 12px; align-items: center; }
    pre { margin: 0; background: var(--card-background-color); color: var(--primary-text-color); border: 1px solid var(--divider-color); border-radius: 10px; padding: 12px; font-size: 12.5px; width: 400px; white-space: pre-wrap; }
    .err { color: #ff8b86; }
    nav { margin-bottom: 16px; display: flex; gap: 8px; }
  </style>
  <nav></nav>
  <main>
    <div class="editor"></div>
    <div class="out">
      <div class="head">Card preview <label><input type="checkbox" id="wide"> 820 px</label></div>
      <div id="frame" style="width:400px"></div>
      <div class="head">YAML</div>
      <pre id="yaml"></pre>
    </div>
  </main>`;

const ebusd = new FakeEbusd(resolveConfig({ type: "custom:ebusd-time-program-card" }), sampleStates({ ...SAMPLE_WEEKS, cool1: SAMPLE_COOL, cool2: SAMPLE_COOL, cool3: SAMPLE_COOL, silent: SAMPLE_SILENT }), { delay: 150 });
const hass = (): Hass => ({ ...ebusd.hass(), language });
const card = document.createElement("ebusd-time-program-card");
const editor = (customElements.get("ebusd-time-program-card")! as unknown as { getConfigElement(): HTMLElement & { setConfig(c: CardConfig): void; hass?: Hass } }).getConfigElement();
ebusd.onUpdate = () => ((card as unknown as { hass: Hass }).hass = hass());
(card as unknown as { hass: Hass }).hass = hass();
editor.hass = hass();

let config: CardConfig = { type: "custom:ebusd-time-program-card" };
const apply = (c: CardConfig) => {
  config = c;
  document.getElementById("yaml")!.textContent = yaml(c);
  try {
    card.setConfig(c);
    editor.setConfig(c);
  } catch (e) {
    document.getElementById("yaml")!.innerHTML += `\n<span class="err">${(e as Error).message}</span>`;
  }
};
editor.addEventListener("config-changed", (e) => apply((e as CustomEvent<{ config: CardConfig }>).detail.config));
apply(config);
document.querySelector("nav")!.append(pageLink("← Card page", "./"), ...docLinks());
document.querySelector(".editor")!.append(editor);
document.getElementById("frame")!.append(card);
document.getElementById("wide")!.addEventListener("change", (e) => {
  document.getElementById("frame")!.style.width = (e.target as HTMLInputElement).checked ? "820px" : "400px";
});
