import { describe, expect, it } from "vitest";
import { buildModel } from "../grid/model";
import { addApproach, addLesson, addSpeaker, closeWith, emptyWeek, pitch } from "../testing/week";
import { MINE_GROUPS, type MineGroup, type MineRow, teamBoard } from "./mine";
import {
  COARSE, coarseCounts, coarseOf, dayCoverage, followUpOf, followUpText, funnel, handlerCounts, needsAvailability, paymentUnasked, pipeRow, QUEUE, type QueueStep, type Side,
  STALE_DAYS, staleDaysOf, staleFor, staleText, stageLabel, stageMatches, STRIP, traineeHome, WAIT_ON, type WaitOn, waitingForMe, weekCoverage,
} from "./pipeline";
import { STAGE_FILTERS } from "./routes";
import { TRANSPORT_WAIT } from "./stages";
import { printRows } from "../exports/logistics";
import type { Approach, Lesson, SourceFile, Speaker, Week } from "./types";

const team = (w: Week) => {
  w.team = [
    { id: 1, display_name: "מדריך/ה", gender: null, role: "admin" },
    { id: 2, display_name: "חניך/ה א׳", gender: null, role: "content" },
    { id: 3, display_name: "חניך/ה ב׳", gender: null, role: "content" },
    { id: 5, display_name: "לוגיסטיקה", gender: null, role: "logistics" },
  ];
};

/** A speaker of member 2's, where the call stands; `can`: a word of availability is written. */
const mine = (w: Week, name: string, status: Approach["status"], opts: { can?: boolean; vetted?: Speaker["vetted"]; owner?: number | null } = {}) => {
  const s = addSpeaker(w, "f", name);
  if (opts.vetted) s.vetted = opts.vetted;
  const a = Object.assign(addApproach(w, s, status), { owner_member_id: opts.owner === undefined ? 2 : opts.owner });
  if (opts.can) w.slotAvailability.push({ id: w.slotAvailability.length + 1, speaker_id: s.id, day: 0, row_id: 4, kind: "can", note: null, updated_by: null });
  return { s, a };
};

/** A closed lesson of a new speaker of member 2's, on `day` at 08:30. */
const closed = (w: Week, name: string, day: 0 | 1 | 2 | 3 | 4, stage: Partial<Lesson> = {}, start = 510) => {
  const { s } = mine(w, name, "positive");
  return closeWith(w, addLesson(w, day, start, start + 90, stage), s);
};

const sent = { confirm_sent_at: "2026-11-10T10:00:00Z", confirm_sent_by: 2 };
const whole = { ...sent, self_intro: true, sources_kind: "none" as const };

const rowsOf = (w: Week, member = 2): MineRow[] => teamBoard(w).owners.find((o) => o.id === member)?.rows ?? [];
const rowOf = (w: Week, name: string) => pipeRow(w, rowsOf(w).find((r) => r.speaker.name === name)!);

