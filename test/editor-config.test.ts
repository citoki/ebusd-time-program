import { describe, expect, it } from "vitest";
import type { CardConfig } from "../src/config.js";
import { applies, fromConfig, shownPrograms, toConfig, withHidden } from "../src/editor/editor-config.js";

const TYPE = "custom:ebusd-time-program-card";
const cfg = (c: Record<string, unknown>): CardConfig => ({ type: TYPE, ...c }) as CardConfig;
const roundtrip = (c: CardConfig) => toConfig(fromConfig(c), c);

describe("visual editor config", () => {
  it("writes nothing but the type for the defaults", () => {
    expect(roundtrip(cfg({}))).toEqual({ type: TYPE });
  });

  it("drops explicitly written defaults (e.g. from getStubConfig)", () => {
    const stub = cfg({ mqtt_prefix: "ebusd", circuit: "ctlv2", programs: ["z1", "hwc", "cc"], default_days: "weekdays", mode: "edit", theme: "vaillant", layout: "auto" });
    expect(roundtrip(stub)).toEqual({ type: TYPE });
  });

  it("keeps a full config unchanged", () => {
    const c = cfg({
      title: "Heizung",
      mode: "preview",
      programs: [{ id: "z2", name: "OG" }, "z1", { id: "hwc", temp_entity: "number.hwc" }],
      stacked: true,
      preview_days: "today",
      preview_label: false,
      temp_labels: "always",
      theme: "saunier-duval",
      accent: "#e07a1f",
      language: "de",
      mqtt_prefix: "vaillant",
      circuit: "bai",
      count_message: "Timeslots",
    });
    expect(roundtrip(c)).toEqual(c);
  });

  it("keeps keys it doesn't know (HA layout options)", () => {
    const c = cfg({ theme: "default", grid_options: { columns: 6 }, visibility: [{ condition: "screen" }] });
    expect(roundtrip(c)).toEqual(c);
  });

  it("does not write options that don't apply to the mode", () => {
    const s = fromConfig(cfg({ stacked: true, preview_days: "today" }));
    expect(applies(s, "stacked")).toBe(false);
    expect(toConfig(s)).toEqual({ type: TYPE });
    expect(toConfig({ ...s, mode: "preview" })).toEqual({ type: TYPE, mode: "preview", stacked: true, preview_days: "today" });
  });

  it("temp_labels does not apply in edit mode without the week chart", () => {
    const s = fromConfig(cfg({ show_preview: false, temp_labels: "never" }));
    expect(toConfig(s)).toEqual({ type: TYPE, show_preview: false });
    expect(toConfig({ ...s, show_preview: true })).toEqual({ type: TYPE, temp_labels: "never" });
  });

  it("keeps hidden values across HA's setConfig round trip", () => {
    const before = fromConfig(cfg({ mode: "preview", stacked: true }));
    // switch to edit mode: stacked is hidden and not written; HA calls setConfig with what was sent
    const sent = toConfig({ ...before, mode: "edit" });
    expect(sent).toEqual({ type: TYPE });
    const after = fromConfig(sent, { ...before, mode: "edit" });
    expect(toConfig({ ...after, mode: "preview" })).toEqual({ type: TYPE, mode: "preview", stacked: true });
  });

  it("writes MQTT or service options depending on the source", () => {
    const s = fromConfig(cfg({ mqtt_prefix: "vaillant", programs: [{ id: "z1", message_prefix: "Z1T" }] }));
    const service = toConfig({ ...s, source: "vaillant_ebus", refresh_interval: 60, entry_id: "abc" });
    expect(service).toEqual({ type: TYPE, programs: ["z1"], source: "vaillant_ebus", entry_id: "abc", refresh_interval: 60 });
    expect(toConfig(fromConfig(service, { ...s, source: "vaillant_ebus" }))).toEqual(service);
  });

  it("moves the top-level setback_entity to zone 1", () => {
    expect(roundtrip(cfg({ setback_entity: "number.z1" }))).toEqual({
      type: TYPE,
      programs: [{ id: "z1", setback_entity: "number.z1" }, "hwc", "cc"],
    });
  });

  it("writes per-program settings only where they apply", () => {
    const s = fromConfig(cfg({}));
    s.details = { cc: { setback_entity: "x", temp_entity: "y", name: " Pumpe " }, hwc: { setback_entity: "x" } };
    expect(toConfig(s).programs).toEqual(["z1", "hwc", { id: "cc", name: "Pumpe" }]);
  });

  it("keeps the settings of a removed program for when it is added again", () => {
    const s = fromConfig(cfg({ programs: [{ id: "z1", name: "EG" }, "hwc"] }));
    const removed = fromConfig(toConfig({ ...s, programs: ["hwc"] }), { ...s, programs: ["hwc"] });
    expect(toConfig({ ...removed, programs: ["hwc", "z1"] }).programs).toEqual(["hwc", { id: "z1", name: "EG" }]);
  });

  it("maps the old theme name and rejects invalid configs like the card", () => {
    expect(roundtrip(cfg({ theme: "brand" }))).toEqual({ type: TYPE });
    expect(() => fromConfig(cfg({ theme: "nope" }))).toThrow(/Unknown theme/);
  });

  it("drops a cleared number instead of writing NaN", () => {
    const s = fromConfig(cfg({ verify_timeout: 60 }));
    expect(toConfig({ ...s, verify_timeout: NaN })).toEqual({ type: TYPE });
  });

  describe("cooling and silent mode (arotherm_genia_ebusd only)", () => {
    const AG = "arotherm_genia_ebusd";
    /** Like HA: the editor sends a config, HA calls setConfig with it. */
    const switchTo = (s: ReturnType<typeof fromConfig>, source: string) => {
      const next = { ...s, source } as typeof s;
      return fromConfig(toConfig(next), next);
    };

    it("hides them for other sources and restores them when switching back", () => {
      const s = fromConfig(cfg({ source: AG, programs: ["z1", "cool1", "hwc", "silent"] }));
      const mqtt = switchTo(s, "mqtt");
      expect(toConfig(mqtt).programs).toEqual(["z1", "hwc"]);
      expect(shownPrograms(mqtt)).toEqual(["z1", "hwc"]);
      const back = switchTo(mqtt, AG);
      expect(toConfig(back)).toEqual({ type: TYPE, source: AG, programs: ["z1", "cool1", "hwc", "silent"] });
    });

    it("falls back to the defaults when nothing else is left, and restores the list", () => {
      const s = fromConfig(cfg({ source: AG, programs: ["cool1", "silent"] }));
      const mqtt = switchTo(s, "mqtt");
      expect(toConfig(mqtt)).toEqual({ type: TYPE });
      expect(shownPrograms(mqtt)).toEqual(["z1", "hwc", "cc"]);
      expect(toConfig(switchTo(mqtt, AG)).programs).toEqual(["cool1", "silent"]);
    });

    it("keeps hidden programs when the shown list is edited", () => {
      const s = switchTo(fromConfig(cfg({ source: AG, programs: ["z1", "cool1"] })), "vaillant_ebus");
      expect(withHidden(s, ["z1", "hwc"])).toEqual(["z1", "hwc", "cool1"]);
    });

    it("rejects them in a YAML config with another source", () => {
      expect(() => fromConfig(cfg({ programs: ["cool1"] }))).toThrow(/arotherm_genia_ebusd/);
    });
  });
});

