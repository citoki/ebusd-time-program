import type { ProgramSpec } from "../model/types.js";

/** `cool`: cooling programs, one colour (the cooling blue of the week chart) whatever the temperature. */
export type TempBand = "cold" | "mid" | "warm" | "cool";

/** Thresholds per program: zone room temperature, HWC water temperature. */
const BANDS: Record<string, [number, number]> = {
  z1: [17.5, 22],
  z2: [17.5, 22],
  z3: [17.5, 22],
  hwc: [45, 55],
};

/** Colour band of a slot temperature (`cold` < a ≤ `mid` < b ≤ `warm`). */
export function tempBand(spec: ProgramSpec, temp: number | undefined): TempBand | null {
  if (!spec.temp || temp === undefined) return null;
  if (spec.coolingCircuit) return "cool";
  const bands = BANDS[spec.id];
  if (!bands) return null;
  if (temp < bands[0]) return "cold";
  if (temp < bands[1]) return "mid";
  return "warm";
}