describe("a row's side: my turn, or waiting — and on whom", () => {
  const w = emptyWeek();
  team(w);
  mine(w, "להתקשר", "claimed");
  mine(w, "לא ענתה", "no_answer");
  mine(w, "שוחחנו", "approached", { can: true });
  mine(w, "הסכימה", "positive", { can: true, vetted: "pending" });
  mine(w, "נדחתה", "positive", { can: true, vetted: "rejected" });
  mine(w, "לסגור", "positive", { can: true });
  mine(w, "סירבה", "declined");
  closed(w, "תשלום ממתין", 0, { pay_amount: 200, approval: "pending" });
  closed(w, "תשלום נדחה", 0, { pay_amount: 200, approval: "rejected" }, 600);
  closed(w, "השתנה", 1, { ...sent, needs_reconfirm: true });
  closed(w, "סיכום", 1, { pay_amount: 200, approval: "approved" }, 600);
  closed(w, "מלווה", 2, { ...sent });
  closed(w, "מקורות", 2, { ...sent, self_intro: true }, 600);
  closed(w, "הכול", 3, whole);

  const expected: [string, MineGroup, Side, QueueStep | null, WaitOn | null, string][] = [
    ["להתקשר", "to_call", "mine", "call", null, "/speakers/ID#call"],
    ["לא ענתה", "retry", "mine", "retry", null, "/speakers/ID#call"],
    ["שוחחנו", "awaiting", "waiting", null, "speaker", "/speakers/ID#call"],
    ["הסכימה", "agreed", "waiting", null, "staff", "/speakers/ID"],
    ["נדחתה", "agreed", "waiting", null, "staff", "/speakers/ID"],
    ["לסגור", "to_schedule", "mine", "schedule", null, "/speakers/ID#placement"],
    ["סירבה", "declined", "declined", null, null, "/speakers/ID"],
    ["תשלום ממתין", "payment", "waiting", null, "logistics", "/lesson/ID?step=pay"],
    ["תשלום נדחה", "payment", "mine", "pay_refused", null, "/lesson/ID?step=pay"],
    ["השתנה", "reconfirm", "mine", "reconfirm", null, "/lesson/ID?step=msg"],
    ["סיכום", "send", "mine", "send", null, "/lesson/ID?step=msg"],
    ["מלווה", "escort", "mine", "escort", null, "/lesson/ID?step=escort"],
    ["מקורות", "sources", "waiting", null, "speaker", "/lesson/ID?step=sources"],
    ["הכול", "closed", "closed", null, null, "/lesson/ID"],
  ];

  it.each(expected)("%s: %s → %s", (name, group, side, step, on, to) => {
    const r = rowOf(w, name);
    expect([r.group, r.side, r.step, r.waitOn]).toEqual([group, side, step, on]);
    expect(r.to).toBe(to.replace("ID", String(r.lesson?.id ?? r.speaker.id)));
  });

  it("every group a row can be in is covered here, and has one side", () => {
    const seen = new Set(rowsOf(w).map((r) => r.group));
    expect([...seen].sort()).toEqual(MINE_GROUPS.map((g) => g.group).filter((g) => g !== "offered").sort());
  });

  it("the reason is the step's own words, or what the row waits for — a speaker's in the speaker's gender", () => {
    expect(rowOf(w, "להתקשר").reason).toBe("להתקשר");
    expect(rowOf(w, "שוחחנו").reason).toBe("מחכים לתשובה");
    expect(rowOf(w, "מקורות").reason).toBe("חסרים מקורות");
    expect(rowOf(w, "הסכימה").reason).toBe("הסכימה, ממתינה לאישור");
    expect(rowOf(w, "נדחתה").reason).toBe("הסכימה, לא אושרה על ידי המדריך/ה");
    expect(rowOf(w, "תשלום ממתין").reason).toBe("התשלום ממתין להחלטה");
    expect(rowOf(w, "תשלום נדחה").reason).toBe("התשלום לא אושר: לעדכן את הבקשה");
    expect(rowOf(w, "הכול").reason).toBe("נסגר");
  });

  it("«לסגור שעה» leads to the first cell the speaker is pitched in, at «סגירה»", () => {
    const a = w.approaches.find((x) => x.speaker_id === rowOf(w, "לסגור").speaker.id)!;
    const later = addLesson(w, 4, 870, 960);
    const sooner = addLesson(w, 3, 870, 960);
    pitch(w, later, a, "candidate");
    pitch(w, sooner, a, "candidate");
    const r = rowOf(w, "לסגור");
    expect([r.target, r.to]).toEqual(["close", `/lesson/${sooner.id}?step=close`]);
  });

  it("the home: «התור שלי» in working order, «מחכה לאחרים» by whom, «נסגר» and «סירבו» apart — every row once", () => {
    const home = traineeHome(w, rowsOf(w));
    expect(home.queue.map((q) => [q.step, q.rows.map((r) => r.speaker.name)])).toEqual([
      ["call", ["להתקשר"]],
      ["retry", ["לא ענתה"]],
      ["schedule", ["לסגור"]],
      ["pay_refused", ["תשלום נדחה"]],
      ["reconfirm", ["השתנה"]],
      ["send", ["סיכום"]],
      ["escort", ["מלווה"]],
    ]);
    expect(home.waiting.map((x) => [x.on, x.rows.map((r) => r.speaker.name).sort((a, b) => a.localeCompare(b, "he"))])).toEqual([
      ["speaker", ["מקורות", "שוחחנו"]],
      ["staff", ["הסכימה", "נדחתה"]],
      ["logistics", ["תשלום ממתין"]],
    ]);
    expect(home.closed.map((r) => r.speaker.name)).toEqual(["הכול"]);
    expect(home.declined.map((r) => r.speaker.name)).toEqual(["סירבה"]);
    const placed = [...home.queue.flatMap((q) => q.rows), ...home.waiting.flatMap((x) => x.rows), ...home.closed, ...home.declined];
    expect(placed).toHaveLength(home.rows.length);
    expect(new Set(placed.map((r) => r.key)).size).toBe(home.rows.length);
    // the working order is the queue's own, and whom we wait for is said for each
    expect(QUEUE.map((q) => q.step)).toEqual(["call", "retry", "availability", "schedule", "pay_refused", "pay_ask", "reconfirm", "send", "escort", "reader", "print_file"]);
    expect(WAIT_ON.map((x) => x.label)).toEqual(["מחכים למרצה", "מחכים לצוות", "מחכים ללוגיסטיקה"]);
  });
});

