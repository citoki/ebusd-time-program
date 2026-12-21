/** Weekdays in controller order (Monday first, as in `*Timer_Timeframes`). */
export const DAYS = [
  "monday",
  "tuesday",
  "wednesday",
  "thursday",
  "friday",
  "saturday",
  "sunday",
] as const;

export type Day = (typeof DAYS)[number];

/**
 * One time slot. Times are `HH:MM` strings exactly as ebusd reads/writes them
 * (`24:00` is a valid end). `temp` is the desired temperature in °C and only
 * present for programs with a temperature (Z1, HWC).
 */
export interface Slot {
  start: string;
  end: string;
  temp?: number;
}

export type Week = Record<Day, Slot[]>;

export type ProgramId = "z1" | "z2" | "z3" | "hwc" | "cc" | "cool1" | "cool2" | "cool3" | "silent";

export interface TempRange {
  min: number;
  max: number;
  step: number;
}

export interface ProgramSpec {
  id: ProgramId;
  /** ebusd message prefix, e.g. `Z1Timer` -> `Z1Timer_Monday`. */
  messagePrefix: string;
  /** null = slots carry no temperature (CC, silent mode). */
  temp: TempRange | null;
  /** Controller limit of slots per day: 12 for zones, cooling and silent mode, 3 for HWC and CC. Fixed, not configurable. */
  maxSlots: number;
  /** Below this a warning is shown (does not block). */
  lowTempWarning?: number;
  /** Temperature of a new slot when there is no previous slot to copy. */
  defaultTemp?: number;
  /**
   * Heating zones: ebusd messages with the zone's set-back temperature, first found wins.
   * Upstream ebusd-configuration names it `Z1SetbackTemp`, older configs `Z1NightTemp`.
   */
  setbackMessages?: readonly string[];
  /**
   * The program has one temperature for all slots and days instead of one per slot
   * (HWC: `HwcTempDesired`, first found wins). The slots then only mirror it: writing
   * a slot with another temperature changes it for the whole week (issue #7).
   */
  sharedTempMessages?: readonly string[];
  /**
   * Cooling programs: the heating circuit whose "cooling enabled" switch must be on for the
   * controller to store the program (`Hc<n>CoolingEnabled`, issue #29).
   */
  coolingCircuit?: 1 | 2 | 3;
}
