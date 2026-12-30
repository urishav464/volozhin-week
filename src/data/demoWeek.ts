// The demo edition: synthetic people only («מרצה 07»), no dates (TBD), and every
// shape last year's grid had — a parallel pair, a 60+30 split, an all-night
// merge, memorial slots — so the decision gate exercises them all. The pool's
// demo (milestone 2) adds a speaker for every group of «מרצים ← שלי», a hand-over
// waiting for the demo user, a few contacts made of placeholder words (never
// a number or address that could be someone's) and a past edition's lessons.
// v14 adds a speaker who agreed and waits for the instructor's approval (the
// «אישורים» badge), and availability per slot in place of parts of a day.
// Milestone 3 adds a lesson in every stage: payment asked, approved (and paid),
// rejected; a volunteer; a message sent, and one sent and then moved; escorts
// from a synthetic roster (two lessons close together for one of them); every
// kind of sources; transport details made of placeholder words — and, for the
// demo user, a closed lesson in every group of «שלי». No message template
// and no duty phrases: those are the instructor's wording, never ours.
// Milestone 5ב-2 adds memorial times: nine synthetic fallen («חלל/ה לדוגמה 1»
// … 9 — the real names are entered by the instructor, in the app only), three
// plans (one placed on Sunday's slot, with a liaison from the synthetic
// roster), a family's contact made of placeholder words — and no memorial
// policy: that is the staff meeting's.
import { TEMPLATE_2026 } from "../domain/template2026";
import { rotaSlots } from "../domain/rota";
import type { Day } from "../domain/time";
import {
  type Approach, type Category, type ContentGroup, type Gender, LESSON_STAGE_DEFAULTS, type Lesson, type LessonSpeaker, type Pitch, type RosterMember, type SlotAvailability, type SourceFile,
  type Speaker, type SpeakerContacts, type Week,
} from "../domain/types";
import { addDays, israelDate } from "../domain/israelTime";
import { demoPhotoBytes } from "./demoPhoto";
import type { Sample } from "./demoFiles";
import type { PoolShared, StoredObject, StoredTransport } from "./engine";
import type { Fallen, FallenContacts } from "./memorial";
import type { RotaStaffShift } from "./rota";
import type { MemberRow } from "./settings";
import type { ActivityEntry, HistoryLesson } from "./speakers";
import type { LessonReview, SpeakerReview } from "./reviews";

export const DEMO_CATEGORIES: Category[] = [
  ["תנ\"ך", "#8a5a2b"],
  ["תלמוד, הלכה ומדרש", "#5b4a8b"],
  ["מחשבת ישראל", "#2f6f73"],
  ["חסידות וקבלה", "#7a3e6d"],
  ["פילוסופיה", "#3d5a99"],
  ["ספרות ואמנות", "#a0522d"],
  ["ציונות והיסטוריה", "#5e7a2e"],
  ["חברה ואקטואליה", "#9a6b00"],
  ["מדע ונפש", "#2e7d5b"],
  ["דתות ותרבויות העולם", "#6b6b2e"],
].map(([name, color], i) => ({ id: i + 1, name, color, sort: i + 1, active: true }));

const TITLES: [string | null, Gender][] = [
  ["ד״ר", "m"], ["ד״ר", "f"], ["פרופ׳", "m"], ["פרופ׳", "f"], ["הרב", "m"], ["הרבנית", "f"], [null, "m"], [null, "f"],
];