describe("«לעדכן זמינות»", () => {
  it("we talked or they agreed, no closed lesson, not a word of availability: the next step — and gone with the first word", () => {
    const w = emptyWeek();
    team(w);
    const talked = mine(w, "שוחחנו", "approached");
    const agreed = mine(w, "הסכימה", "positive");
    const waits = mine(w, "ממתינה", "positive", { vetted: "pending" });
    mine(w, "לפני", "claimed");
    mine(w, "לא ענתה", "no_answer");
    mine(w, "סירבה", "declined");
    for (const name of ["שוחחנו", "הסכימה", "ממתינה"]) {
      const r = rowOf(w, name);
      expect([name, r.side, r.step, r.reason, r.target, r.to]).toEqual([name, "mine", "availability", "לעדכן זמינות", "availability", `/speakers/${r.speaker.id}#availability`]);
      expect(needsAvailability(w, r)).toBe(true);
    }
    // before the call, and after a refusal: nothing to ask yet, or any more
    expect(rowOf(w, "לפני").step).toBe("call");
    expect(rowOf(w, "לא ענתה").step).toBe("retry");
    expect(rowOf(w, "סירבה").side).toBe("declined");

    // «לא» is a word too: any row ends it, and each falls back to its group
    w.slotAvailability.push({ id: 1, speaker_id: talked.s.id, day: 2, row_id: 4, kind: "cannot", note: null, updated_by: null });
    w.slotAvailability.push({ id: 2, speaker_id: agreed.s.id, day: 2, row_id: 4, kind: "can", note: null, updated_by: null });
    w.slotAvailability.push({ id: 3, speaker_id: waits.s.id, day: 2, row_id: 4, kind: "can", note: null, updated_by: null });
    expect([rowOf(w, "שוחחנו").side, rowOf(w, "שוחחנו").waitOn]).toEqual(["waiting", "speaker"]);
    expect([rowOf(w, "הסכימה").side, rowOf(w, "הסכימה").step]).toEqual(["mine", "schedule"]);
    expect([rowOf(w, "ממתינה").side, rowOf(w, "ממתינה").waitOn]).toEqual(["waiting", "staff"]);
  });

  it("never for a speaker who already teaches a closed lesson", () => {
    const w = emptyWeek();
    team(w);
    closed(w, "מלמדת", 0);
    const r = rowOf(w, "מלמדת");
    expect(needsAvailability(w, r)).toBe(false);
    expect(r.step).not.toBe("availability");
  });
});

describe("«לקבוע תשלום והסעה»", () => {
  it("a closed lesson with nothing asked, before the summary message: the pay step first — anything asked, or the message sent, ends it", () => {
    const w = emptyWeek();
    team(w);
    const l = closed(w, "נסגרה", 0);
    let r = rowOf(w, "נסגרה");
    expect([r.group, r.step, r.to, paymentUnasked(r)]).toEqual(["send", "pay_ask", `/lesson/${l.id}?step=pay`, true]);
    expect(r.strip.find((s) => s.key === "pay")!.state).toBe("now");

    l.pay_none = true; // v30: «בלי תשלום» saved, no transport: the step is done, the message is next
    r = rowOf(w, "נסגרה");
    expect([r.step, paymentUnasked(r), r.strip.find((s) => s.key === "pay")!.state]).toEqual(["send", false, "done"]);
    l.pay_none = false;

    l.transport = "one_way"; // a transport asked: the message is next, and the transport's wait is said beside it
    r = rowOf(w, "נסגרה");
    expect([r.step, r.to, r.transportWait]).toEqual(["send", `/lesson/${l.id}?step=msg`, true]);

    Object.assign(l, { transport: "none", pay_amount: 150, approval: "approved" });
    expect(rowOf(w, "נסגרה").step).toBe("send");

    Object.assign(l, { pay_amount: null, approval: "none", ...sent }); // a volunteer, told so
    r = rowOf(w, "נסגרה");
    expect([r.group, r.step]).toEqual(["escort", "escort"]);
  });
});

describe("a transport logistics have not arranged", () => {
  it("holds none of my steps: said beside the lesson's own next step; with nothing of mine left, it is what the row waits for", () => {
    const w = emptyWeek();
    team(w);
    const mid = closed(w, "באמצע", 0, { ...sent, transport: "round_trip" });
    const done = closed(w, "בסוף", 1, { ...whole, transport: "one_way" });
    const arranged = closed(w, "סודרה", 2, { ...whole, transport: "one_way", transport_arranged: true });
    expect([rowOf(w, "באמצע").side, rowOf(w, "באמצע").step, rowOf(w, "באמצע").transportWait]).toEqual(["mine", "escort", true]);
    const r = rowOf(w, "בסוף");
    expect([r.side, r.waitOn, r.reason, r.to, r.transportWait]).toEqual(["waiting", "logistics", TRANSPORT_WAIT, `/lesson/${done.id}?step=pay`, false]);
    expect([rowOf(w, "סודרה").side, rowOf(w, "סודרה").transportWait, rowOf(w, "סודרה").to]).toEqual(["closed", false, `/lesson/${arranged.id}`]);
    expect(mid.transport).toBe("round_trip");
  });
});

