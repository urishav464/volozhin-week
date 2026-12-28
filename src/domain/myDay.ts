// One day of the week as the staff's «ימים» reads it (`/day/:d`, the reset, phase 3), derived from a loaded Week: its
// slots in time order, each with ONE next step — staff may act on every lesson, so every closed lesson opens at its
// step and a draft follows my candidate, else its first live one (the RPCs decide) — and the speakers who said they
// can come to a free slot of it. Pure, so every device says the same. «הבית לפי מרצים»: this was «היום שלי», a
// trainee's home on the day they owned with a partner; the home now follows the speakers (src/domain/pipeline.ts),
// and a day has no owners on screen — no partner, no «חריגים», no «חדש» (v18's day owners still load; nothing here
// reads them). The hand-overs offered to me (offeredTo) stay here: both homes and «מרצים» show them.
import { fitFor, type GridModel, openSlots, poolSection } from "../grid/model";
import { todayColumn } from "../offline/view";
import { handlersOf, lessonHandlers } from "./handler";
import { groupOf, type MineGroup, nextStep } from "./mine";
import { lessonPath, type PageStep, pageStepOf, type SlotRef, speakerPath, speakersPath } from "./routes";
import { nextLessonStep, readerFilesOf } from "./stages";
import type { Day } from "./time";
import type { Approach, ApproachStatus, Week } from "./types";
import { LIVE_PITCH } from "./types";

/** A slot card's one next step. */
export type SlotStep =
  /** Nobody pitched here yet: the speakers who fit the slot. */
  | { kind: "choose"; to: string }
  /** My candidate: their page, where the call stands (or the approval). */
  | { kind: "speaker"; speakerId: number; group: MineGroup; to: string }
  /** The lesson page, at its step (`step` null: everything is in place — «הכול מוכן»). */
  | { kind: "lesson"; lessonId: number; step: PageStep | null; to: string };

export interface SlotCandidate {
  pitchId: number;
  speakerId: number;
  status: ApproachStatus;
  /** Who handles them, the first one first (v29: up to two); empty: nobody. */
  handlers: number[];
  group: MineGroup;
}

export interface SlotCard {
  /** `free:<day>:<start>` or `lesson:<id>`. */
  key: string;
  start: number;
  end: number;
  label: string | null;
  state: "free" | "draft" | "closed";
  lessonId: number | null;
  /** A draft's live candidates, most advanced first (the model's order). */
  candidates: SlotCandidate[];
  /** A closed lesson's lead speaker. */
  leadId: number | null;
  /** Who handles it: a closed lesson's lead's handler, a draft's candidates' (distinct, in the candidates' order). */
  handlers: number[];
  step: SlotStep;
}

export interface DaySpeaker {
  speakerId: number;
  /** I handle them (else nobody does). */
  mine: boolean;
  /** The free slots of the day they said «יכול/ה» for, by start. */
  fits: SlotRef[];
}

export interface MyDay {
  day: Day;
  slots: SlotCard[];
  speakers: DaySpeaker[];
}

const distinct = (xs: (number | null | undefined)[]): number[] => [...new Set(xs.filter((x): x is number => x != null))];

