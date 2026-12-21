import { afterEach, describe, expect, it, vi } from "vitest";
import {
  errorRead,
  fromService,
  readFromResponse,
  readProgramService,
  RETRY_MS,
  ServiceStore,
  toService,
  writeDayService,
  type ReadResponse,
} from "../src/adapters/service.js";
import { resolveConfig } from "../src/config.js";
import type { Hass } from "../src/hass.js";
import { PROGRAMS } from "../src/model/programs.js";
import { DAYS } from "../src/model/types.js";
import { WriteJob, type JobDeps } from "../src/write-job.js";
import { FakeEbusd } from "./fake-ebusd.js";
import { SAMPLE_COOL, SAMPLE_SILENT, SAMPLE_WEEKS, sampleStates } from "./fixtures/hass-states.js";

const cfg = resolveConfig({ type: "x", source: "vaillant_ebus" });
const z1 = PROGRAMS.z1;
const cc = PROGRAMS.cc;

const week = (days: ReadResponse["days"], incomplete: ReadResponse["incomplete"] = []): ReadResponse => ({
  program: "Z1Timer",
  circuit: "ctlv2",
  temperature: true,
  days: { ...Object.fromEntries(DAYS.map((d) => [d, []])), ...days },
  incomplete,
});

describe("slot conversion", () => {
  it("takes the temperature only for programs that have one, sorted by start", () => {
    const raw = [
      { start: "17:00", end: "24:00", temperature: 20.5 },
      { start: "06:00", end: "08:00", temperature: 21 },
    ];
    expect(fromService(raw, z1)).toEqual([
      { start: "06:00", end: "08:00", temp: 21 },
      { start: "17:00", end: "24:00", temp: 20.5 },
    ]);
    expect(fromService(raw, cc)).toEqual([
      { start: "06:00", end: "08:00" },
      { start: "17:00", end: "24:00" },
    ]);
  });

  it("sends `temperature` only for programs with one", () => {
    expect(toService([{ start: "06:00", end: "08:00", temp: 21 }], z1)).toEqual([{ start: "06:00", end: "08:00", temperature: 21 }]);
    expect(toService([{ start: "06:00", end: "08:00", temp: 21 }], cc)).toEqual([{ start: "06:00", end: "08:00" }]);
  });
  it("HWC: never the slots' own temperature, only the current shared one (issue #7)", () => {
    const slots = [
      { start: "06:00", end: "08:00", temp: 50 },
      { start: "18:00", end: "19:00", temp: 60 },
    ];
    expect(toService(slots, PROGRAMS.hwc)).toEqual([
      { start: "06:00", end: "08:00" },
      { start: "18:00", end: "19:00" },
    ]);
    expect(toService(slots, PROGRAMS.hwc, 52.5)).toEqual([
      { start: "06:00", end: "08:00", temperature: 52.5 },
      { start: "18:00", end: "19:00", temperature: 52.5 },
    ]);
  });
});

describe("reading", () => {
  it("builds a complete read from the action's response", () => {
    const read = readFromResponse(week({ monday: [{ start: "06:00", end: "22:00", temperature: 21 }] }), z1);
    expect(read.status).toBe("ok");
    expect(read.days.monday).toEqual([{ start: "06:00", end: "22:00", temp: 21 }]);
    expect(read.days.sunday).toEqual([]);
  });

  it("shows incomplete days as unknown (never as empty, so they are not overwritten)", () => {
    const read = readFromResponse(week({ tuesday: [{ start: "03:00", end: "03:10" }] }, ["tuesday"]), z1);
    expect(read.status).toBe("loading");
    expect(read.days.tuesday).toBeNull();
    expect(read.unreadable).toEqual([{ day: "tuesday" }]);
  });

  it("tells a missing integration or program apart from a temporary failure", () => {
    const previous = readFromResponse(week({ monday: [{ start: "06:00", end: "22:00", temperature: 21 }] }), z1);
    const missing = errorRead({ code: "service_not_found", message: "Action vaillant_ebus.read_time_program not found." }, z1, "vaillant_ebus");
    expect(missing.status).toBe("missing");
    expect(missing.missing[0]).toContain("vaillant_ebus.read_time_program (Z1Timer)");
    expect(errorRead({ code: "home_assistant_error", message: "Z3Timer is not available on this controller" }, z1, "vaillant_ebus").status).toBe(
      "missing",
    );
    const offline = errorRead({ code: "home_assistant_error", message: "Could not read Z1Timer_Monday0" }, z1, "vaillant_ebus", previous);
    expect(offline.status).toBe("offline");
    expect(offline.days.monday).toEqual(previous.days.monday); // last known values stay visible
  });

  it("calls the read action with a response and the configured entry", async () => {
    const callService = vi.fn().mockResolvedValue({ context: {}, response: week({}) });
    const hass: Hass = { states: {}, callService };
    await readProgramService(hass, resolveConfig({ type: "x", source: "vaillant_ebus", entry_id: "abc" }), z1);
    expect(callService).toHaveBeenCalledWith("vaillant_ebus", "read_time_program", { program: "Z1Timer", entry_id: "abc" }, undefined, false, true);
  });

  it("rejects a response without data (integration too old)", async () => {
    const hass: Hass = { states: {}, callService: vi.fn().mockResolvedValue({ context: {} }) };
    await expect(readProgramService(hass, cfg, z1)).rejects.toThrow(/no data/);
  });
});