describe("the stage strip", () => {
  const states = (w: Week, name: string) => rowOf(w, name).strip.map((s) => s.state);
  it("five stages, each with a state in words — before a lesson from the call, after it from the lesson's stages", () => {
    const w = emptyWeek();
    team(w);
    mine(w, "לפני", "claimed");
    mine(w, "שוחחנו", "approached");
    mine(w, "ענתה", "approached", { can: true });
    mine(w, "ממתינה", "positive", { can: true, vetted: "pending" });
    mine(w, "לסגור", "positive", { can: true });
    mine(w, "סירבה", "declined");
    closed(w, "נסגרה", 0);
    closed(w, "ממתין", 1, { pay_amount: 100, approval: "pending" });
    closed(w, "נדחה", 2, { pay_amount: 100, approval: "rejected" });
    closed(w, "לשלוח", 3, { pay_amount: 100, approval: "approved" });
    closed(w, "הכול", 4, whole);
    expect(rowOf(w, "לפני").strip.map((s) => s.label)).toEqual(["שיחה", "זמינות", "שיבוץ", "תשלום והסעה", "סיכום"]);
    expect(STRIP.map((s) => s.key)).toEqual(["call", "availability", "placement", "pay", "summary"]);
    expect(states(w, "לפני")).toEqual(["now", "todo", "todo", "todo", "todo"]);
    expect(states(w, "שוחחנו")).toEqual(["waiting", "now", "todo", "todo", "todo"]);
    expect(states(w, "ענתה")).toEqual(["waiting", "done", "todo", "todo", "todo"]);
    expect(states(w, "ממתינה")).toEqual(["done", "done", "waiting", "todo", "todo"]);
    expect(states(w, "לסגור")).toEqual(["done", "done", "now", "todo", "todo"]);
    expect(states(w, "סירבה")).toEqual(["done", "na", "na", "na", "na"]);
    expect(states(w, "נסגרה")).toEqual(["done", "done", "done", "now", "todo"]);
    expect(states(w, "ממתין")).toEqual(["done", "done", "done", "waiting", "waiting"]);
    expect(states(w, "נדחה")).toEqual(["done", "done", "done", "now", "waiting"]);
    expect(states(w, "לשלוח")).toEqual(["done", "done", "done", "done", "now"]);
    expect(states(w, "הכול")).toEqual(["done", "done", "done", "na", "done"]);
  });
});

describe("the coarse stages and the address's `stage=`", () => {
  it("every group but «סירבו» and «הוצעו לי» is in exactly one coarse stage", () => {
    for (const { group } of MINE_GROUPS) {
      const inStages = COARSE.filter((c) => c.groups.includes(group)).map((c) => c.key);
      expect(inStages).toHaveLength(group === "declined" || group === "offered" ? 0 : 1);
      expect(coarseOf(group)).toBe(inStages[0] ?? null);
    }
    expect(coarseCounts([{ group: "to_call" }, { group: "awaiting" }, { group: "agreed" }, { group: "send" }, { group: "closed" }, { group: "declined" }])).toEqual({ call: 2, place: 1, after: 1, closed: 1 });
  });

  it("`stage=` takes every group of a team row and every coarse stage — and nothing else", () => {
    const wanted = [...COARSE.map((c) => c.key), ...MINE_GROUPS.map((g) => g.group).filter((g) => g !== "offered")];
    expect([...STAGE_FILTERS].sort()).toEqual([...new Set(wanted)].sort());
    expect(stageMatches("retry", "retry")).toBe(true);
    expect(stageMatches("retry", "call")).toBe(true);
    expect(stageMatches("retry", "place")).toBe(false);
    expect(stageMatches("closed", "closed")).toBe(true);
    expect(stageLabel("call")).toBe("שיחה");
    expect(stageLabel("to_schedule")).toBe("לסגור שעה");
    expect(stageLabel("closed")).toBe("נסגר");
  });
});