export function demoWeek(): Week {
  const speakers: Speaker[] = Array.from({ length: 60 }, (_, i) => {
    const [title, gender] = TITLES[i % TITLES.length];
    const n = String(i + 1).padStart(2, "0");
    const cat = DEMO_CATEGORIES[i % DEMO_CATEGORIES.length];
    return {
      id: i + 1,
      title,
      name: `מרצה ${n}`,
      disambiguator: null,
      gender: i === 59 ? null : gender, // one unknown, so the "gender missing" path shows
      affiliation: "מוסד לדוגמה",
      bio_short: `מלמד/ת ${cat.name} (נתון לדוגמה)`,
      topics: [cat.name],
      contact_pref: null,
      vetted: i >= 55 ? "pending" : "approved",
      vetted_by: i >= 55 ? null : 1,
      vetted_note: null,
      retired: false,
      name_key: `מרצה ${n}`,
      version: 1,
    };
  });

  const lessons: Lesson[] = [];
  const lessonSpeakers: LessonSpeaker[] = [];
  const approaches: Approach[] = [];
  const pitches: Pitch[] = [];
  let lessonId = 0;
  let approachId = 0;
  let pitchId = 0;

  const approachOf = (speakerId: number, status: Approach["status"] = "approached", owner = 1 + (speakerId % 4)): Approach => {
    let a = approaches.find((x) => x.speaker_id === speakerId);
    if (!a) {
      a = { id: ++approachId, speaker_id: speakerId, owner_member_id: owner, status, avail_note: null, offered_to: null, version: 1 };
      approaches.push(a);
    }
    return a;
  };

  const lesson = (day: Day, start: number, end: number, extra: Partial<Lesson> = {}): Lesson => {
    const l: Lesson = {
      id: ++lessonId, kind: "lesson", state: "draft", day, start_min: start, end_min: end, room_id: 1,
      title: null, category_id: null, audience: null, teach_min: null, parallel_reason: null, ...LESSON_STAGE_DEFAULTS,
      version: 1, updated_by: null, ...extra,
    };
    lessons.push(l);
    return l;
  };

  const closed = (day: Day, start: number, end: number, speakerId: number, extra: Partial<Lesson> = {}) => {
    const s = speakers[speakerId - 1];
    const cat = DEMO_CATEGORIES.find((c) => c.name === s.topics[0])!;
    const l = lesson(day, start, end, { state: "closed", title: `שיעור לדוגמה ${lessonId + 1}`, category_id: cat.id, ...extra });
    lessonSpeakers.push({ lesson_id: l.id, speaker_id: speakerId, role: "lead" });
    const a = approachOf(speakerId, "positive");
    pitches.push({ id: ++pitchId, lesson_id: l.id, approach_id: a.id, state: "accepted", proposed_by: a.owner_member_id, at: "2026-11-01T10:00:00Z" });
    return l;
  };

  // a draft's pitches are candidates (v14: propose writes nothing else); where the call stands is the approach's status
  const drafted = (day: Day, start: number, end: number, speakerIds: number[]) => {
    const l = lesson(day, start, end);
    for (const id of speakerIds) {
      const a = approachOf(id);
      pitches.push({ id: ++pitchId, lesson_id: l.id, approach_id: a.id, state: "candidate", proposed_by: a.owner_member_id, at: "2026-11-02T10:00:00Z" });
    }
    return l;
  };

  // The stages (milestone 3), synthetic: amounts are example numbers, notes say «לדוגמה».
  const at = (d: number) => `2026-11-${String(d).padStart(2, "0")}T10:00:00Z`;
  const sent = (by: number) => ({ confirm_sent_at: at(10), confirm_sent_by: by });
  const approved = { approval: "approved" as const, approved_by: 1, approved_at: at(8) };

  // Sunday (opens 08:30 in this demo): mostly men so far → the day asks for women.
  // 08:30 is done in every stage; 10:00 and 11:30 share one escort with no break between.
  closed(0, 510, 600, 1, {
    title: "פתיחת השבוע (לדוגמה)", category_id: 3, teach_min: 75,
    pay_amount: 100, transport: "one_way", transport_arranged: true, ...approved, paid_at: at(12), ...sent(2),
    escort_roster_id: 1, sources_kind: "sheet", print_when: "before", sources_note: "דף מקורות (נתון לדוגמה)", in_reader: true,
  });
  closed(0, 600, 690, 3, { ...sent(4), escort_roster_id: 2, sources_kind: "presentation", presentation_url: "https://slides.example/presentation-demo" });
  closed(0, 690, 780, 5, { category_id: 3, escort_roster_id: 2 });
  closed(0, 870, 960, 7);
  drafted(0, 960, 1050, [9, 11]);
  closed(0, 1470, 1560, 2, { self_intro: true, sources_kind: "none" });

  // Monday: a 60+30 split at 14:30, and the all-night merge 00:30–05:00 — three women, three men (balanced).
  closed(1, 510, 600, 4, { pay_amount: 200, transport: "round_trip", approval: "pending" }); // the payment waits for its approval; the transport is requested
  closed(1, 600, 690, 25, { pay_amount: 300, approval: "rejected", approval_note: "נתון לדוגמה: לבדוק שוב את הסכום", approved_by: 1, approved_at: at(9) });
  closed(1, 870, 930, 8, { teach_min: 60, ...sent(1), needs_reconfirm: true }); // moved after the message went out
  closed(1, 930, 960, 27, { teach_min: 30, sources_kind: "sheet_video", print_when: "same_day" });
  closed(1, 1200, 1290, 12, { pay_amount: 200, ...approved }); // approved, not yet paid; the message still to send
  closed(1, 1470, 1740, 29, { title: "סדר לילה לדוגמה (כל הלילה)", teach_min: 270 });

  // Tuesday: a parallel pair at 16:00 in two rooms; back-to-back same category in the morning.
  closed(2, 510, 600, 21, { category_id: 1, sources_kind: "other", sources_note: "ספר שהמרצה מביא/ה (נתון לדוגמה)" });
  closed(2, 600, 690, 31, { category_id: 1 });
  closed(2, 960, 1050, 16, { room_id: 1, escort_roster_id: 3, sources_kind: "sheet_presentation", ...sent(1) }); // the demo user's: all in place
  closed(2, 960, 1050, 17, { room_id: 2, parallel_reason: "דוגמה לשיעורים מקבילים" });
  approachOf(56, "positive", 1); // the demo user's: agreed, not yet approved — closing waits for the instructor (the «אישורים» badge)
  drafted(2, 1200, 1290, [56]);

  // Wednesday: a speaker who declined, placed again (a live pitch: «החזרה לתהליך» puts them «לפני שיחה»), and an empty evening.
  closed(3, 600, 690, 19, { transport: "one_way" }); // v25: a transport alone — requested, logistics' to arrange (no approval)
  closed(3, 690, 780, 20, { escort_roster_id: 4, escort_note: "נתון לדוגמה: להגיע רבע שעה לפני", ...sent(1) }); // sources still to come
  const declined = approachOf(23, "declined");
  pitches.push({ id: ++pitchId, lesson_id: lesson(3, 870, 960).id, approach_id: declined.id, state: "candidate", proposed_by: 2, at: "2026-11-03T10:00:00Z" });

  // Thursday: a shaped-but-empty cell (a draft with no pitch), and the parents' lesson.
  lesson(4, 690, 780);
  closed(4, 1050, 1140, 24, { audience: "שיעור להורים", ...sent(1) }); // no escort yet

  // Memorial slots: placeholders only — names of the fallen are entered by the instructor, never seeded.
  // Both memorial rows hold one, before lunch and after it — the same slot (v13): ten in the week.
  for (const day of [0, 1, 2, 3, 4] as Day[]) lesson(day, 780, 795, { kind: "memorial", title: "זמן זיכרון" });
  for (const day of [0, 1, 2, 3, 4] as Day[]) lesson(day, 855, 870, { kind: "memorial", title: "זמן זיכרון" });
  // Sunday's slot holds the first synthetic fallen's plan; its escort is the family's liaison (synthetic).
  const sundayMemorial = lessons.find((l) => l.kind === "memorial" && l.day === 0)!;
  sundayMemorial.escort_roster_id = 4;

  // «מרצים ← שלי» for the demo user (member 1): one speaker in each group the grid has not filled.
  approachOf(32, "claimed", 1); // להתקשר («לפני שיחה»)
  approachOf(36, "no_answer", 1); // לנסות שוב
  approachOf(28, "positive", 1); // לסגור שעה (agreed, approved)
  approachOf(13, "approached", 2).offered_to = 1; // a hand-over waiting for the demo user's answer
  approachOf(30, "claimed"); // another member's, still to call

  // Availability per slot (v14), by TEMPLATE_2026's row ids: Sunday morning «לא» for speaker 09 (08:30, 10:00, 11:30);
  // Tuesday evening and night «יכול/ה» for speaker 30 (20:00, 22:30, 00:30, 02:00, 03:30). Seeded: nobody wrote them.
  const slotAvailability: SlotAvailability[] = [
    ...[4, 5, 6].map((row_id) => ({ speaker_id: 9, day: 0 as Day, row_id, kind: "cannot" as const, note: "דוגמה: לא בבקרים" })),
    ...[14, 16, 18, 19, 20].map((row_id) => ({ speaker_id: 30, day: 2 as Day, row_id, kind: "can" as const, note: null })),
  ].map((v, i) => ({ id: i + 1, ...v, updated_by: null }));

  return {
    edition: { id: 1, label: "הדגמה", kind: "demo", start_date: null, first_day_from: 510, last_day_until: 1140, status: "planning", settings: { lesson_minutes: 75, row_minutes: 90 } },
    rows: TEMPLATE_2026,
    rooms: [
      { id: 1, name: "בית מדרש", sort: 1, is_default: true },
      { id: 2, name: "כיתת בית מדרש", sort: 2, is_default: false },
      { id: 3, name: "כיתה ג׳", sort: 3, is_default: false },
    ],
    categories: DEMO_CATEGORIES,
    speakers,
    approaches,
    slotAvailability,
    lessons,
    lessonSpeakers,
    pitches,
    team: [
      { id: 1, display_name: "מדריך/ה (הדגמה)", gender: null, role: "admin" },
      { id: 2, display_name: "חניך/ה א׳", gender: null, role: "content" },
      { id: 3, display_name: "חניך/ה ב׳", gender: null, role: "content" },
      { id: 4, display_name: "חניך/ה ג׳", gender: null, role: "content" },
      { id: 5, display_name: "לוגיסטיקה (הדגמה)", gender: null, role: "logistics" },
    ],
    roster: DEMO_ROSTER.map((r) => ({ ...r })),
    // the first escort reminded the speaker of Sunday's opening and will meet them at the parking (synthetic times)
    escortTicks: [
      { lesson_id: 1, item: "reminded", at: at(13) },
      { lesson_id: 1, item: "met", at: at(14) },
    ],
    sourceFiles: [],
    memorialPlans: [
      {
        id: 1, fallen_id: 1, lesson_id: sundayMemorial.id, family_status: "confirmed", speaker_text: "בן/בת משפחה (נתון לדוגמה)", planned_minutes: 10, hard_stop: true,
        materials_note: "עמוד זיכרון למקראה (נתון לדוגמה)", version: 1,
      },
      { id: 2, fallen_id: 2, lesson_id: null, family_status: "invited", speaker_text: null, planned_minutes: 20, hard_stop: false, materials_note: null, version: 1 },
      { id: 3, fallen_id: 3, lesson_id: null, family_status: "not_contacted", speaker_text: null, planned_minutes: null, hard_stop: false, materials_note: null, version: 1 },
    ],
    fallen: DEMO_FALLEN.slice(0, 3).map(({ id, name, gender }) => ({ id, name, gender })),
    recommendations: demoRecommendations(),
    areaOwners: [], // v26: nobody owns an area until logistics says so (`?as=logistics` gives one: seedDemoLogistics)
  };
}

