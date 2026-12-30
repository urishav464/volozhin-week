// The five stages of a closed lesson and its one next step, rule by rule —
// the card's dots, the lesson panel and «המרצים שלי» all read these.
import { describe, expect, it } from "vitest";
import {
  NO_FILES, nextLessonStep as nextStepOf, payStageSettled, readerFilesOf, type ReaderFiles, reopenLoses, requestStatusText, requestText, shekels, stagesOf as stagesWith,
  TRANSPORT_STATE_LABEL, transportState,
} from "./stages";
import { LESSON_STAGE_DEFAULTS, type Lesson } from "./types";

type Fields = Parameters<typeof stagesWith>[0];
const lesson = (over: Partial<Lesson> = {}): Fields => ({ ...LESSON_STAGE_DEFAULTS, ...over });
const stagesOf = (l: Fields, files: ReaderFiles = NO_FILES) => stagesWith(l, files);
const nextLessonStep = (l: Fields, files: ReaderFiles = NO_FILES) => nextStepOf(l, files);
const states = (l: Fields, files: ReaderFiles = NO_FILES) => Object.fromEntries(stagesOf(l, files).map((s) => [s.key, s.state]));
const PDF_ONE: ReaderFiles = { printable: 1, word: 0, unread: 0 };

describe("a closed lesson's five stages", () => {
  it("in the card's order, and all open (or not needed) when nothing was done", () => {
    expect(stagesOf(lesson()).map((s) => s.label)).toEqual(["תשלום/הסעה", "הודעת סיכום", "מלווה", "מקורות", "מקראה"]);
    expect(states(lesson())).toEqual({ pay: "na", msg: "open", escort: "open", sources: "open", reader: "open" });
  });

  it("payment and transport (v25: two parts) — the payment approved or none, the transport none or arranged; each part said", () => {
    const pay = (over: Partial<Lesson>) => stagesOf(lesson(over))[0];
    expect(pay({})).toMatchObject({ state: "na", note: "לא התבקשו" });
    expect(pay({ pay_none: true })).toMatchObject({ state: "done", note: "בלי תשלום ובלי הסעה" }); // v30: saved so
    expect(pay({ pay_none: true, transport: "one_way" })).toMatchObject({ state: "waiting" });
    expect(pay({ pay_amount: 200, approval: "pending" })).toMatchObject({ state: "waiting", note: "התשלום ממתין לאישור" });
    expect(pay({ pay_amount: 200, approval: "approved" })).toMatchObject({ state: "done", note: "אושר, טרם שולם" });
    expect(pay({ pay_amount: 200, approval: "approved", paid_at: "2026-11-01T10:00:00Z" })).toMatchObject({ state: "done", note: "אושר ושולם" });
    expect(pay({ pay_amount: 200, approval: "rejected" })).toMatchObject({ state: "problem", note: "התשלום לא אושר: לעדכן את הבקשה" });
    // a transport waits for logistics — never for an approval
    expect(pay({ transport: "one_way" })).toMatchObject({ state: "waiting", note: "ההסעה התבקשה, עוד לא סודרה" });
    expect(pay({ transport: "one_way", transport_arranged: true })).toMatchObject({ state: "done", note: "ההסעה סודרה" });
    // both: the dot waits for the part that is not settled
    expect(pay({ pay_amount: 200, approval: "approved", transport: "round_trip" })).toMatchObject({ state: "waiting", note: "אושר, טרם שולם · ההסעה התבקשה, עוד לא סודרה" });
    expect(pay({ pay_amount: 200, approval: "pending", transport: "round_trip", transport_arranged: true })).toMatchObject({ state: "waiting", note: "התשלום ממתין לאישור · ההסעה סודרה" });
    expect(pay({ pay_amount: 200, approval: "approved", transport: "round_trip", transport_arranged: true }).state).toBe("done");
    // the refusal is the payment's: a problem, arranged or not
    expect(pay({ pay_amount: 200, approval: "rejected", transport: "one_way", transport_arranged: true }).state).toBe("problem");
    // an imported archive lesson: an amount from last year's sheet, no request behind it — a record, not «ממתין»
    expect(pay({ pay_amount: 300, transport: "none", approval: "none" })).toMatchObject({ state: "na", note: "מגיליון המעקב של אשתקד" });
  });

  it("v25: the transport's state, in a word, and the rule the dot and the next step share", () => {
    expect(transportState({ transport: "none", transport_arranged: false })).toBe("none");
    expect(transportState({ transport: "one_way", transport_arranged: false })).toBe("requested");
    expect(transportState({ transport: "round_trip", transport_arranged: true })).toBe("arranged");
    expect(TRANSPORT_STATE_LABEL).toEqual({ none: "בלי הסעה", requested: "התבקשה", arranged: "סודרה" });
    const settled = (over: Partial<Lesson>) => payStageSettled(lesson(over));
    expect(settled({})).toBe(true);
    expect(settled({ pay_amount: 200, approval: "pending" })).toBe(false);
    expect(settled({ pay_amount: 200, approval: "rejected" })).toBe(false);
    expect(settled({ pay_amount: 200, approval: "approved" })).toBe(true);
    expect(settled({ pay_amount: 200, approval: "none" })).toBe(true); // last year's record
    expect(settled({ transport: "one_way" })).toBe(false);
    expect(settled({ transport: "one_way", transport_arranged: true })).toBe(true);
    expect(settled({ pay_amount: 200, approval: "approved", transport: "one_way" })).toBe(false);
  });

  it("v25: the tracking table's words for both parts", () => {
    const text = (over: Partial<Lesson>) => requestStatusText(lesson(over));
    expect(text({})).toBe("לא התבקשו");
    expect(text({ pay_none: true })).toBe("בלי תשלום · בלי הסעה");
    expect(text({ pay_amount: 1500, approval: "pending", transport: "round_trip" })).toBe("1,500 ₪ · ממתין לאישור · הלוך ושוב · התבקשה");
    expect(text({ transport: "one_way", transport_arranged: true })).toBe("בלי תשלום · הלוך · סודרה");
    expect(text({ pay_amount: 200, approval: "approved", paid_at: "2026-11-01T10:00:00Z" })).toBe("200 ₪ · אושר · שולם · בלי הסעה");
  });

  it("the message: waits for the request, sent, and «לעדכן את המרצה» above all", () => {
    const msg = (over: Partial<Lesson>) => stagesOf(lesson(over))[1];
    expect(msg({ approval: "pending", pay_amount: 1 }).state).toBe("waiting");
    expect(msg({ approval: "rejected", pay_amount: 1 }).state).toBe("waiting");
    expect(msg({ confirm_sent_at: "2026-11-01T10:00:00Z" })).toMatchObject({ state: "done", note: "נשלחה" });
    expect(msg({ confirm_sent_at: "2026-11-01T10:00:00Z", needs_reconfirm: true })).toMatchObject({ state: "problem", note: "השיעור השתנה: לעדכן את המרצה" });
  });

  it("the escort: a trainee, or self-introduction alone, is in place", () => {
    expect(states(lesson({ escort_roster_id: 3 })).escort).toBe("done");
    expect(states(lesson({ self_intro: true })).escort).toBe("done");
    expect(stagesOf(lesson({ escort_roster_id: 3, self_intro: true }))[2].note).toBe("שובץ/ה · הצגה עצמית");
  });

  it("sources and the reader: nothing to print is not a missing step", () => {
    expect(states(lesson({ sources_kind: "sheet" }))).toMatchObject({ sources: "done", reader: "open" });
    expect(states(lesson({ sources_kind: "sheet", in_reader: true }), PDF_ONE)).toMatchObject({ sources: "done", reader: "done" });
    expect(states(lesson({ sources_kind: "presentation" }))).toMatchObject({ sources: "done", reader: "na" });
    expect(states(lesson({ sources_kind: "none" }))).toMatchObject({ sources: "done", reader: "na" });
    expect(stagesOf(lesson({ sources_kind: "none" }))[3].note).toBe("בלי מקורות");
  });

  it("«במקראה» only when a PDF or a picture is there — marked with nothing to merge is «חסר קובץ», «צריך PDF» or «צריך קובץ אחר», as the manifest says", () => {
    const marked = lesson({ sources_kind: "sheet", in_reader: true });
    expect(stagesOf(marked, NO_FILES)[4]).toMatchObject({ state: "open", note: "חסר קובץ" });
    expect(stagesOf(marked, { printable: 0, word: 2, unread: 0 })[4]).toMatchObject({ state: "open", note: "צריך PDF" });
    expect(stagesOf(marked, { printable: 1, word: 2, unread: 0 })[4]).toMatchObject({ state: "done", note: "במקראה" });
    // files the browser could not read on upload are not in the reader: someone uploads another
    expect(stagesOf(marked, { printable: 0, word: 0, unread: 2 })[4]).toMatchObject({ state: "open", note: "צריך קובץ אחר" });
    expect(stagesOf(marked, { printable: 0, word: 1, unread: 1 })[4]).toMatchObject({ state: "open", note: "צריך PDF" }); // the manifest's order
    expect(stagesOf(marked, { printable: 1, word: 0, unread: 1 })[4]).toMatchObject({ state: "done", note: "במקראה" });
    // a presentation alone stays out whatever its files
    expect(stagesOf(lesson({ sources_kind: "presentation", in_reader: true }), PDF_ONE)[4].state).toBe("na");
  });

  it("counts the current lead speaker's files only — a previous speaker's never — PDFs and pictures apart from Word, and from what was not read", () => {
    const f = (id: number, lesson_id: number, speaker_id: number | null, mime: string, page_count: number | null = mime.includes("word") ? null : 1) =>
      ({ id, lesson_id, speaker_id, mime, page_count }) as Parameters<typeof readerFilesOf>[0]["sourceFiles"][number];
    const week = {
      lessonSpeakers: [
        { lesson_id: 1, speaker_id: 10, role: "lead" },
        { lesson_id: 1, speaker_id: 11, role: "co" },
        { lesson_id: 2, speaker_id: 20, role: "lead" },
      ] as Parameters<typeof readerFilesOf>[0]["lessonSpeakers"],
      sourceFiles: [
        f(1, 1, 10, "application/pdf"), f(2, 1, 10, "image/jpeg"), f(3, 1, 10, "application/vnd.openxmlformats-officedocument.wordprocessingml.document"),
        f(4, 1, 9, "application/pdf"), // a previous speaker's
        f(5, 2, 20, "application/vnd.openxmlformats-officedocument.wordprocessingml.document"),
        f(6, null as unknown as number, null, "application/pdf"), // a poster
        f(7, 2, 20, "application/pdf", null), f(8, 2, 20, "image/png", null), // not read on upload (protected, damaged): no page count
      ],
    };
    expect(readerFilesOf(week, 1)).toEqual({ printable: 2, word: 1, unread: 0 });
    expect(readerFilesOf(week, 2)).toEqual({ printable: 0, word: 1, unread: 2 });
    expect(readerFilesOf(week, 3)).toEqual({ printable: 0, word: 0, unread: 0 }); // no lead: nothing is the current speaker's
  });
});