describe("«תמונת מצב»", () => {
  const build = () => {
    const w = emptyWeek();
    team(w);
    mine(w, "א", "claimed");
    mine(w, "ב", "approached", { can: true });
    mine(w, "ג", "positive", { can: true, owner: 3 });
    mine(w, "ד", "declined", { owner: 3 });
    mine(w, "ה", "no_answer", { owner: null }); // sent back to the pool mid-way: nobody handles them
    mine(w, "ו", "positive", { can: true, vetted: "pending", owner: 1 });
    closed(w, "ז", 0, { pay_amount: 100, approval: "pending" });
    closed(w, "ח", 0, whole, 600);
    const gone = mine(w, "פרשה", "claimed");
    gone.s.retired = true;
    return w;
  };

  it("the funnel: every group in the order of the work, the counts adding up to the team's rows, each a link to its list", () => {
    const w = build();
    const board = teamBoard(w);
    const f = funnel(board);
    expect(f.map((x) => x.group)).toEqual(MINE_GROUPS.map((g) => g.group).filter((g) => g !== "offered"));
    expect(Object.fromEntries(f.filter((x) => x.count > 0).map((x) => [x.group, x.count]))).toEqual({ to_call: 1, retry: 1, awaiting: 1, agreed: 1, to_schedule: 1, payment: 1, closed: 1, declined: 1 });
    const rows = [...board.owners.flatMap((o) => o.rows), ...board.unowned].filter((r) => !r.speaker.retired);
    expect(f.reduce((n, x) => n + x.count, 0)).toBe(rows.length);
    expect(f.find((x) => x.group === "to_call")!.to).toBe("/speakers?view=team&stage=to_call");
  });

  it("per handler: the team's order, four coarse stages, a link to their block — who declined is in none", () => {
    const w = build();
    const rows = handlerCounts(teamBoard(w));
    expect(rows.map((r) => [r.id, r.counts, r.total, r.to])).toEqual([
      [1, { call: 0, place: 1, after: 0, closed: 0 }, 1, "/speakers?view=team#team-1"],
      [2, { call: 2, place: 0, after: 1, closed: 1 }, 4, "/speakers?view=team#team-2"],
      [3, { call: 0, place: 1, after: 0, closed: 0 }, 1, "/speakers?view=team#team-3"],
    ]);
  });

  it("per day: slots closed, with a live candidate, open — the grid's own count — and the closed lessons' balance", () => {
    const w = build();
    const a = w.approaches.find((x) => x.status === "positive" && x.owner_member_id === 3)!;
    pitch(w, addLesson(w, 0, 870, 960), a, "candidate"); // a draft with a candidate
    addLesson(w, 0, 960, 1050); // a bare draft: still open
    const model = buildModel(w);
    const days = dayCoverage(model);
    expect(days.map((d) => d.day)).toEqual([0, 1, 2, 3, 4]);
    const sunday = days[0];
    expect([sunday.closed, sunday.candidate]).toEqual([2, 1]);
    // open: the grid's free cells and the bare draft — never a number of our own
    expect(sunday.open).toBe(model.days[0].free.length + 1);
    expect(sunday.total).toBe(sunday.closed + sunday.candidate + sunday.open);
    expect([sunday.women, sunday.men, sunday.unbalanced, sunday.to]).toEqual([2, 0, true, "/day/0"]);
    expect([days[1].closed, days[1].candidate, days[1].unbalanced, days[1].to]).toEqual([0, 0, false, "/day/1"]);
    expect(weekCoverage(days)).toEqual({ closed: 2, total: days.reduce((n, d) => n + d.total, 0) });
  });

  it("«מחכה לי»: the vetting for a global admin, the payments for who decides them, nobody's speakers for all — none at 0", () => {
    const w = build();
    w.edition.kind = "real";
    const board = teamBoard(w);
    const admin = { global: true, isAdmin: true, role: "admin" as const, editionRole: null };
    const editionAdmin = { global: false, isAdmin: true, role: "admin" as const, editionRole: "admin" as const };
    expect(waitingForMe(w, board, admin).map((i) => [i.key, i.count, i.to])).toEqual([
      ["vetting", 1, "/approvals"],
      ["payments", 1, "/approvals"],
      ["unowned", 1, "/speakers?view=team#team-none"],
    ]);
    // an edition's admin vets nobody and decides no payment (decide_payments): only what nobody handles
    expect(waitingForMe(w, board, editionAdmin).map((i) => i.key)).toEqual(["unowned"]);
    w.approaches.find((x) => x.owner_member_id == null)!.owner_member_id = 2;
    expect(waitingForMe(w, teamBoard(w), editionAdmin)).toEqual([]);
  });
});