/**
 * v26: the staff's recommendations in every demo (synthetic notes, «לדוגמה»), written by the instructor (member 1):
 * «מרצה 33» (בעדיפות) and «מרצה 41» suggested to «חניך/ה א׳» (member 2 — `?as=trainee`'s user) and taken by nobody;
 * «מרצה 14» (בעדיפות) and «מרצה 22» suggested to nobody; «מרצה 38» suggested to «חניך/ה ב׳»; and two already taken —
 * «מרצה 30» (בעדיפות, suggested to the trainee, claimed by «חניך/ה ב׳») and «מרצה 24» (a closed lesson of the instructor's).
 */
export function demoRecommendations(): Week["recommendations"] {
  const rows: [number, "high" | "normal", string | null, number | null][] = [
    [33, "high", "נושא לדוגמה: אמונה ומדע — אולי לערב של שני", 2],
    [41, "normal", "רעיון לדוגמה ליום רביעי", 2],
    [14, "high", "מרצה מבוקש/ת (נתון לדוגמה)", null],
    [22, "normal", null, null],
    [38, "normal", "נתון לדוגמה", 3],
    [30, "high", "נושא לדוגמה ללילה", 2],
    [24, "normal", null, null],
  ];
  return rows.map(([speaker_id, priority, note, suggested_to], i) => ({
    id: i + 1, speaker_id, priority, note, suggested_to, created_by: 1, created_at: "2026-11-05T10:00:00.000Z",
  }));
}

/**
 * v26, every demo: when each approach was last touched, and two «לחזור ב-» dates — counted from `nowIso` so the demo
 * shows «להיום», «באיחור» and «תקוע» whenever it is opened (synthetic). Every approach was touched a day ago, but «מרצה
 * 30» (claimed by «חניך/ה ב׳») twelve days ago — stale by the «הצעה» of 7; the instructor's «מרצה 36» (no answer) is to
 * be called back yesterday — late.
 */
export function seedDemoFollowUps(week: Pick<Week, "approaches">, nowIso: string): void {
  const today = israelDate(nowIso);
  const ago = (days: number) => new Date(Date.parse(nowIso) - days * 86_400_000).toISOString();
  for (const a of week.approaches) {
    a.touched_at = ago(a.speaker_id === 30 ? 12 : 1);
    a.follow_up_on = a.speaker_id === 36 ? addDays(today, -1) : null;
  }
}