describe("the next step of a closed lesson («המרצים שלי»)", () => {
  const sent = { confirm_sent_at: "2026-11-01T10:00:00Z" };
  it("a request to settle first, then the speaker to tell again, the message, an escort, the sources", () => {
    expect(nextLessonStep(lesson({ approval: "pending", pay_amount: 1, needs_reconfirm: true, ...sent }))).toBe("payment");
    expect(nextLessonStep(lesson({ approval: "rejected", pay_amount: 1, transport: "one_way", transport_arranged: true }))).toBe("payment");
    // the review (M3): «הבא» waits for the payment alone — a transport logistics have not arranged yet holds none of the
    // handler's own steps (the dot still waits for it: payStageSettled)
    expect(nextLessonStep(lesson({ transport: "one_way" }))).toBe("send");
    expect(nextLessonStep(lesson({ transport: "round_trip", needs_reconfirm: true, ...sent }))).toBe("reconfirm");
    expect(nextLessonStep(lesson({ transport: "one_way", ...sent }))).toBe("escort");
    expect(nextLessonStep(lesson({ transport: "one_way", transport_arranged: true }))).toBe("send");
    expect(nextLessonStep(lesson({ pay_amount: 300, approval: "pending", transport: "one_way", transport_arranged: true }))).toBe("payment");
    expect(nextLessonStep(lesson({ pay_amount: 300, approval: "rejected", transport: "one_way" }))).toBe("payment");
    expect(nextLessonStep(lesson({ pay_amount: 300, approval: "none" }))).toBe("send"); // last year's record: nothing waits
    expect(stagesOf(lesson({ transport: "one_way" }))[0].state).toBe("waiting"); // the dot: the transport still open
    expect(nextLessonStep(lesson({ needs_reconfirm: true, ...sent }))).toBe("reconfirm");
    expect(nextLessonStep(lesson({ approval: "approved", pay_amount: 1 }))).toBe("send");
    expect(nextLessonStep(lesson({ ...sent }))).toBe("escort");
    expect(nextLessonStep(lesson({ ...sent, self_intro: true }))).toBe("sources");
    expect(nextLessonStep(lesson({ ...sent, escort_roster_id: 1, sources_kind: "none" }))).toBeNull();
    // the reader is not the handler's step
    expect(nextLessonStep(lesson({ ...sent, escort_roster_id: 1, sources_kind: "sheet", in_reader: false }))).toBeNull();
    // but a lesson marked «במקראה» whose file has not been uploaded (or came only in Word) still needs its sources
    expect(nextLessonStep(lesson({ ...sent, escort_roster_id: 1, sources_kind: "sheet", in_reader: true }), NO_FILES)).toBe("sources");
    expect(nextLessonStep(lesson({ ...sent, escort_roster_id: 1, sources_kind: "other", in_reader: true }), { printable: 0, word: 1, unread: 0 })).toBe("sources");
    expect(nextLessonStep(lesson({ ...sent, escort_roster_id: 1, sources_kind: "sheet", in_reader: true }), { printable: 0, word: 0, unread: 1 })).toBe("sources");
    expect(nextLessonStep(lesson({ ...sent, escort_roster_id: 1, sources_kind: "sheet", in_reader: true }), PDF_ONE)).toBeNull();
  });
});