describe("the review of «הבית לפי מרצים — שלב א»", () => {
  const strip = (w: Week, name: string) => rowOf(w, name).strip.map((x) => x.state);
  const WORD = "application/vnd.openxmlformats-officedocument.wordprocessingml.document";
  let fileId = 0;
  /** A file of a lesson, by the speaker who brought it. */
  const file = (w: Week, l: Lesson, speakerId: number, patch: Partial<SourceFile> = {}) => {
    const f: SourceFile = {
      id: ++fileId, lesson_id: l.id, cover: false, speaker_id: speakerId, fallen_id: null, storage_path: `1/x/${fileId}.pdf`, display_name: `${fileId}.pdf`, mime: "application/pdf",
      size_bytes: 10, page_count: 2, uploaded_by: 2, uploaded_at: "2026-11-02T10:00:00Z", ...patch,
    };
    w.sourceFiles.push(f);
    return f;
  };
  const leadOf = (w: Week, l: Lesson) => w.lessonSpeakers.find((x) => x.lesson_id === l.id && x.role === "lead")!.speaker_id;

  it("M1: a speaker already proposed in a slot is not asked for availability first — «לשבץ ולסגור שעה» leads to that slot", () => {
    const w = emptyWeek();
    team(w);
    const ready = mine(w, "מוצעת", "positive"); // agreed, approved, not a word of availability
    const draft = addLesson(w, 2, 870, 960);
    const p = pitch(w, draft, ready.a, "candidate");
    const talked = mine(w, "שוחחנו", "approached");
    pitch(w, addLesson(w, 3, 870, 960), talked.a, "candidate");

    let r = rowOf(w, "מוצעת");
    expect([r.side, r.step, r.target, r.to]).toEqual(["mine", "schedule", "close", `/lesson/${draft.id}?step=close`]);
    expect(needsAvailability(w, r)).toBe(false);
    // the slot she is proposed in says when she can: the strip's availability is known
    expect(strip(w, "מוצעת")).toEqual(["done", "done", "now", "todo", "todo"]);
    r = rowOf(w, "שוחחנו");
    expect([r.side, r.step, r.waitOn]).toEqual(["waiting", null, "speaker"]);
    expect(strip(w, "שוחחנו")).toEqual(["waiting", "done", "todo", "todo", "todo"]);

    // the proposal withdrawn: nothing to place her by again
    p.state = "withdrawn";
    r = rowOf(w, "מוצעת");
    expect([r.step, needsAvailability(w, r)]).toEqual(["availability", true]);
  });

  it("M2: a speaker the instructor refused is never my turn — with or without availability: «מחכים לצוות», saying so", () => {
    const w = emptyWeek();
    team(w);
    mine(w, "נדחתה", "positive", { vetted: "rejected" });
    mine(w, "נדחתה וזמינה", "positive", { vetted: "rejected", can: true });
    for (const name of ["נדחתה", "נדחתה וזמינה"]) {
      const r = rowOf(w, name);
      expect([name, r.side, r.step, r.waitOn, r.reason]).toEqual([name, "waiting", null, "staff", "הסכימה, לא אושרה על ידי המדריך/ה"]);
      expect(needsAvailability(w, r)).toBe(false);
      expect(r.strip.some((x) => x.state === "now"), name).toBe(false);
    }
    const home = traineeHome(w, rowsOf(w));
    expect(home.queue).toEqual([]);
    expect(home.waiting.map((x) => [x.on, x.rows.length])).toEqual([["staff", 2]]);
  });

  it("M3: «חסרים מקורות» waits for the speaker only while they were not received; marked for the reader with nothing to print is mine — in the lesson page's words", () => {
    const w = emptyWeek();
    team(w);
    const marked = { ...sent, self_intro: true, sources_kind: "sheet" as const, in_reader: true };
    closed(w, "טרם התקבלו", 0, { ...sent, self_intro: true });
    const none = closed(w, "בלי קובץ", 1, marked);
    const word = closed(w, "וורד", 2, marked);
    const unread = closed(w, "לא נקרא", 3, marked);
    const fine = closed(w, "במקראה", 4, marked);
    file(w, word, leadOf(w, word), { mime: WORD, page_count: null });
    file(w, unread, leadOf(w, unread), { page_count: null });
    file(w, fine, leadOf(w, fine));

    let r = rowOf(w, "טרם התקבלו");
    expect([r.group, r.side, r.step, r.waitOn, r.reason]).toEqual(["sources", "waiting", null, "speaker", "חסרים מקורות"]);
    for (const [name, l, detail] of [["בלי קובץ", none, "חסר קובץ"], ["וורד", word, "צריך PDF"], ["לא נקרא", unread, "צריך קובץ אחר"]] as const) {
      r = rowOf(w, name);
      expect([name, r.group, r.side, r.step, r.waitOn, r.detail, r.to]).toEqual([name, "sources", "mine", "reader", null, detail, `/lesson/${l.id}?step=sources`]);
    }
    expect(rowOf(w, "במקראה").side).toBe("closed");
    const home = traineeHome(w, rowsOf(w));
    expect(home.queue.map((q) => [q.step, q.label, q.rows.length])).toEqual([["reader", "מקראה", 3]]);
    expect(home.waiting.map((x) => [x.on, x.rows.map((y) => y.speaker.name)])).toEqual([["speaker", ["טרם התקבלו"]]]);
  });

  it("M4: a lesson to print with no file of its speaker's is the handler's — never «נסגר»; the rule is the prints page's own (printRows)", () => {
    const w = emptyWeek();
    team(w);
    const whole = { ...sent, self_intro: true, sources_kind: "sheet" as const };
    const before = closed(w, "מראש", 0, { ...whole, print_when: "before" });
    const sameDay = closed(w, "באותו יום", 1, { ...whole, print_when: "same_day", transport: "one_way" });
    const printed = closed(w, "יש קובץ", 2, { ...whole, print_when: "before" });
    const others = closed(w, "קבצים של אחרים", 3, { ...whole, print_when: "before" });
    closed(w, "לא מדפיסים", 4, whole);
    file(w, printed, leadOf(w, printed));
    file(w, others, 424242); // a previous speaker's
    file(w, others, leadOf(w, others), { kind: "presentation" }); // shown in the room, never printed

    let r = rowOf(w, "מראש");
    expect([r.group, r.side, r.step, r.reason, r.detail, r.to]).toEqual(["closed", "mine", "print_file", "חסר קובץ להדפסה", "להדפיס מראש", `/lesson/${before.id}?step=sources`]);
    // a transport logistics have not arranged is still said beside it
    r = rowOf(w, "באותו יום");
    expect([r.side, r.step, r.detail, r.to, r.transportWait]).toEqual(["mine", "print_file", "להדפיס באותו יום", `/lesson/${sameDay.id}?step=sources`, true]);
    expect(rowOf(w, "קבצים של אחרים").step).toBe("print_file");
    expect([rowOf(w, "יש קובץ").side, rowOf(w, "לא מדפיסים").side]).toEqual(["closed", "closed"]);

    // the same lessons the logistics' «הדפסות» counts as «בלי קבצים» — every one of them is in its handler's queue
    const missing = printRows(w).filter((x) => x.files.length === 0).map((x) => x.lesson.id).sort();
    const home = traineeHome(w, rowsOf(w));
    expect(home.queue.map((q) => q.step)).toEqual(["print_file"]);
    expect(home.queue[0].rows.map((x) => x.lesson!.id).sort()).toEqual(missing);
    expect(home.closed.map((x) => x.speaker.name).sort((a, b) => a.localeCompare(b, "he"))).toEqual(["יש קובץ", "לא מדפיסים"]);
  });

  it("L1: a retired speaker's rows are not in the home — as «כל הצוות» and the funnel leave them out, so the status numbers are their links' lists", () => {
    const w = emptyWeek();
    team(w);
    mine(w, "פעילה", "claimed");
    const gone = mine(w, "פרשה", "claimed");
    gone.s.retired = true;
    const home = traineeHome(w, rowsOf(w));
    expect(home.rows.map((r) => r.speaker.name)).toEqual(["פעילה"]);
    expect(home.queue.map((q) => q.rows.map((r) => r.speaker.name))).toEqual([["פעילה"]]);
    expect(coarseCounts(home.rows).call).toBe(handlerCounts(teamBoard(w)).find((h) => h.id === 2)!.counts.call);
  });

  it("L2: «בלי אחראי/ת» counts speakers in process — never one who declined", () => {
    const w = emptyWeek();
    team(w);
    mine(w, "בתהליך", "approached", { owner: null });
    mine(w, "סירבה", "declined", { owner: null });
    const admin = { global: true, isAdmin: true, role: "admin" as const, editionRole: null };
    expect(waitingForMe(w, teamBoard(w), admin).map((i) => [i.key, i.count])).toEqual([["unowned", 1]]);
    w.approaches.find((a) => a.status === "approached")!.owner_member_id = 2;
    expect(waitingForMe(w, teamBoard(w), admin)).toEqual([]);
  });
});