/**
 * `?as=trainee`'s availability besides the demo's own (v14 rows of TEMPLATE_2026; seeded: nobody wrote them), so the
 * trainee's «מרצים שיכולים ביום שלכם» has someone in it: speaker 33 (nobody's) «יכול/ה» Sunday 20:00 and 22:30,
 * speaker 41 (nobody's) Wednesday 17:30, and the trainee's own speaker 09 Wednesday 16:00.
 */
export function demoTraineeAvailability(firstId: number): SlotAvailability[] {
  const rows: [number, Day, number][] = [
    [33, 0, 14],
    [33, 0, 16],
    [41, 3, 12],
    [9, 3, 11],
  ];
  return rows.map(([speaker_id, day, row_id], i) => ({ id: firstId + i, speaker_id, day, row_id, kind: "can", note: null, updated_by: null }));
}

/** The trainee demo's content groups (src/domain/contentGroups.ts): the trainee's own and another's — synthetic, by TEMPLATE_2026's rows. */
export function demoContentGroups(trainee: number): ContentGroup[] {
  const slot = (day: Day, start: number, topic: string | null) => ({ day, start, topic });
  return [
    {
      name: "קבוצה 1",
      topics: ["נושא לדוגמה א׳", "נושא לדוגמה ב׳"],
      members: [trainee, 3],
      slots: [
        slot(0, 1050, "נושא לדוגמה א׳"),
        slot(1, 960, "נושא לדוגמה א׳"),
        slot(1, 1350, null),
        slot(2, 600, "נושא לדוגמה ב׳"), // v28: a closed lesson another member handles — the group's to work on
        slot(2, 1470, "נושא לדוגמה ב׳"),
        slot(3, 1200, "נושא לדוגמה ב׳"),
        slot(4, 870, "נושא לדוגמה א׳"),
      ],
    },
    {
      name: "קבוצה 2",
      topics: ["נושא לדוגמה ג׳"],
      members: [4],
      slots: [slot(0, 1200, "נושא לדוגמה ג׳"), slot(1, 1050, "נושא לדוגמה ג׳"), slot(2, 1050, "נושא לדוגמה ג׳"), slot(3, 960, null), slot(4, 960, "נושא לדוגמה ג׳")],
    },
  ];
}

/**
 * `?as=trainee`'s speakers («הבית לפי מרצים»; that mode only — the default demo is unchanged): «חניך/ה א׳» (member 2)
 * gets a speaker in every part of «המרצים שלי» the demo's own data leaves empty. Before a lesson: «מרצה 37» to call,
 * «מרצה 45» to try again, «מרצה 49» who agreed and said when (to place and close), «מרצה 57» who agreed and waits for
 * the instructor's approval (waiting for the staff), «מרצה 53» who declined; «מרצה 13» already needs «לעדכן זמינות»
 * (we talked, and nobody wrote a word of availability). Closed lessons of the trainee's: «מרצה 17»'s payment waits for
 * its decision (waiting for logistics), «מרצה 21»'s transport is asked and not arranged (said beside its own step, the
 * summary message), «מרצה 29»'s message went out and the escort is missing. Synthetic: the amount is an example number.
 */
export function seedDemoTrainee(
  week: Pick<Week, "approaches" | "lessons" | "lessonSpeakers" | "slotAvailability">, trainee = 2, nowIso = new Date().toISOString(),
): void {
  let approachId = Math.max(0, ...week.approaches.map((a) => a.id));
  // v26: «מרצה 45» (no answer) is to be called back today, «מרצה 37» (to call) was due yesterday, «מרצה 49» (agreed, to
  // place) has not moved for ten days — «להיום», «באיחור» and «תקוע» on the home; the others were touched a day ago
  const today = israelDate(nowIso);
  const ago = (days: number) => new Date(Date.parse(nowIso) - days * 86_400_000).toISOString();
  const FOLLOW: Record<number, string> = { 45: today, 37: addDays(today, -1) };
  const approach = (speaker_id: number, status: Approach["status"]) =>
    week.approaches.push({
      id: ++approachId, speaker_id, owner_member_id: trainee, status, avail_note: null, offered_to: null, version: 1,
      follow_up_on: FOLLOW[speaker_id] ?? null, touched_at: ago(speaker_id === 49 ? 10 : 1),
    });
  approach(37, "claimed");
  approach(45, "no_answer");
  approach(49, "positive");
  approach(57, "positive");
  approach(53, "declined");
  // Thursday 16:00 (TEMPLATE_2026's row 11), a free slot: both said «יכול/ה» — seeded, nobody wrote them
  let availabilityId = Math.max(0, ...week.slotAvailability.map((v) => v.id));
  for (const speaker_id of [49, 57]) week.slotAvailability.push({ id: ++availabilityId, speaker_id, day: 4, row_id: 11, kind: "can", note: null, updated_by: null });
  const lessonOf = (speakerId: number) => week.lessons.find((l) => l.state === "closed" && week.lessonSpeakers.some((x) => x.lesson_id === l.id && x.speaker_id === speakerId))!;
  Object.assign(lessonOf(17), { pay_amount: 150, approval: "pending" });
  Object.assign(lessonOf(21), { transport: "one_way" });
  Object.assign(lessonOf(29), { confirm_sent_at: "2026-11-10T10:00:00Z", confirm_sent_by: trainee });
}

/** The demo's fallen: nine synthetic names — the real ones are entered by the instructor, in the app only. */
export const DEMO_FALLEN: Fallen[] = Array.from({ length: 9 }, (_, i) => ({ id: i + 1, name: `חלל/ה לדוגמה ${i + 1}`, gender: null, note: null, active: true }));