describe("what was asked, in words", () => {
  it("an amount in digits with the sign, the transport — nothing when nothing was asked", () => {
    expect(shekels(1500)).toBe("1,500 ₪");
    expect(requestText({ pay_amount: 1500, transport: "round_trip" })).toBe("1,500 ₪ · הלוך ושוב");
    expect(requestText({ pay_amount: null, transport: "one_way" })).toBe("בלי תשלום · הלוך");
    expect(requestText({ pay_amount: 200, transport: "none" })).toBe("200 ₪ · בלי הסעה");
    expect(requestText({ pay_amount: null, transport: "none" })).toBeNull();
  });
});

describe("what a reopen erases (CONTRACT reopen_lesson: the stages were the speaker's)", () => {
  const all = (over: Partial<Lesson>) => reopenLoses({ ...LESSON_STAGE_DEFAULTS, ...over });
  it("nothing when no stage holds anything — the reopen needs no confirmation", () => {
    expect(all({})).toEqual([]);
  });
  it("names each stage that holds something, transport details with a transport asked", () => {
    expect(all({ pay_amount: 300 })).toEqual(["בקשת התשלום"]);
    expect(all({ transport: "one_way" })).toEqual(["בקשת ההסעה ופרטיה"]);
    expect(all({ pay_amount: 300, transport: "round_trip", confirm_sent_at: "2026-11-01T10:00:00Z", self_intro: true, presentation_url: "https://example.org/x" })).toEqual([
      "בקשת התשלום וההסעה, ופרטי ההסעה", "הסימון שהודעת הסיכום נשלחה", "המלווה", "המקורות",
    ]);
    expect(all({ escort_note: "הערה לדוגמה" })).toEqual(["המלווה"]);
    expect(all({ print_when: "before" })).toEqual(["המקורות"]);
  });
});
