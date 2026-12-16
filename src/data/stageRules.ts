// What a lesson's stages accept, in the browser — payment, transport, sources,
// escorts, the template and the duty phrases (milestone 3): the same cleaning,
// limits and refusal codes as the database (app.pick_url,
// app.clean_duty_phrases and the checks inside set_payment, set_sources,
// set_transport_request … in supabase/schema.sql «Milestone 3»), so the demo
// (src/data/engine.ts) refuses exactly what production refuses — tests/parity
// runs the same inputs through both.
import type { DutyPhrase, DutyWhen, PrintWhen, SourcesKind, Transport, TransportDetails } from "../domain/types";
import { CommandError, type TransportDriverPatch, type TransportRequestPatch } from "./commands";
import { hasContact } from "../import/phone";
import { asText, cleanBlock, cleanLine, cleanPhone } from "./speakerRules";

const fail = (code: string): never => {
  throw new CommandError(code);
};

/** Characters (code points), as the database counts them. */
export const STAGE_LIMITS = {
  /** Whole shekels. A guard against a typo (an extra zero), «הצעה» — not a budget. */
  amount_max: 100_000,
  decision_note: 300,
  escort_note: 300,
  sources_note: 500,
  url: 500,
  template: 4000,
  duty_text: 200,
  duty_count: 30,
  pickup_address: 200,
  pickup_time: 60,
  driver_name: 80,
  /** transport_details.driver_phone, one line (the digits: at least six — `bad_phone`). */
  driver_phone: 40,
  /** v18: transport_details.pickup_min — minutes from 00:00 of the lesson's grid day, 0 … 1830. */
  pickup_min_max: 1830,
  /** v19: lessons.public_note — the guests' schedule's line about the lesson. */
  public_note: 400,
} as const;

/**
 * v19 lessons.public_note (update_lesson's `public_note`, read as `->>` reads it): app.clean_block ≤ 400, then no phone
 * or e-mail (contact_in_text) — a guest reads it.
 */
export function cleanPublicNote(v: unknown): string | null {
  const s = cleanBlock(asText(v), STAGE_LIMITS.public_note);
  if (s != null && hasContact(s)) fail("contact_in_text");
  return s;
}

export const TRANSPORTS: readonly Transport[] = ["none", "one_way", "round_trip"];
export const SOURCES_KINDS: readonly SourcesKind[] = ["pending", "sheet", "presentation", "sheet_presentation", "sheet_video", "none", "other"];
export const PRINT_WHENS: readonly PrintWhen[] = ["none", "before", "same_day"];
export const DUTY_WHENS: readonly DutyWhen[] = ["always", "self_intro", "escort_intro", "transport", "memorial"];

/** Whole shekels 1…amount_max, or null (none asked). Never a default. */
export function cleanAmount(v: unknown): number | null {
  if (v == null) return null;
  if (typeof v !== "number" || !Number.isInteger(v) || v < 1 || v > STAGE_LIMITS.amount_max) fail("bad_amount");
  return v as number;
}

export function pickTransport(v: unknown): Transport {
  if (typeof v !== "string" || !TRANSPORTS.includes(v as Transport)) fail("bad_value");
  return v as Transport;
}

export function pickSourcesKind(v: unknown): SourcesKind {
  if (typeof v !== "string" || !SOURCES_KINDS.includes(v as SourcesKind)) fail("bad_value");
  return v as SourcesKind;
}

export function pickPrintWhen(v: unknown): PrintWhen {
  if (typeof v !== "string" || !PRINT_WHENS.includes(v as PrintWhen)) fail("bad_value");
  return v as PrintWhen;
}

/** A presentation link: http:// or https:// and no space, at most 500 characters (app.pick_url). */
export function cleanUrl(v: string | null | undefined): string | null {
  const u = cleanLine(v, STAGE_LIMITS.url);
  if (u != null && !/^https?:\/\/[^ ]+$/i.test(u)) fail("bad_url");
  return u;
}

/** A kind with something to print can go into the reader; pending, none and a presentation never do. */
export function readerKind(kind: SourcesKind): boolean {
  return kind !== "pending" && kind !== "none" && kind !== "presentation";
}

/** app.clean_duty_phrases: {when, text} objects; empty texts and repeats dropped (the first kept); at most 30. */
export function cleanDutyPhrases(v: unknown): DutyPhrase[] {
  if (v == null) return [];
  if (!Array.isArray(v)) fail("bad_value");
  const out: DutyPhrase[] = [];
  for (const e of v as unknown[]) {
    const o = e as { when?: unknown; text?: unknown } | null;
    if (typeof o !== "object" || o === null || Array.isArray(o) || typeof o.when !== "string" || typeof o.text !== "string" || !DUTY_WHENS.includes(o.when as DutyWhen)) {
      fail("bad_value");
    }
    const text = cleanLine(o!.text as string, STAGE_LIMITS.duty_text);
    if (text == null) continue;
    const when = o!.when as DutyWhen;
    if (out.some((x) => x.when === when && x.text === text)) continue;
    out.push({ when, text });
  }
  if (out.length > STAGE_LIMITS.duty_count) fail("bad_value");
  return out;
}