/** A family's contact person in the demo: placeholder words and an example.org address (which never delivers). */
export function demoFallenContacts(): Record<number, FallenContacts> {
  return { 1: { contact_name: "איש/אשת קשר לדוגמה", relation: "קרבה לדוגמה", phone: "טלפון לדוגמה", email: "family1@example.org", note: null } };
}

/** The demo's trainees (names only) — escorts come from here. */
export const DEMO_ROSTER: RosterMember[] = [
  ["מלווה לדוגמה א׳", "f"],
  ["מלווה לדוגמה ב׳", "m"],
  ["מלווה לדוגמה ג׳", "f"],
  ["מלווה לדוגמה ד׳", "m"],
  ["מלווה לדוגמה ה׳", null],
  ["מלווה לדוגמה ו׳", "f"],
].map(([full_name, gender], i) => ({ id: i + 1, full_name: full_name as string, gender: gender as Gender | null }));

/**
 * Transport details for the demo (kept apart from the week, like the database): placeholder words only. Sunday's 08:30
 * is arranged (its lesson's `transport_arranged`), Monday's 08:30 requested with its address.
 */
export function demoTransport(week: Week): Record<string, StoredTransport> {
  const key = (day: number, start: number) => `${week.edition.id}:${week.lessons.find((l) => l.day === day && l.start_min === start && l.state === "closed")!.id}`;
  return {
    [key(0, 510)]: { pickup_address: "כתובת לדוגמה", pickup_time: "07:15 (לדוגמה)", driver_name: "נהג/ת לדוגמה", driver_phone: "טלפון לדוגמה" },
    [key(1, 510)]: { pickup_address: "כתובת לדוגמה", pickup_time: null, driver_name: null, driver_phone: null },
  };
}

/**
 * `?as=logistics` (the reset, phase 4 — that mode only): the week's first day, so the logistics home's «קרוב לשבוע» says
 * «בעוד N ימים» — the first Sunday on or after Israel's today + 21 days. The default and trainee demos stay TBD.
 */
export function demoLogisticsStart(nowIso: string): string {
  const d = addDays(israelDate(nowIso), 21);
  const [y, m, day] = d.split("-").map(Number);
  const weekday = new Date(Date.UTC(y, m - 1, day)).getUTCDay(); // 0 = Sunday
  return addDays(d, (7 - weekday) % 7);
}

/**
 * `?as=logistics` (the reset, phase 3 — that mode only; the default and trainee demos keep no pickup_min and the rota's
 * own three staff shifts): what the transport board draws, synthetic — the demo's three transports get pickup times
 * (Sunday's 08:30, arranged: 07:15; Monday's 08:30, the round trip requested beside a payment that waits: 06:10, before
 * the board's 06:15; Wednesday's 10:00, requested: a pickup row of its own at 08:45, no driver yet), and two
 * more staff shifts — Monday morning a name as typed, Wednesday the logistics member's. Placeholder words only («כתובת
 * לדוגמה»), never a number or an address that could be someone's.
 * Phase 4 (v19) adds: cohort «ב»'s staff can drive; and two items to buy («פריט לדוגמה 1/2», «2 (לדוגמה)» each) — v24:
 * as the lines of a shopping run «מוצ״ש» (Saturday night, 21:00), where v24 moved v19's shopping list. v20: a fourth cohort, «ד», that helps in no duty — so it has no groups — but is on campus Wednesday and
 * Thursday for the meals (its trainees, diets and staff contact synthetic). (Its guests' sample — Sunday's 08:30 lead
 * approved, with a description and the photo — is every demo's since phase 5: seedDemoGuests.)
 */
export function seedDemoLogistics(
  shared: Pick<PoolShared, "transport" | "rota" | "rotaCohortContacts">,
  week: Pick<Week, "edition" | "lessons">,
  logistics: Pick<MemberRow, "id" | "display_name"> | null,
): void {
  const key = (day: Day, start: number) => `${week.edition.id}:${week.lessons.find((l) => l.kind === "lesson" && l.day === day && l.start_min === start && l.state === "closed")!.id}`;
  const pickup = (day: Day, start: number, patch: Partial<StoredTransport>) => {
    const k = key(day, start);
    const empty: StoredTransport = { pickup_address: null, pickup_time: null, driver_name: null, driver_phone: null };
    shared.transport[k] = { ...(shared.transport[k] ?? empty), ...patch };
  };
  // as set_transport_request writes a pickup: the time typed and its minute together (the board trusts a minute only
  // while it is the time typed — lanes.ts boardPickupMin)
  pickup(0, 510, { pickup_time: "07:15", pickup_min: 435 });
  pickup(1, 510, { pickup_time: "06:10", pickup_min: 370 });
  pickup(3, 600, { pickup_address: "כתובת לדוגמה", pickup_time: "08:45", pickup_min: 525 });
  const t = shared.rota;
  const staff = (day: Day, start: number, end: number, who: Pick<RotaStaffShift, "member_id" | "name">) =>
    t.staff.push({ id: t.staff.reduce((m, s) => Math.max(m, s.id), 0) + 1, edition_id: week.edition.id, day, start_min: start, end_min: end, ...who, cohort_id: null, note: null });
  staff(1, 390, 720, { member_id: null, name: "איש/אשת צוות לדוגמה ב׳" });
  if (logistics) staff(3, 510, 870, { member_id: logistics.id, name: logistics.display_name });
  // v19: «ב»'s staff can drive; a shopping list beside the tasks
  const mine = t.cohorts.filter((c) => c.edition_id === week.edition.id);
  for (const c of mine) if (c.letter === "ב") c.can_drive = true;
  // v20: «ד» helps in no duty — no groups, no row in cohortDuties — and is on campus Wednesday and Thursday (the meals)
  const dalet = {
    id: t.cohorts.reduce((m, c) => Math.max(m, c.id), 0) + 1, edition_id: week.edition.id, letter: "ד", name: "מכינה לדוגמה ד", trainees: 30,
    diet_veg: 4, diet_gf: 2, diet_both: 1, contact_name: "איש/אשת קשר לדוגמה ד",
    // v23: its staff (synthetic numbers)
    staff: 3, staff_diet_veg: 1, staff_diet_gf: 0, staff_diet_both: 0, staff_lodge_m: 1, staff_lodge_f: 2, sort: mine.reduce((m, c) => Math.max(m, c.sort), 0) + 1, can_drive: false,
  };
  t.cohorts.push(dalet);
  shared.rotaCohortContacts[dalet.id] = "טלפון לדוגמה";
  for (const s of rotaSlots(week.edition).filter((x) => x.day === 3 || x.day === 4)) t.presence.push({ edition_id: week.edition.id, cohort_id: dalet.id, day: s.day, shift: s.shift });
  // v24: Saturday night's shopping is a run's — «מוצ״ש» 21:00, the two items its own lines
  t.shopRuns ??= [];
  t.shopExtras ??= [];
  const run = t.shopRuns.reduce((m, r) => Math.max(m, r.id), 0) + 1;
  t.shopRuns.push({ id: run, edition_id: week.edition.id, name: "מוצ״ש", day: -1, time_min: 1260 });
  for (const i of [1, 2]) {
    t.shopExtras.push({
      id: t.shopExtras.reduce((m, x) => Math.max(m, x.id), 0) + 1, edition_id: week.edition.id, run_id: run, kind: "line", name: `פריט לדוגמה ${i}`, qty: "2 (לדוגמה)",
      unit: null, line_key: null, bought: false, sort: i,
    });
  }
}

