import type { ProgramId, ProgramSpec } from "./types.js";

/**
 * Slots per day of the heating zones. The VRC 720 documentation allows up to 12
 * (the myVAILLANT app only offers 3); BASS3 confirms 12 on eBUS (issue #18).
 */
export const ZONE_MAX_SLOTS = 12;

/** Slots per day of hot water and circulation: 3 (issue #18). */
export const HWC_MAX_SLOTS = 3;

/** Grid of the controller / myVAILLANT app in minutes. Fixed, not configurable. */
export const TIME_STEP = 10;

/**
 * Heating zone n. Z2/Z3 follow the Z1 message names of the ebusd ctlv2 config
 * (`Z2Timer_Monday`, `Z2SetbackTemp`); only Z1 is verified on a real controller.
 */
const zone = (n: 1 | 2 | 3): ProgramSpec => ({
  id: `z${n}`,
  messagePrefix: `Z${n}Timer`,
  temp: { min: 5, max: 30, step: 0.5 },
  maxSlots: ZONE_MAX_SLOTS,
  lowTempWarning: 15,
  defaultTemp: 20,
  setbackMessages: [`Z${n}SetbackTemp`, `Z${n}NightTemp`],
});

/**
 * Cooling of circuit n (issue #29): only with the aroTHERM & GeniaAir (eBUS) integration, whose spec
 * table defines them (BASS3: 12 slots, 15–30 °C per slot, default 22). Circuit 1 is `CoolingTimer`.
 */
const cooling = (n: 1 | 2 | 3): ProgramSpec => ({
  id: `cool${n}`,
  messagePrefix: n === 1 ? "CoolingTimer" : `Z${n}CoolingTimer`,
  temp: { min: 15, max: 30, step: 0.5 },
  maxSlots: ZONE_MAX_SLOTS,
  defaultTemp: 22,
  coolingCircuit: n,
});

export const PROGRAMS: Record<ProgramId, ProgramSpec> = {
  z1: zone(1),
  z2: zone(2),
  z3: zone(3),
  hwc: {
    id: "hwc",
    messagePrefix: "HwcTimer",
    temp: { min: 35, max: 70, step: 0.5 },
    maxSlots: HWC_MAX_SLOTS,
    defaultTemp: 50,
    sharedTempMessages: ["HwcTempDesired"],
  },
  cc: {
    id: "cc",
    messagePrefix: "CcTimer",
    temp: null,
    maxSlots: HWC_MAX_SLOTS,
  },
  cool1: cooling(1),
  cool2: cooling(2),
  cool3: cooling(3),
  /** Silent mode (issue #29): only with the aroTHERM & GeniaAir (eBUS) integration. */
  silent: {
    id: "silent",
    messagePrefix: "SilentTimer",
    temp: null,
    maxSlots: ZONE_MAX_SLOTS,
  },
};

/** Programs only the aroTHERM & GeniaAir (eBUS) integration offers (issue #29). */
export const AROTHERM_ONLY: readonly ProgramId[] = ["cool1", "cool2", "cool3", "silent"];

/** Whether a program can be used with a card source. */
export const programAvailable = (source: string, id: ProgramId): boolean =>
  !AROTHERM_ONLY.includes(id) || source === "arotherm_genia_ebusd";