describe("shared store", () => {
  const store = new ServiceStore();
  afterEach(() => store.clear());

  it("reads once for several cards and again only when the read is older than the interval", async () => {
    const callService = vi.fn().mockResolvedValue({ context: {}, response: week({}) });
    const hass: Hass = { states: {}, callService };
    await Promise.all([store.load(hass, cfg, z1, 300_000, 0), store.load(hass, cfg, z1, 300_000, 0)]);
    await store.load(hass, cfg, z1, 300_000, 299_000);
    expect(callService).toHaveBeenCalledTimes(1);
    expect(store.get(cfg, z1).status).toBe("ok");
    await store.load(hass, cfg, z1, 300_000, 300_000);
    expect(callService).toHaveBeenCalledTimes(2);
  });

  it("retries a failed read sooner than the interval", async () => {
    const callService = vi.fn().mockRejectedValue({ code: "home_assistant_error", message: "ebusd not connected" });
    const hass: Hass = { states: {}, callService };
    vi.spyOn(console, "warn").mockImplementation(() => {});
    await store.load(hass, cfg, z1, 300_000, 0);
    expect(store.get(cfg, z1).status).toBe("offline");
    await store.load(hass, cfg, z1, 300_000, RETRY_MS - 1);
    expect(callService).toHaveBeenCalledTimes(1);
    await store.load(hass, cfg, z1, 300_000, RETRY_MS);
    expect(callService).toHaveBeenCalledTimes(2);
  });

  it("takes over a written day and tells the cards", async () => {
    const hass: Hass = { states: {}, callService: vi.fn().mockResolvedValue({ context: {}, response: week({}) }) };
    await store.load(hass, cfg, z1, 300_000, 0);
    const listener = vi.fn();
    const unsubscribe = store.subscribe(listener);
    store.setDay(cfg, z1, "monday", [{ start: "06:00", end: "08:00", temp: 21 }]);
    expect(store.get(cfg, z1).days.monday).toEqual([{ start: "06:00", end: "08:00", temp: 21 }]);
    expect(listener).toHaveBeenCalledTimes(1);
    unsubscribe();
  });
});