/** A lesson's short description for guests in the demo (the reset, phase 5) — placeholder words. */
export const DEMO_GUEST_NOTE = "תיאור קצר לשיעור (לדוגמה)";

/** The demo's descriptions for guests: the approved speaker with a photo, the approved one without, the one not approved. */
export const DEMO_GUEST_BIOS = { photo: "תיאור לדוגמה", bioOnly: "תיאור לדוגמה ב׳", notMarked: "תיאור לדוגמה ג׳" } as const;

/**
 * The guests' site in EVERY demo (the reset, phase 5 — the instructor's «קישורים ← הלו"ז לצפייה» and «תוצרים ← אתר
 * האורחים» show a mixed state): Sunday's 08:30 — its lead (speaker 01, «חניך/ה א׳»'s) approved for the guests' schedule
 * (public_ok) with the description «תיאור לדוגמה» and the demo's photo (built in code: src/data/demoPhoto.ts), the lesson
 * with a short description; Wednesday's 10:00 with a description and nobody approved (a card with the note alone);
 * Tuesday's 16:00 in the בית מדרש — its lead (speaker 16, the instructor's) approved with a description and no photo;
 * and Sunday's 14:30's lead (speaker 07) with a description, not approved. Placeholder words only.
 */
export function seedDemoGuests(shared: Pick<PoolShared, "photos">, week: Pick<Week, "lessons" | "speakers" | "approaches" | "lessonSpeakers">): void {
  const at = (day: Day, start: number, room = 1) => week.lessons.find((l) => l.kind === "lesson" && l.state === "closed" && l.day === day && l.start_min === start && l.room_id === room);
  const leadOf = (day: Day, start: number, room = 1) => {
    const l = at(day, start, room);
    const id = l && week.lessonSpeakers.find((x) => x.lesson_id === l.id && x.role === "lead")?.speaker_id;
    const speaker = id == null ? undefined : week.speakers.find((s) => s.id === id);
    const approach = id == null ? undefined : week.approaches.find((a) => a.speaker_id === id);
    return speaker && approach ? { speaker, approach } : null;
  };
  for (const [day, start] of [[0, 510], [3, 600]] as [Day, number][]) {
    const l = at(day, start);
    if (l) l.public_note = DEMO_GUEST_NOTE;
  }
  const full = leadOf(0, 510);
  if (full) {
    full.approach.public_ok = true;
    full.speaker.public_bio = DEMO_GUEST_BIOS.photo;
    shared.photos[full.speaker.id] = { image: demoPhotoBytes(), uploaded_by: full.approach.owner_member_id, uploaded_at: "2026-11-01T08:00:00.000Z" };
  }
  const bioOnly = leadOf(2, 960, 1);
  if (bioOnly) {
    bioOnly.approach.public_ok = true;
    bioOnly.speaker.public_bio = DEMO_GUEST_BIOS.bioOnly;
  }
  const notMarked = leadOf(0, 870);
  if (notMarked) notMarked.speaker.public_bio = DEMO_GUEST_BIOS.notMarked;
}

/** Contacts for the demo's sheet: placeholder words, and addresses at example.org (which never delivers). */
export function demoContacts(): Record<number, SpeakerContacts> {
  const one = (n: number, extra: Partial<SpeakerContacts> = {}): SpeakerContacts => ({
    phone: "טלפון לדוגמה",
    email: `speaker${String(n).padStart(2, "0")}@example.org`,
    secretary_note: null,
    notes: null,
    ...extra,
  });
  return {
    4: one(4),
    8: one(8, { secretary_note: "דרך המזכירות (נתון לדוגמה)" }),
    12: one(12, { notes: "מעדיף/ה הודעה לפני שיחה (נתון לדוגמה)" }),
    28: one(28, { email: null }),
    32: one(32, { phone: null }),
  };
}

/** Lessons a few demo speakers taught in a past edition — synthetic, like the rest of the demo. */
export function demoHistory(): Record<number, HistoryLesson[]> {
  const past = (speaker: number, day: Day, start: number, title: string | null): [number, HistoryLesson[]] => [
    speaker,
    [{ edition_id: -1, edition_label: "מחזור קודם (לדוגמה)", edition_kind: "archive", start_date: null, day, start_min: start, end_min: start + 90, title, category: DEMO_CATEGORIES[speaker % DEMO_CATEGORIES.length].name, role: "lead" }],
  ];
  return Object.fromEntries([past(1, 0, 510, "שיעור לדוגמה"), past(4, 2, 870, null), past(9, 1, 1200, "שיעור לדוגמה"), past(28, 3, 600, "שיעור לדוגמה")]);
}