/** One day of «ימים», for member `me` (whose own candidate a draft follows, and whose speakers come first). */
export function myDay(model: GridModel, day: Day, me: number): MyDay {
  const { week } = model;

  const candidatesOf = (lessonId: number): SlotCandidate[] =>
    (model.pitchesByLesson.get(lessonId) ?? [])
      .filter((p) => LIVE_PITCH.has(p.state))
      .flatMap((p) => {
        const a = model.approachById.get(p.approach_id);
        const s = a ? model.speakerById.get(a.speaker_id) : undefined;
        return a && s ? [{ pitchId: p.id, speakerId: s.id, status: a.status, handlers: handlersOf(week, a), group: groupOf(week, a, s) }] : [];
      });

  const draftStep = (lessonId: number, candidates: SlotCandidate[], slot: SlotRef): SlotStep => {
    // the draft by its id: a parallel pair shares the day and the time, and the list must propose into this one
    if (candidates.length === 0) return { kind: "choose", to: speakersPath({ slot: { ...slot, lesson: lessonId } }) };
    const mine = candidates.find((c) => c.handlers.includes(me)) ?? candidates[0];
    switch (nextStep(mine.group)) {
      case "close":
        return { kind: "lesson", lessonId, step: "close", to: lessonPath(lessonId, "close") };
      case "call":
        return { kind: "speaker", speakerId: mine.speakerId, group: mine.group, to: speakerPath(mine.speakerId, "call") };
      default:
        // «vet» (agreed, waiting for the approval) — and a declined approach pitched here again: their page
        return { kind: "speaker", speakerId: mine.speakerId, group: mine.group, to: speakerPath(mine.speakerId) };
    }
  };

  const slots: SlotCard[] = openSlots(model, day).map((o) => {
    const slot: SlotRef = { day, start: o.start, end: o.end };
    if (o.lessonId == null) {
      return { key: `free:${day}:${o.start}`, start: o.start, end: o.end, label: o.label, state: "free", lessonId: null, candidates: [], leadId: null, handlers: [], step: { kind: "choose", to: speakersPath({ slot }) } };
    }
    const candidates = candidatesOf(o.lessonId);
    return {
      key: `lesson:${o.lessonId}`,
      start: o.start,
      end: o.end,
      label: o.label,
      state: "draft",
      lessonId: o.lessonId,
      candidates,
      leadId: null,
      handlers: distinct(candidates.flatMap((c) => c.handlers)),
      step: draftStep(o.lessonId, candidates, slot),
    };
  });
  for (const l of week.lessons) {
    if (l.day !== day || l.kind !== "lesson" || l.state !== "closed") continue;
    const next = nextLessonStep(l, readerFilesOf(week, l.id));
    const page = next ? pageStepOf(next) : null;
    const step: SlotStep = { kind: "lesson", lessonId: l.id, step: page, to: lessonPath(l.id, page) };
    slots.push({
      key: `lesson:${l.id}`,
      start: l.start_min,
      end: l.end_min,
      label: l.title,
      state: "closed",
      lessonId: l.id,
      candidates: [],
      leadId: model.leadOf.get(l.id)?.id ?? null,
      handlers: lessonHandlers(week, l.id),
      step,
    });
  }
  slots.sort((a, b) => a.start - b.start || (a.lessonId ?? -1) - (b.lessonId ?? -1));

  // the speakers who said «יכול/ה» for a slot of the day nobody is pitched for yet: mine first, then nobody's
  const empty = slots.filter((c) => c.state !== "closed" && c.candidates.length === 0);
  const speakers: DaySpeaker[] = [];
  for (const s of week.speakers) {
    if (s.retired) continue;
    const section = poolSection(model, s.id, me);
    if (section !== "mine" && section !== "free") continue;
    const fits = empty.filter((c) => fitFor(model, s.id, day, c.start, c.end) === "can").map((c) => ({ day, start: c.start, end: c.end }));
    // one slot can be twice in `empty` (a parallel pair of bare drafts): once is enough
    const unique = fits.filter((f, i) => fits.findIndex((g) => g.start === f.start && g.end === f.end) === i);
    if (unique.length > 0) speakers.push({ speakerId: s.id, mine: section === "mine", fits: unique });
  }
  const nameOf = (id: number) => model.speakerById.get(id)?.name ?? "";
  speakers.sort((a, b) => Number(b.mine) - Number(a.mine) || nameOf(a.speakerId).localeCompare(nameOf(b.speakerId), "he") || a.speakerId - b.speakerId);

  return { day, slots, speakers };
}

/** The hand-overs offered to me («הוצעו לך»), waiting for my answer: by the speaker's name, then the approach. */
export function offeredTo(week: Pick<Week, "approaches" | "speakers">, me: number): Approach[] {
  const speakerById = new Map(week.speakers.map((s) => [s.id, s]));
  const nameOf = (a: Approach) => speakerById.get(a.speaker_id)?.name ?? "";
  return week.approaches
    .filter((a) => a.offered_to === me && speakerById.has(a.speaker_id))
    .sort((a, b) => nameOf(a).localeCompare(nameOf(b), "he") || a.id - b.id);
}

/** The day «ימים» opens at with none in its address: today's column during the week, else Sunday. */
export function staffDay(week: Pick<Week, "edition">, nowIso: string): Day {
  return todayColumn(week.edition.start_date, nowIso) ?? 0;
}