/** A JSON object's keys as the database sees them: one whose value is undefined is not there (JSON drops it). */
function presentKeys(v: unknown): [string, unknown][] {
  if (typeof v !== "object" || v === null || Array.isArray(v)) fail("bad_value");
  return Object.entries(v as Record<string, unknown>).filter(([, x]) => x !== undefined);
}

const isText = (x: unknown): x is string | null => x === null || typeof x === "string";

/** A pickup minute as app.json_int reads it: null, or a whole number 0…1830; anything else `bad_value`. */
function cleanMinute(x: unknown): number | null {
  if (x === null) return null;
  if (!(typeof x === "number" && Number.isInteger(x) && x >= 0 && x <= STAGE_LIMITS.pickup_min_max)) fail("bad_value");
  return x as number;
}

/**
 * public.set_transport_request (v18; v25 the kind): the request — any of `transport` (none, one_way, round_trip),
 * pickup_address, pickup_time (one line each, empty → null) and pickup_min (a whole minute 0…1830, or null). Only the
 * keys present come back; any other key, a kind that is none of the three, a text that is neither a string nor null, a
 * minute that is not one, a withdrawal (`transport: "none"`) with a pickup beside it: `bad_value`.
 */
export function cleanTransportRequest(v: unknown): TransportRequestPatch {
  const entries = presentKeys(v);
  for (const [k, x] of entries) {
    if (k === "pickup_address" || k === "pickup_time") {
      if (!isText(x)) fail("bad_value");
    } else if (k === "transport") {
      if (typeof x !== "string" || !TRANSPORTS.includes(x as Transport)) fail("bad_value");
    } else if (k !== "pickup_min") fail("bad_value");
  }
  const p = Object.fromEntries(entries) as { transport?: Transport; pickup_address?: string | null; pickup_time?: string | null; pickup_min?: unknown };
  if (p.transport === "none" && ("pickup_address" in p || "pickup_time" in p || "pickup_min" in p)) fail("bad_value");
  const out: TransportRequestPatch = {};
  if ("pickup_min" in p) out.pickup_min = cleanMinute(p.pickup_min);
  if ("pickup_address" in p) out.pickup_address = cleanLine(p.pickup_address, STAGE_LIMITS.pickup_address);
  if ("pickup_time" in p) out.pickup_time = cleanLine(p.pickup_time, STAGE_LIMITS.pickup_time);
  if ("transport" in p) out.transport = p.transport;
  return out;
}

/**
 * public.set_transport_driver (v18; v25 logistics' side): any of driver_name, driver_phone, pickup_time (one line each,
 * empty → null; a phone of at least 6 digits, else `bad_phone`), pickup_min (a whole minute 0…1830, or null), arranged
 * (a boolean); the review (L3): pickup_address (one line ≤ 200) and the kind (`transport`: one_way or round_trip —
 * `none` is `bad_value`: the withdrawal is cancel) — or `cancel` (true, alone). The shape first — any other key, a text
 * that is neither a string nor null, an `arranged` that is not true or false, a kind not one of the two, a cancel that
 * is not `true` alone: `bad_value` — then the values in the database's order (the minute, the name, the phone's length,
 * the time, the address, then the phone's digits). Whether the row is whole (arranged ⇒ a driver and a time; not ⇒ no
 * driver) is the command's to check, against the row.
 */
export function cleanTransportDriver(v: unknown): TransportDriverPatch {
  const entries = presentKeys(v);
  for (const [k, x] of entries) {
    if (k === "driver_name" || k === "driver_phone" || k === "pickup_time" || k === "pickup_address") {
      if (!isText(x)) fail("bad_value");
    } else if (k === "arranged") {
      if (typeof x !== "boolean") fail("bad_value");
    } else if (k === "transport") {
      if (x !== "one_way" && x !== "round_trip") fail("bad_value");
    } else if (k === "cancel") {
      if (x !== true || entries.length !== 1) fail("bad_value");
    } else if (k !== "pickup_min") fail("bad_value");
  }
  const p = Object.fromEntries(entries) as {
    driver_name?: string | null; driver_phone?: string | null; pickup_time?: string | null; pickup_address?: string | null; pickup_min?: unknown;
    arranged?: boolean; transport?: "one_way" | "round_trip"; cancel?: true;
  };
  if (p.cancel === true) return { cancel: true };
  const out: TransportDriverPatch = {};
  if ("pickup_min" in p) out.pickup_min = cleanMinute(p.pickup_min);
  if ("driver_name" in p) out.driver_name = cleanLine(p.driver_name, STAGE_LIMITS.driver_name);
  const phone = "driver_phone" in p ? cleanLine(p.driver_phone, STAGE_LIMITS.driver_phone) : undefined;
  if ("pickup_time" in p) out.pickup_time = cleanLine(p.pickup_time, STAGE_LIMITS.pickup_time);
  if ("pickup_address" in p) out.pickup_address = cleanLine(p.pickup_address, STAGE_LIMITS.pickup_address);
  if (phone !== undefined) out.driver_phone = cleanPhone(phone);
  if ("arranged" in p) out.arranged = p.arranged === true;
  if ("transport" in p) out.transport = p.transport;
  return out;
}

/** The read of a lesson with no transport_details row (get_transport_details' empty answer, `arranged` the lesson's). */
export const EMPTY_TRANSPORT: TransportDetails = { pickup_address: null, pickup_time: null, driver_name: null, driver_phone: null, arranged: false };