/**
 * «איך עבר» in the demo week (milestone 6): three of its lessons, written by the demo's team — the words say «לדוגמה».
 * Each written by the lesson's handler, as after the week (the demo's week has no date: in it, only an admin may write
 * one now).
 */
export function demoReviews(week: Week): (LessonReview & { edition_id: number })[] {
  const at = (day: number, start: number) => week.lessons.find((l) => l.day === day && l.start_min === start && l.state === "closed" && l.kind === "lesson")!;
  const lead = (lessonId: number) => week.lessonSpeakers.find((x) => x.lesson_id === lessonId && x.role === "lead")?.speaker_id ?? null;
  const one = (day: number, start: number, r: Pick<LessonReview, "went_well" | "issues" | "invite_again" | "overran" | "rating">) => {
    const l = at(day, start);
    const handler = week.approaches.find((x) => x.speaker_id === lead(l.id))?.owner_member_id ?? null;
    return { lesson_id: l.id, edition_id: week.edition.id, speaker_id: lead(l.id), ...r, written_by: handler, written_at: "2026-11-20T10:00:00.000Z", version: 1 };
  };
  return [
    one(0, 510, { went_well: "נתון לדוגמה: השיעור היה ברור, והחניכים שאלו הרבה.", issues: null, invite_again: "yes", overran: false, rating: 5 }),
    one(0, 600, { went_well: null, issues: "נתון לדוגמה: התחיל באיחור של כמה דקות.", invite_again: "maybe", overran: true, rating: 3 }),
    one(2, 510, { went_well: null, issues: "נתון לדוגמה: לא התאים לקהל.", invite_again: "no", overran: false, rating: null }),
  ];
}

/** «איך עבר» from the past edition the demo's history names (synthetic, like it): what the speaker sheet shows across the years. */
export function demoPastReviews(): Record<number, SpeakerReview[]> {
  const past = (speaker: number, lessonId: number, r: Pick<SpeakerReview, "went_well" | "issues" | "invite_again" | "overran" | "rating">): [number, SpeakerReview[]] => {
    const h = demoHistory()[speaker][0];
    return [
      speaker,
      [{ edition_id: h.edition_id, edition_label: h.edition_label, edition_kind: "archive", start_date: null, lesson_id: lessonId, day: h.day, start_min: h.start_min, end_min: h.end_min, title: h.title, ...r, written_at: "2026-02-20T10:00:00.000Z" }],
    ];
  };
  return Object.fromEntries([
    past(1, -1, { went_well: "נתון לדוגמה: שיעור חזק, כדאי להזמין שוב.", issues: null, invite_again: "yes", overran: false, rating: 5 }),
    past(9, -2, { went_well: null, issues: "נתון לדוגמה: חרג/ה מהזמן.", invite_again: "maybe", overran: true, rating: 3 }),
  ]);
}

/** A short timeline for the demo's sheet: the hand-over waiting for the demo user (the grid's own commands are not logged in memory). */
export function demoLog(week: Week, now = Date.now()): ActivityEntry[] {
  const a = week.approaches.find((x) => x.speaker_id === 13);
  if (!a) return [];
  // Days before the demo opens, so what the visitor does next comes after it.
  const daysAgo = (d: number) => new Date(now - d * 86_400_000).toISOString();
  const row = (id: number, at: string, kind: string, detail: Record<string, unknown>): ActivityEntry => ({
    id, at, actor: 2, edition_id: week.edition.id, entity: "approaches", entity_id: a.id, kind, detail: { owner: 2, speaker: 13, ...detail },
  });
  return [
    row(1, daysAgo(3), "insert", { status: "claimed" }),
    row(2, daysAgo(2), "update", { status: "approached", note: "פנייה ראשונה (נתון לדוגמה)" }),
    row(3, daysAgo(1), "update", { status: "approached", offered_to: 1, note: "הצעה להעביר (נתון לדוגמה)" }),
  ];
}

/**
 * The demo's sources (milestone 5ב-1): a few lessons with sample files — Sunday's opening (two PDFs: in the
 * reader), Tuesday's 16:00 in the בית מדרש (a picture, marked for the reader), Tuesday's 08:30 (a Word file only:
 * «צריך PDF»), and Monday's 15:30 marked with nothing yet («חסר»). The files are made in the browser when first
 * opened (src/data/demoFiles.ts); here, only their rows and what the bucket would record of them.
 */