describe("writing through the action", () => {
  const deps = (writeDay: JobDeps["writeDay"]): JobDeps => ({
    publish: () => Promise.reject(new Error("must not publish")),
    writeDay,
    readDay: () => null,
    waitForUpdate: () => Promise.resolve(),
    now: () => 0,
  });
  const job = (writeDay: JobDeps["writeDay"]) =>
    new WriteJob(
      {
        kind: "apply",
        program: 0,
        items: [
          { day: "monday", slots: [{ start: "06:00", end: "08:00", temp: 21 }] },
          { day: "tuesday", slots: [{ start: "06:00", end: "08:00", temp: 21 }] },
        ],
        previous: {},
      },
      { cfg, spec: z1, countMessage: "Timeframes" },
      deps(writeDay),
    );

  it("writes day after day and confirms with the stored slots", async () => {
    const writeDay = vi.fn(async (_day, slots) => slots);
    const result = await job(writeDay).run();
    expect(result.status).toBe("done");
    expect(writeDay.mock.calls.map((c) => c[0])).toEqual(["monday", "tuesday"]);
  });

  it("stops at a day the integration reports as failed", async () => {
    const result = await job(async (day, slots) => {
      if (day === "tuesday") throw { code: "home_assistant_error", message: "The controller did not store the new time slots for Tuesday" };
      return slots;
    }).run();
    expect(result.status).toBe("failed");
    expect(result.items[1]).toMatchObject({ state: "failed", reason: { code: "service", message: expect.stringContaining("did not store") } });
  });

  it("fails a day whose stored slots differ from the request", async () => {
    const result = await job(async () => [{ start: "06:00", end: "08:00", temp: 20 }]).run();
    expect(result.items[0]).toMatchObject({ state: "failed", reason: { code: "slot", index: 0 } });
    expect(result.items[1]!.state).toBe("skipped");
  });

  it("sends a day to the fake integration and gets the stored day back", async () => {
    const ebusd = new FakeEbusd(cfg, sampleStates());
    const slots = [
      { start: "17:00", end: "24:00", temp: 20.5 },
      { start: "06:00", end: "08:00", temp: 21 },
    ];
    const stored = await writeDayService(ebusd.hass(), cfg, z1, "saturday", slots);
    expect(stored).toEqual([slots[1], slots[0]]);
    expect(ebusd.controllerDay(z1, "saturday")).toEqual(stored);
    expect(ebusd.serviceLog.at(-1)).toEqual({
      domain: "vaillant_ebus",
      service: "write_time_program",
      data: {
        program: "Z1Timer",
        days: ["saturday"],
        slots: [
          { start: "06:00", end: "08:00", temperature: 21 },
          { start: "17:00", end: "24:00", temperature: 20.5 },
        ],
      },
    });
  });

  it("supports arotherm_genia_ebusd actions with CirculationTimer default prefix and isolated cache", async () => {
    const agCfg = resolveConfig({ type: "x", source: "arotherm_genia_ebusd", entry_id: "ag1" });
    const agZ1 = agCfg.programs[0]!.spec;
    const agCc = agCfg.programs[2]!.spec;
    expect(agCc.messagePrefix).toBe("CirculationTimer");

    const ebusd = new FakeEbusd(agCfg, sampleStates());
    const ccRead = await readProgramService(ebusd.hass(), agCfg, agCc);
    expect(ccRead.status).toBe("ok");
    expect(ebusd.serviceLog.at(-1)).toEqual({
      domain: "arotherm_genia_ebusd",
      service: "read_time_program",
      data: { program: "CirculationTimer", entry_id: "ag1" },
    });

    const stored = await writeDayService(ebusd.hass(), agCfg, agCc, "monday", [{ start: "06:00", end: "08:00" }]);
    expect(stored).toEqual([{ start: "06:00", end: "08:00" }]);
    expect(ebusd.serviceLog.at(-1)).toEqual({
      domain: "arotherm_genia_ebusd",
      service: "write_time_program",
      data: {
        program: "CirculationTimer",
        entry_id: "ag1",
        days: ["monday"],
        slots: [{ start: "06:00", end: "08:00" }],
      },
    });

    const missing = errorRead(
      { code: "home_assistant_error", message: "Program 'Z2Timer' is not available on this controller." },
      agZ1,
      "arotherm_genia_ebusd",
    );
    expect(missing.status).toBe("missing");
    expect(missing.missing[0]).toContain("arotherm_genia_ebusd.read_time_program (Z1Timer)");

    // Shared store keeps vaillant_ebus and arotherm_genia_ebusd reads separate
    const store = new ServiceStore();
    const callService = vi.fn().mockResolvedValue({ context: {}, response: week({}) });
    const hass: Hass = { states: {}, callService };
    await store.load(hass, cfg, z1, 300_000, 0);
    await store.load(hass, resolveConfig({ type: "x", source: "arotherm_genia_ebusd" }), agZ1, 300_000, 0);
    expect(callService).toHaveBeenCalledTimes(2);
    expect(callService.mock.calls[0]![0]).toBe("vaillant_ebus");
    expect(callService.mock.calls[1]![0]).toBe("arotherm_genia_ebusd");
  });

  it("arotherm_genia_ebusd: reads and writes cooling with and silent mode without temperature (issue #29)", async () => {
    const agCfg = resolveConfig({ type: "x", source: "arotherm_genia_ebusd", programs: ["cool1", "silent"] });
    const [cool, silent] = agCfg.programs.map((p) => p.spec) as [typeof z1, typeof z1];
    const ebusd = new FakeEbusd(agCfg, sampleStates({ ...SAMPLE_WEEKS, cool1: SAMPLE_COOL, silent: SAMPLE_SILENT }));

    const coolRead = await readProgramService(ebusd.hass(), agCfg, cool);
    expect(coolRead.status).toBe("ok");
    expect(coolRead.days.monday).toEqual(SAMPLE_COOL.monday);
    expect(ebusd.serviceLog.at(-1)!.data).toEqual({ program: "CoolingTimer" });
    const storedCool = await writeDayService(ebusd.hass(), agCfg, cool, "monday", [{ start: "13:00", end: "17:00", temp: 23.5 }]);
    expect(storedCool).toEqual([{ start: "13:00", end: "17:00", temp: 23.5 }]);
    expect(ebusd.serviceLog.at(-1)!.data).toEqual({
      program: "CoolingTimer",
      days: ["monday"],
      slots: [{ start: "13:00", end: "17:00", temperature: 23.5 }],
    });

    const silentRead = await readProgramService(ebusd.hass(), agCfg, silent);
    expect(silentRead.days.saturday).toEqual(SAMPLE_SILENT.saturday);
    await writeDayService(ebusd.hass(), agCfg, silent, "tuesday", [{ start: "22:00", end: "24:00" }]);
    expect(ebusd.serviceLog.at(-1)!.data).toEqual({ program: "SilentTimer", days: ["tuesday"], slots: [{ start: "22:00", end: "24:00" }] });
  });

  describe("cooling switch (aroTHERM & GeniaAir 1.5.1+ `enabled`, issue #29)", () => {
    const agCfg = resolveConfig({ type: "x", source: "arotherm_genia_ebusd", programs: ["cool1", "cool2", "silent"] });
    const [cool, cool2, silent] = agCfg.programs.map((p) => p.spec) as [typeof z1, typeof z1, typeof z1];
    const states = () => sampleStates({ ...SAMPLE_WEEKS, cool1: SAMPLE_COOL, cool2: SAMPLE_COOL, silent: SAMPLE_SILENT });

    it("takes over `enabled` of cooling programs; absent when not reported", async () => {
      const ebusd = new FakeEbusd(agCfg, states(), { cooling: { on: false, report: "state" } });
      expect((await readProgramService(ebusd.hass(), agCfg, cool)).enabled).toBe(false);
      ebusd.cooling.report = "unknown";
      expect((await readProgramService(ebusd.hass(), agCfg, cool2)).enabled).toBeNull();
      expect(ebusd.serviceLog.at(-1)!.data).toEqual({ program: "Z2CoolingTimer" });
      expect("enabled" in (await readProgramService(ebusd.hass(), agCfg, silent))).toBe(false);
      const old = new FakeEbusd(agCfg, states());
      expect("enabled" in (await readProgramService(old.hass(), agCfg, cool))).toBe(false);
    });

    it("ignores an `enabled` that is not a boolean or null", () => {
      const response = { program: "CoolingTimer", circuit: "bass3", temperature: true, days: {}, enabled: "off" } as unknown as ReadResponse;
      expect("enabled" in readFromResponse(response, cool)).toBe(false);
    });

    it("a write while cooling is off fails with the integration's message; clearing a day works", async () => {
      const ebusd = new FakeEbusd(agCfg, states(), { cooling: { on: false, report: "state" } });
      await expect(writeDayService(ebusd.hass(), agCfg, cool, "monday", [{ start: "13:00", end: "17:00", temp: 23 }])).rejects.toMatchObject({
        message: expect.stringContaining("Cooling is disabled for circuit 1"),
      });
      expect(await writeDayService(ebusd.hass(), agCfg, cool, "monday", [])).toEqual([]);
      ebusd.cooling.on = true;
      expect(await writeDayService(ebusd.hass(), agCfg, cool, "monday", [{ start: "13:00", end: "17:00", temp: 23 }])).toHaveLength(1);
    });

    it("switch off but not confirmed (unknown or older version): the write is attempted and fails at the read-back", async () => {
      for (const report of ["unknown", "none"] as const) {
        const ebusd = new FakeEbusd(agCfg, states(), { cooling: { on: false, report } });
        await expect(writeDayService(ebusd.hass(), agCfg, cool, "monday", [{ start: "13:00", end: "17:00", temp: 23 }])).rejects.toMatchObject({
          message: expect.stringContaining("did not store"),
        });
      }
    });

    it("the store keeps `enabled` when a written day is taken over", async () => {
      const store = new ServiceStore();
      const ebusd = new FakeEbusd(agCfg, states(), { cooling: { on: true, report: "state" } });
      await store.load(ebusd.hass(), agCfg, cool, 300_000, 0);
      store.setDay(agCfg, cool, "monday", []);
      expect(store.get(agCfg, cool).enabled).toBe(true);
    });
  });
});

