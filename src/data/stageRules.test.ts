import { describe, expect, it } from "vitest";
import { CommandError } from "./commands";
import { cleanPublicNote, cleanTransportDriver, cleanTransportRequest, STAGE_LIMITS } from "./stageRules";

const code = (fn: () => unknown) => {
  try {
    fn();
    return "ok";
  } catch (e) {
    return e instanceof CommandError ? e.code : String(e);
  }
};

describe("transport in two parts (v18; v25 the request and logistics' arrangement): what each half takes", () => {
  it("the request: only the keys present come back, each cleaned — an empty text is null, undefined is an absent key", () => {
    expect(cleanTransportRequest({})).toEqual({});
    expect(cleanTransportRequest({ pickup_address: "  כתובת   לדוגמה ", pickup_time: " ", pickup_min: 435 })).toEqual({ pickup_address: "כתובת לדוגמה", pickup_time: null, pickup_min: 435 });
    expect(cleanTransportRequest({ pickup_min: null })).toEqual({ pickup_min: null });
    expect(cleanTransportRequest({ pickup_time: "07:15", pickup_address: undefined })).toEqual({ pickup_time: "07:15" });
    expect(Object.keys(cleanTransportRequest({ pickup_address: null }))).toEqual(["pickup_address"]);
    expect(cleanTransportRequest({ pickup_min: 0 })).toEqual({ pickup_min: 0 });
    expect(cleanTransportRequest({ pickup_min: STAGE_LIMITS.pickup_min_max })).toEqual({ pickup_min: 1830 });
  });

  it("the request refuses: not an object, another half's key, a text that is not one, a minute that is not whole or out of 0–1830, a text past its limit", () => {
    for (const v of [null, undefined, "כתובת", 7, [], [{ pickup_time: "07:15" }]]) expect(code(() => cleanTransportRequest(v))).toBe("bad_value");
    expect(code(() => cleanTransportRequest({ driver_name: "נהג/ת לדוגמה" }))).toBe("bad_value");
    expect(code(() => cleanTransportRequest({ pickup_time: "07:15", arranged: true }))).toBe("bad_value");
    expect(code(() => cleanTransportRequest({ pickup_address: 7 }))).toBe("bad_value");
    expect(code(() => cleanTransportRequest({ pickup_time: 715 }))).toBe("bad_value");
    expect(code(() => cleanTransportRequest({ pickup_time: ["07:15"] }))).toBe("bad_value");
    for (const m of [-1, 1831, 435.5, "435", true, Number.NaN]) expect(code(() => cleanTransportRequest({ pickup_min: m }))).toBe("bad_value");
    expect(code(() => cleanTransportRequest({ pickup_address: "א".repeat(200) }))).toBe("ok");
    expect(code(() => cleanTransportRequest({ pickup_address: "א".repeat(201) }))).toBe("bad_value");
    expect(code(() => cleanTransportRequest({ pickup_time: "א".repeat(61) }))).toBe("bad_value");
  });

  it("v25: the request takes the kind too — one of the three words; «none» (the withdrawal) alone", () => {
    expect(cleanTransportRequest({ transport: "round_trip", pickup_min: 435 })).toEqual({ transport: "round_trip", pickup_min: 435 });
    expect(cleanTransportRequest({ transport: "none" })).toEqual({ transport: "none" });
    for (const t of ["both", "", null, 1, true]) expect(code(() => cleanTransportRequest({ transport: t }))).toBe("bad_value");
    expect(code(() => cleanTransportRequest({ transport: "none", pickup_time: null }))).toBe("bad_value");
    expect(code(() => cleanTransportRequest({ transport: "none", pickup_min: 435 }))).toBe("bad_value");
    expect(code(() => cleanTransportRequest({ cancel: true }))).toBe("bad_value"); // logistics' word, not the request's
  });

  it("the driver: the keys present, cleaned; a phone of at least six digits; arranged a boolean", () => {
    expect(cleanTransportDriver({})).toEqual({});
    expect(cleanTransportDriver({ driver_name: " נהג/ת   לדוגמה ", driver_phone: " 555 0100 ", arranged: true })).toEqual({ driver_name: "נהג/ת לדוגמה", driver_phone: "555 0100", arranged: true });
    expect(cleanTransportDriver({ driver_phone: "", arranged: false })).toEqual({ driver_phone: null, arranged: false });
    expect(cleanTransportDriver({ driver_name: null, arranged: undefined })).toEqual({ driver_name: null });
  });

  it("the driver refuses: the shape first (bad_value), then the values — a long name before a short phone", () => {
    for (const v of [null, "נהג/ת", []]) expect(code(() => cleanTransportDriver(v))).toBe("bad_value");
    // the review (L3): the address and the kind are logistics' to fix too — the kind never `none` (cancel's word)
    expect(cleanTransportDriver({ pickup_address: " כתובת   לדוגמה ", transport: "round_trip" })).toEqual({ pickup_address: "כתובת לדוגמה", transport: "round_trip" });
    expect(cleanTransportDriver({ pickup_address: "  " })).toEqual({ pickup_address: null });
    for (const t of ["none", "both", "", null, 1]) expect(code(() => cleanTransportDriver({ transport: t })), String(t)).toBe("bad_value");
    expect(code(() => cleanTransportDriver({ pickup_address: 7 }))).toBe("bad_value");
    expect(code(() => cleanTransportDriver({ pickup_address: "א".repeat(201) }))).toBe("bad_value");
    expect(code(() => cleanTransportDriver({ pickup_address: "א".repeat(201), driver_phone: "12-34" }))).toBe("bad_value"); // the address before the phone's digits
    expect(code(() => cleanTransportDriver({ cancel: true, transport: "one_way" }))).toBe("bad_value");
    expect(code(() => cleanTransportDriver({ driver_name: 7 }))).toBe("bad_value");
    for (const a of [null, "true", 1]) expect(code(() => cleanTransportDriver({ arranged: a }))).toBe("bad_value");
    expect(code(() => cleanTransportDriver({ driver_phone: "12-34" }))).toBe("bad_phone");
    expect(code(() => cleanTransportDriver({ driver_phone: "12-34", arranged: "yes" }))).toBe("bad_value"); // the shape is checked first
    expect(code(() => cleanTransportDriver({ driver_phone: "12-34", driver_name: "א".repeat(81) }))).toBe("bad_value"); // the name's limit before the phone's digits
    expect(code(() => cleanTransportDriver({ driver_phone: "5".repeat(41) }))).toBe("bad_value");
    expect(code(() => cleanTransportDriver({ driver_name: "א".repeat(80), driver_phone: "555 0100" }))).toBe("ok");
  });

  it("v25: logistics set the time with the driver — the pickup time and its minute; «ביטול ההסעה» is `cancel: true`, alone", () => {
    expect(cleanTransportDriver({ driver_name: "נהג/ת לדוגמה", pickup_time: " 07:15 ", pickup_min: 435, arranged: true })).toEqual({ driver_name: "נהג/ת לדוגמה", pickup_time: "07:15", pickup_min: 435, arranged: true });
    expect(cleanTransportDriver({ pickup_min: null })).toEqual({ pickup_min: null });
    for (const m of [-1, 1831, 435.5, "435"]) expect(code(() => cleanTransportDriver({ pickup_min: m }))).toBe("bad_value");
    expect(cleanTransportDriver({ cancel: true })).toEqual({ cancel: true });
    for (const c of [false, "true", 1, null]) expect(code(() => cleanTransportDriver({ cancel: c }))).toBe("bad_value");
    expect(code(() => cleanTransportDriver({ cancel: true, arranged: false }))).toBe("bad_value");
    // the minute before the phone's digits (the database's order)
    expect(code(() => cleanTransportDriver({ driver_phone: "12-34", pickup_min: 2000 }))).toBe("bad_value");
  });
});

describe("v19: a lesson's line for the guests (public_note)", () => {
  it("a block of up to 400, never a phone or an e-mail; blank → null", () => {
    expect(STAGE_LIMITS.public_note).toBe(400);
    expect(cleanPublicNote("  שורה לאורחים\r\n")).toBe("שורה לאורחים");
    expect(cleanPublicNote(" \n ")).toBeNull();
    expect(cleanPublicNote(undefined)).toBeNull();
    expect(cleanPublicNote("א".repeat(400))).toBe("א".repeat(400));
    expect(code(() => cleanPublicNote("א".repeat(401)))).toBe("bad_value");
    expect(code(() => cleanPublicNote("לשאלות: 000-000-0083"))).toBe("contact_in_text");
    expect(cleanPublicNote(400)).toBe("400");
  });
});