export function seedDemoSources(week: Week): { samples: Record<string, Sample>; objects: Record<string, StoredObject> } {
  const at = (day: number, start: number, room = 1) => week.lessons.find((l) => l.day === day && l.start_min === start && l.room_id === room && l.state === "closed")!;
  const lead = (lessonId: number) => week.lessonSpeakers.find((x) => x.lesson_id === lessonId && x.role === "lead")?.speaker_id ?? null;
  const samples: Record<string, Sample> = {};
  const objects: Record<string, StoredObject> = {};
  let n = 0;
  const add = (lessonId: number, display: string, sample: Sample, size: number, by: number) => {
    n++;
    const ext = sample.kind === "docx" ? "docx" : sample.kind;
    const mime = sample.kind === "pdf" ? "application/pdf" : sample.kind === "png" ? "image/png" : "application/vnd.openxmlformats-officedocument.wordprocessingml.document";
    const path = `${week.edition.id}/${lessonId}/00000000-0000-4000-8000-${String(n).padStart(12, "0")}-sample-${n}.${ext}`;
    week.sourceFiles.push({
      id: n, lesson_id: lessonId, cover: false, speaker_id: lead(lessonId), fallen_id: null, storage_path: path, display_name: display, mime: mime as SourceFile["mime"],
      size_bytes: size, page_count: sample.kind === "pdf" ? sample.pages : sample.kind === "png" ? 1 : null, uploaded_by: by, uploaded_at: "2026-11-15T10:00:00Z",
    });
    samples[path] = sample;
    objects[path] = { mime, size, owner: `member:${by}` };
  };
  const opening = at(0, 510);
  add(opening.id, "דף מקורות לדוגמה.pdf", { kind: "pdf", title: "פתיחת השבוע (לדוגמה)", pages: 2, size: [420, 595] }, 48_000, 2);
  add(opening.id, "מקור נוסף לדוגמה.pdf", { kind: "pdf", title: "פתיחת השבוע (לדוגמה)", pages: 1, size: [612, 792] }, 21_000, 2);
  const tuesday = at(2, 960, 1);
  tuesday.in_reader = true;
  add(tuesday.id, "צילום מקור לדוגמה.png", { kind: "png", title: "שיעור לדוגמה", pages: 1 }, 90_000, 1);
  const word = at(2, 510);
  word.in_reader = true;
  add(word.id, "מקורות לדוגמה.docx", { kind: "docx", title: "שיעור לדוגמה", pages: 1 }, 12_000, 3);
  at(1, 930).in_reader = true; // marked, nothing arrived: «חסר»
  return { samples, objects };
}

/**
 * The demo's presentations (the reset, phase 5), after seedDemoSources (the ids go on from its): Sunday's 08:30 «מצגת
 * לדוגמה.pdf», Tuesday's 16:00 in «כיתת בית מדרש» «שקפים לדוגמה.pdf», and the week's deck «המצגת המלווה לשבוע
 * (לדוגמה).pdf» on the cover path — PDFs of 16:9 pages made in the browser when first opened (src/data/demoFiles.ts;
 * never a pptx: no hand-built PowerPoint, no file in git). With Sunday's 10:00 (a link only) and Tuesday's 16:00 in the
 * בית מדרש («מצגת» marked, nothing uploaded), the page shows every state. Rows and the bucket's record only.
 */
export function seedDemoPresentations(week: Week): { samples: Record<string, Sample>; objects: Record<string, StoredObject> } {
  const at = (day: number, start: number, room = 1) => week.lessons.find((l) => l.kind === "lesson" && l.day === day && l.start_min === start && l.room_id === room && l.state === "closed")!;
  const lead = (lessonId: number) => week.lessonSpeakers.find((x) => x.lesson_id === lessonId && x.role === "lead")?.speaker_id ?? null;
  const samples: Record<string, Sample> = {};
  const objects: Record<string, StoredObject> = {};
  let n = week.sourceFiles.reduce((m, f) => Math.max(m, f.id), 0);
  const add = (lessonId: number | null, display: string, sample: Sample, size: number, by: number, uploaded_at: string) => {
    n++;
    const path = `${week.edition.id}/${lessonId ?? "cover"}/00000000-0000-4000-9000-${String(n).padStart(12, "0")}-deck-${n}.pdf`;
    week.sourceFiles.push({
      id: n, lesson_id: lessonId, cover: false, kind: "presentation", speaker_id: lessonId == null ? null : lead(lessonId), fallen_id: null, storage_path: path, display_name: display,
      mime: "application/pdf", size_bytes: size, page_count: null, uploaded_by: by, uploaded_at,
    });
    samples[path] = sample;
    objects[path] = { mime: "application/pdf", size, owner: `member:${by}` };
  };
  const deck = (title: string, pages: number): Sample => ({ kind: "pdf", title, pages, size: [960, 540], heading: "מצגת לדוגמה" });
  const opening = at(0, 510);
  add(opening.id, "מצגת לדוגמה.pdf", deck("פתיחת השבוע (לדוגמה)", 3), 640_000, 2, "2026-11-15T11:00:00Z");
  const parallel = at(2, 960, 2);
  add(parallel.id, "שקפים לדוגמה.pdf", deck("שיעור לדוגמה", 2), 410_000, 2, "2026-11-16T11:00:00Z");
  add(null, "המצגת המלווה לשבוע (לדוגמה).pdf", deck("המצגת המלווה לשבוע (לדוגמה)", 2), 220_000, 1, "2026-11-14T11:00:00Z");
  return { samples, objects };
}

/**
 * v26, `?as=logistics` (that mode only): the logistics home's owners — «לוגיסטיקה (הדגמה)» (member 5) answers for
 * «מרצים» and «הדפסות», and `?as=logistics_staff`'s user (member 6) for «מכינות ותורנויות» — and what was asked since the
 * demo user's last visit (three days ago): Monday 08:30's payment and round trip two days ago, Wednesday 10:00's
 * transport yesterday — «חדש מאז הביקור הקודם: 2 בקשות הסעה, תשלום אחד». Returns the visits (logistics_visits) to keep.
 */
export function seedDemoLogisticsHome(week: Pick<Week, "edition" | "lessons" | "areaOwners" | "team">, me: number, nowIso: string): Record<string, string> {
  const ago = (days: number) => new Date(Date.parse(nowIso) - days * 86_400_000).toISOString();
  const at = (day: Day, start: number) => week.lessons.find((l) => l.kind === "lesson" && l.day === day && l.start_min === start && l.state === "closed")!;
  Object.assign(at(1, 510), { transport_asked_at: ago(2), pay_asked_at: ago(2) });
  Object.assign(at(3, 600), { transport_asked_at: ago(1) });
  const owners: Week["areaOwners"] = [
    { area: "prints", member_id: 5 },
    { area: "speakers", member_id: 5 },
  ];
  if (week.team.some((t) => t.id === 6)) owners.push({ area: "rota", member_id: 6 });
  week.areaOwners = owners.sort((a, b) => (a.area < b.area ? -1 : 1));
  return { [`${week.edition.id}:${me}`]: ago(3) };
}
