import { COUNT_MESSAGE_CANDIDATES, entityId, type ResolvedConfig } from "../config.js";
import type { Hass } from "../hass.js";
import { parseCount, parseDay, type RawSlot } from "../model/parse.js";
import { readMessage } from "../model/payload.js";
import { DAYS, type Day, type ProgramSpec, type Slot } from "../model/types.js";

/**
 * Field sensor names created by ebusd's HA discovery: start `htm`, end `htm_1`,
 * temperature `slottemp`; the count message has one `slotcount[_n]` per day, Monday first.
 */
export const FIELD = { start: "htm", end: "htm_1", temp: "slottemp" } as const;
export const countField = (dayIndex: number) => (dayIndex === 0 ? "slotcount" : `slotcount_${dayIndex}`);

/**
 * ok: every day readable; loading: some values not (yet) received;
 * offline: every count sensor is `unavailable` (ebusd / MQTT down);
 * missing: the entities do not exist in HA.
 */
export type ReadStatus = "ok" | "loading" | "offline" | "missing";

export interface ProgramRead {
  status: ReadStatus;
  /** Per day; null while that day's sensors are not (yet) usable. */
  days: Record<Day, Slot[] | null>;
  /** Detected/used count message name, e.g. `Timeslots` (older configs: `Timeframes`). */
  countMessage: string | null;
  /** Entity ids that do not exist in HA (only filled when status is `missing`). */
  missing: string[];
  /**
   * Cooling programs with a service source: whether cooling of the circuit is switched on
   * (`read_time_program`'s `enabled`, aroTHERM & GeniaAir (eBUS) 1.5.1+). The controller does not
   * store the program while it is off. null: unknown; absent: not reported (older integration).
   */
  enabled?: boolean | null;
  /**
   * Days that can never be read as they are: the controller reports more slots than the
   * configuration can read (MQTT: no sensor for slot `message`; service: `incomplete`).
   * They stay null in `days`, so the card explains this instead of waiting forever.
   */
  unreadable?: UnreadableDay[];
}

export interface UnreadableDay {
  day: Day;
  /** First read message without a sensor in HA, e.g. `Z1Timer_Monday3` (MQTT only). */
  message?: string;
}

/**
 * Find the slot-count message name for a program: the configured one, or the
 * first candidate whose Monday sensor exists.
 */
export function detectCountMessage(hass: Hass, cfg: ResolvedConfig, spec: ProgramSpec): string | null {
  const candidates = cfg.countMessage ? [cfg.countMessage] : COUNT_MESSAGE_CANDIDATES;
  for (const name of candidates) {
    if (hass.states[entityId(cfg, `${spec.messagePrefix}_${name}`, countField(0))]) return name;
  }
  return null;
}

/** All entity ids a program reads (used for the "missing" diagnosis and change detection). */
export function programEntityIds(cfg: ResolvedConfig, spec: ProgramSpec, countMessage: string): string[] {
  const ids: string[] = [];
  DAYS.forEach((day, i) => {
    ids.push(entityId(cfg, `${spec.messagePrefix}_${countMessage}`, countField(i)));
    for (let s = 0; s < spec.maxSlots; s++) {
      const msg = readMessage(spec, day, s);
      ids.push(entityId(cfg, msg, FIELD.start), entityId(cfg, msg, FIELD.end));
      if (spec.temp) ids.push(entityId(cfg, msg, FIELD.temp));
    }
  });
  return ids;
}

/** Read one program's week from the per-field ebusd sensors in `hass.states`. */
export function readProgram(hass: Hass, cfg: ResolvedConfig, spec: ProgramSpec): ProgramRead {
  const empty = Object.fromEntries(DAYS.map((d) => [d, null])) as Record<Day, Slot[] | null>;
  const countMessage = detectCountMessage(hass, cfg, spec);
  if (!countMessage) {
    const tried = (cfg.countMessage ? [cfg.countMessage] : COUNT_MESSAGE_CANDIDATES).map((n) =>
      entityId(cfg, `${spec.messagePrefix}_${n}`, countField(0)),
    );
    return { status: "missing", days: empty, countMessage: null, missing: tried };
  }

  const state = (id: string) => hass.states[id]?.state;
  const days = { ...empty };
  const unreadable: UnreadableDay[] = [];
  DAYS.forEach((day, i) => {
    const count = parseCount(state(entityId(cfg, `${spec.messagePrefix}_${countMessage}`, countField(i))), spec);
    const raw: RawSlot[] = [];
    for (let s = 0; s < spec.maxSlots; s++) {
      const msg = readMessage(spec, day, s);
      const slot: RawSlot = {
        start: state(entityId(cfg, msg, FIELD.start)),
        end: state(entityId(cfg, msg, FIELD.end)),
      };
      if (spec.temp) slot.temp = state(entityId(cfg, msg, FIELD.temp));
      raw.push(slot);
    }
    days[day] = parseDay(count, raw, spec);
    // a slot the count needs has no sensor at all (not just no value yet): the ebusd
    // configuration has no read message for it, e.g. only `…0`–`…2` but 7 slots (#18)
    if (days[day] === null && count !== null) {
      for (let s = 0; s < count; s++) {
        const msg = readMessage(spec, day, s);
        if (!hass.states[entityId(cfg, msg, FIELD.start)]) {
          unreadable.push({ day, message: msg });
          break;
        }
      }
    }
  });

  const complete = DAYS.every((d) => days[d] !== null);
  const offline = DAYS.every(
    (_, i) => state(entityId(cfg, `${spec.messagePrefix}_${countMessage}`, countField(i))) === "unavailable",
  );
  const read: ProgramRead = { status: complete ? "ok" : offline ? "offline" : "loading", days, countMessage, missing: [] };
  if (unreadable.length && !offline) read.unreadable = unreadable;
  return read;
}

/**
 * Cheap change detection: a string of all read states, so the card only
 * re-renders when one of its ~70 sensors changed (hass updates are frequent).
 */
export function programFingerprint(hass: Hass, cfg: ResolvedConfig, spec: ProgramSpec): string {
  const countMessage = detectCountMessage(hass, cfg, spec);
  if (!countMessage) return "missing";
  return programEntityIds(cfg, spec, countMessage)
    .map((id) => hass.states[id]?.state ?? "")
    .join("|");
}