describe("empty data", () => {
  it("a week with nobody in it: an empty home, a funnel of zeros, five days with nothing closed, no handler rows, nothing waiting", () => {
    const w = emptyWeek();
    team(w);
    const board = teamBoard(w);
    expect(traineeHome(w, rowsOf(w))).toEqual({ rows: [], due: [], queue: [], waiting: [], closed: [], declined: [] });
    expect(funnel(board).every((x) => x.count === 0)).toBe(true);
    expect(handlerCounts(board).map((r) => r.total)).toEqual([0, 0, 0]);
    const days = dayCoverage(buildModel(w));
    expect(days.every((d) => d.closed === 0 && d.candidate === 0 && d.total === d.open && !d.unbalanced)).toBe(true);
    expect(weekCoverage(days).closed).toBe(0);
    expect(waitingForMe(w, board, { global: true, isAdmin: true, role: "admin", editionRole: null })).toEqual([]);
    // no team at all (a week before anyone was added): nothing to list, nothing thrown
    w.team = [];
    expect(handlerCounts(teamBoard(w))).toEqual([]);
    expect(traineeHome(w, [])).toEqual({ rows: [], due: [], queue: [], waiting: [], closed: [], declined: [] });
  });
});

describe("v26 — «לחזור ב-», «תקוע», and the handlers' flags", () => {
  // 10:00 in Israel on 16.12.2026 (UTC+2)
  const NOW = "2026-12-16T08:00:00.000Z";
  const ago = (days: number) => new Date(Date.parse(NOW) - days * 86_400_000).toISOString();

  it("followUpOf against Israel's today: today, late, later — none without a date; just after midnight in Israel is already the next day", () => {
    expect(followUpOf({ follow_up_on: "2026-12-16" }, NOW)).toBe("today");
    expect(followUpOf({ follow_up_on: "2026-12-15" }, NOW)).toBe("late");
    expect(followUpOf({ follow_up_on: "2026-12-17" }, NOW)).toBe("later");
    expect(followUpOf({ follow_up_on: null }, NOW)).toBeNull();
    expect(followUpOf({ follow_up_on: "2026-12-17" }, "2026-12-16T22:30:00.000Z")).toBe("today"); // 00:30 in Israel
    expect(followUpText({ follow_up_on: "2026-12-15" }, NOW)).toBe("לחזור ב-15.12 (באיחור)");
    expect(followUpText({ follow_up_on: "2026-12-16" }, NOW)).toBe("לחזור היום");
  });

  it("staleFor: whole days since the last touch, from N on (the «הצעה» of 7 while unset); unknown is never stale", () => {
    expect(staleFor({ touched_at: ago(7) }, NOW, STALE_DAYS)).toBe(7);
    expect(staleFor({ touched_at: ago(6.9) }, NOW, STALE_DAYS)).toBeNull();
    expect(staleFor({ touched_at: ago(3) }, NOW, 3)).toBe(3);
    expect(staleFor({}, NOW, 1)).toBeNull();
    expect(staleDaysOf({})).toBe(7);
    expect(staleDaysOf({ stale_days: 10 })).toBe(10);
    expect(staleText(1)).toBe("תקוע — יום אחד בלי תזוזה");
  });

  it("the home: «להיום» and «באיחור» at the top of the queue, out of their own steps and of «מחכה לאחרים»; a closed or declined row is never due or stale", () => {
    const w = emptyWeek();
    team(w);
    Object.assign(mine(w, "להתקשר היום", "claimed").a, { follow_up_on: "2026-12-16", touched_at: ago(1) });
    Object.assign(mine(w, "מחכים באיחור", "approached", { can: true }).a, { follow_up_on: "2026-12-10", touched_at: ago(1) });
    Object.assign(mine(w, "תקוע", "positive", { can: true }).a, { touched_at: ago(9) });
    Object.assign(mine(w, "סירב", "declined").a, { follow_up_on: "2026-12-10", touched_at: ago(30) });
    const l = closed(w, "נסגר", 1, whole);
    Object.assign(w.approaches.find((a) => a.speaker_id === w.lessonSpeakers.find((x) => x.lesson_id === l.id)!.speaker_id)!, { follow_up_on: "2026-12-01", touched_at: ago(30) });
    const home = traineeHome(w, rowsOf(w), NOW);
    expect(home.due.map((d) => [d.key, d.rows.map((r) => r.speaker.name)])).toEqual([
      ["today", ["להתקשר היום"]],
      ["late", ["מחכים באיחור"]],
    ]);
    expect(home.queue.flatMap((q) => q.rows.map((r) => r.speaker.name))).toEqual(["תקוע"]);
    expect(home.waiting).toEqual([]);
    expect(home.rows.filter((r) => r.stale != null).map((r) => [r.speaker.name, r.stale])).toEqual([["תקוע", 9]]);
    expect(home.rows.find((r) => r.speaker.name === "סירב")).toMatchObject({ followUp: null, stale: null });
    expect(home.rows.find((r) => r.speaker.name === "נסגר")).toMatchObject({ side: "closed", followUp: null, stale: null });
  });

  it("per handler: the recommendations suggested to them and not taken, the late and the stale — each a speaker once, each with its list", () => {
    const w = emptyWeek();
    team(w);
    Object.assign(mine(w, "באיחור", "claimed").a, { follow_up_on: "2026-12-01", touched_at: ago(10) });
    Object.assign(mine(w, "תקוע של ב", "claimed", { owner: 3 }).a, { touched_at: ago(10) });
    const free = addSpeaker(w, "m", "פנוי");
    const taken = addSpeaker(w, "m", "נלקח");
    Object.assign(addApproach(w, taken, "claimed"), { owner_member_id: 3 });
    w.recommendations = [
      { id: 1, speaker_id: free.id, priority: "high", note: null, suggested_to: 2, created_by: 1, created_at: NOW },
      { id: 2, speaker_id: taken.id, priority: "normal", note: null, suggested_to: 2, created_by: 1, created_at: NOW },
    ];
    const counts = handlerCounts(teamBoard(w), w, NOW);
    const of = (id: number) => counts.find((c) => c.id === id)!;
    expect([of(2).suggested.count, of(2).late.count, of(2).stale.count]).toEqual([1, 1, 1]);
    expect([of(3).suggested.count, of(3).late.count, of(3).stale.count]).toEqual([0, 0, 1]);
    expect(of(2).suggested.to).toBe("/speakers?view=recommended&to=2&open=1");
    expect(of(2).late.to).toBe("/speakers?view=team&flag=late#team-2");
    expect(of(3).stale.to).toBe("/speakers?view=team&flag=stale#team-3");
    // without the week and a clock: no flags
    expect(handlerCounts(teamBoard(w)).map((c) => c.late.count + c.stale.count + c.suggested.count)).toEqual(counts.map(() => 0));
  });
});
