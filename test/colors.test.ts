import { describe, expect, it } from "vitest";
import { tempBand } from "../src/components/colors.js";
import { PROGRAMS } from "../src/model/programs.js";

describe("temperature dot colour", () => {
  it("heating zones and hot water: band of the temperature", () => {
    expect(tempBand(PROGRAMS.z1, 16)).toBe("cold");
    expect(tempBand(PROGRAMS.z2, 20)).toBe("mid");
    expect(tempBand(PROGRAMS.hwc, 55)).toBe("warm");
  });

  it("cooling zones: always the cooling colour (issue #29)", () => {
    for (const spec of [PROGRAMS.cool1, PROGRAMS.cool2, PROGRAMS.cool3]) {
      expect(tempBand(spec, 15)).toBe("cool");
      expect(tempBand(spec, 30)).toBe("cool");
    }
  });

  it("no dot colour without a temperature", () => {
    expect(tempBand(PROGRAMS.cc, 20)).toBeNull();
    expect(tempBand(PROGRAMS.silent, 20)).toBeNull();
    expect(tempBand(PROGRAMS.cool1, undefined)).toBeNull();
  });
});
