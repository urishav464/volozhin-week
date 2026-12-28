// One lesson on the grid, drawn by its stage: a draft with candidates (each by
// where the call stands), a closed lesson (its topic's stripe and name + five stage
// dots, and a red dot «לעדכן את המרצה" when it changed after the message went out),
// or a memorial slot. The «אחריות» lens draws the handler's colour as the card's stripe (no «חריג» since «הבית לפי
// מרצים»: a day has no pair). «התקדמות» draws no card (it is a table, src/screens/progress/ProgressTable.tsx), nor
// «תורנויות» (src/grid/RotaWeek.tsx).
import { handlerNames } from "../domain/handler";
import { memorialCard } from "../domain/memorial";
import { displayName } from "../domain/names";
import { readerFilesOf, stagesOf } from "../domain/stages";
import { LRM, fmtRange } from "../domain/time";
import { type ApproachStatus, LIVE_PITCH, type Lesson } from "../domain/types";
import { statusLabel } from "../lib/labels";
import { Chip, GenderDot, Initials, NO_TOPIC_COLOR, ReconfirmDot, StageDots } from "./bits";
import { type GridModel, pitchSpeaker } from "./model";
import { type LensOwner, lessonOwner, lessonOwnerKey, type OwnerKey } from "./owners";

/** The week's lenses (WeekScreen): a card is drawn under «גיוון» and «אחריות»; «התקדמות» and «תורנויות» replace the grid. */
export type Lens = "diversity" | "progress" | "owner" | "rota";
/** The «אחריות» lens's owners — a handler, or (v28) a slot's group — and «רק של X» (v13): the others' cards fade. */
export type CardOwners = { of: Map<OwnerKey, LensOwner>; only: OwnerKey | "none" | null };

/** «רק של X»: is this owner's card or free slot faded? */
export const fadedBy = (owners: CardOwners | undefined, key: OwnerKey | null): boolean => owners?.only != null && (owners.only === "none" ? key != null : key !== owners.only);

interface Props {
  model: GridModel;
  lesson: Lesson;
  lens: Lens;
  height: number;
  /** A memorial slot's own time and room, as a line of its own (the day view, when the slot is not its row's alone). */
  where?: { range: string; room: string | null };
  owners?: CardOwners;
  onOpen: () => void;
}

/**
 * Where the call stands, at a glance (the card's label says it in words): before the call, no answer, talked, agreed,
 * declined. Typographic marks, never an emoji (Ein Prat's design system): «○» not yet called.
 */
const CALL_ICON: Record<ApproachStatus, string> = { claimed: "○", no_answer: "↻", approached: "?", positive: "✓", declined: "✗" };

export function LessonCard({ model, lesson, lens, height, where, owners, onOpen }: Props) {
  const compact = height < 64;
  const tiny = height < 40;
  const time = <bdi className="text-[10px] text-ink-faint tabular-nums">{fmtRange(lesson.start_min, lesson.end_min)}</bdi>;
  const warnings = model.warningCount.get(lesson.id) ?? 0;
  const parallel = lesson.parallel_reason ? <span title={lesson.parallel_reason}>∥</span> : null;
  const room = model.week.rooms.find((r) => r.id === lesson.room_id);
  // the «אחריות» lens: the handler's colour as the stripe, on drafts too; «רק של X» fades the rest
  // a handler counts when the legend has them (a member who left has no colour: their lessons read «בלי אחראי/ת», alike everywhere)
  const rawOwner = lens === "owner" ? lessonOwnerKey(model, lesson) : null;
  const entry = rawOwner != null ? owners?.of.get(rawOwner) : undefined;
  const ownerId = entry?.key ?? null;
  const ownerColor = entry?.color;
  const faded = lens === "owner" && lesson.kind === "lesson" && fadedBy(owners, ownerId);
  const common = {
    "data-lesson-id": lesson.id,
    "data-owner": lens === "owner" && lesson.kind === "lesson" ? (ownerId ?? "none") : undefined,
    onClick: onOpen,
    className: `group absolute inset-0 m-0.5 overflow-hidden ${tiny ? "rounded-lg" : "rounded-xl"} text-start transition-shadow hover:z-10 hover:shadow-md focus-visible:z-10 ${faded ? "opacity-30" : ""}`,
  } as const;

  if (lesson.kind === "memorial") {
    // the yellow card (DESIGN «זיכרון»): the fallen's name, the family's status, the planned minutes — never a contact
    // The fallen's name first, alone: on the desktop grid a lane is ~180px (79px with two slots in a row), and
    // «זמן זיכרון – » took a third of it, cutting the surname. The yellow says «זמן זיכרון»; the accessible name and the
    // tooltip keep the whole title (the tooltip is plain text: an LRM keeps its range left to right).
    const card = memorialCard(model.week, lesson);
    const range = fmtRange(lesson.start_min, lesson.end_min);
    return (
      <button
        type="button"
        {...common}
        data-memorial-card={card.plan?.id ?? ""}
        aria-label={`${card.title}, ${range}${where?.room ? `, ${where.room}` : ""}: ${card.line}`}
        title={`${card.title} · ${LRM}${range} · ${card.line}`}
        className={`${common.className} bg-amber-100 border border-amber-300 px-2 py-0.5 leading-tight`}
      >
        <span data-memorial-name className="block truncate text-xs font-semibold text-amber-950">
          {card.name}
        </span>
        {where && (
          <span data-memorial-where className="block truncate text-[10px] text-amber-900">
            <bdi dir="ltr">{where.range}</bdi>
            {where.room && ` · ${where.room}`}
          </span>
        )}
        {!tiny && <span className="block truncate text-[10px] text-amber-900">{card.line}</span>}
      </button>
    );
  }

  if (lesson.state === "draft") {
    const pitches = model.pitchesByLesson.get(lesson.id) ?? [];
    // who declined here is the panel's «סירבו כאן»: a draft with no live pitch reads as the free cell it is
    const live = pitches.filter((p) => LIVE_PITCH.has(p.state));
    const declined = pitches.length - live.length;
    const shown = live.slice(0, tiny ? 1 : 2);
    const who = live.map((p) => {
      const s = pitchSpeaker(model, p);
      return `${s ? displayName(s) : "?"} (${statusLabel(model.approachById.get(p.approach_id)?.status ?? "claimed", s?.gender ?? null)})`;
    });
    return (
      <button
        type="button"
        {...common}
        className={`${common.className} border-2 border-dashed border-ink-faint/60 bg-card/70 px-1.5 py-1`}
        style={ownerColor ? { borderInlineStartStyle: "solid", borderInlineStartWidth: 8, borderInlineStartColor: ownerColor } : undefined}
        aria-label={`טיוטה ${fmtRange(lesson.start_min, lesson.end_min)}${who.length ? `: ${who.join(", ")}` : pitches.length ? ", פנוי" : ", ללא מרצה"}`}
      >
        <span className="flex items-center gap-1">
          {parallel}
          {!compact && room && lesson.parallel_reason && <span className="truncate text-[10px] text-ink-faint">{room.name}</span>}
          {!tiny && <span className="ms-auto">{time}</span>}
        </span>
        <span className={`mt-0.5 flex ${compact ? "flex-row gap-1" : "flex-col gap-0.5"}`}>
          {shown.map((p) => {
            const s = pitchSpeaker(model, p);
            const owner = handlerNames(model.week.team, model.approachById.get(p.approach_id));
            return (
              <span key={p.id} className="flex items-center gap-1 rounded-full bg-paper px-1.5 text-[11px] leading-5">
                <span aria-hidden>{CALL_ICON[model.approachById.get(p.approach_id)?.status ?? "claimed"]}</span>
                <GenderDot gender={s?.gender ?? null} />
                <span className="truncate">{s ? displayName(s) : "?"}</span>
                {!compact && owner && <span className="truncate text-ink-faint">· {owner}</span>}
              </span>
            );
          })}
          {live.length > shown.length && <span className="text-[11px] text-ink-faint">+{live.length - shown.length}</span>}
          {live.length === 0 &&
            (declined > 0 ? (
              <span className="text-[11px] text-ink-faint">
                פנוי{!compact && ` · סירבו כאן: ${declined}`}
              </span>
            ) : (
              <span className="text-[11px] text-ink-faint">{lesson.parallel_reason ? "מקביל — ללא מרצה" : "מעוצב — ללא מרצה"}</span>
            ))}
        </span>
        {!compact && typeof ownerId === "string" && (
          <span title={entry?.who} className="mt-0.5 block truncate text-[10px] text-ink-soft">
            {entry?.who}
          </span>
        )}
      </button>
    );
  }

  // closed
  const lead = model.leadOf.get(lesson.id);
  const cat = lesson.category_id != null ? model.categoryById.get(lesson.category_id) : undefined;
  const stages = stagesOf(lesson, readerFilesOf(model.week, lesson.id));
  // v28: a group's lesson names all of it — and the speaker's handler too, when they are not one of the group
  const handler = typeof ownerId === "string" ? model.memberName.get(lessonOwner(model, lesson) ?? -1) : undefined;
  const owner = entry && (handler && !entry.who.split(", ").includes(handler) ? `${entry.who} · בטיפול ${handler}` : entry.who);
  // the stripe: the topic's colour (v13: in every lens), the handler's in «אחריות»
  const stripe = lens === "owner" ? (ownerColor ?? NO_TOPIC_COLOR) : (cat?.color ?? NO_TOPIC_COLOR);
  const reconfirm = lesson.needs_reconfirm;
  return (
    <button
      type="button"
      {...common}
      data-drag={`lesson:${lesson.id}`}
      data-drag-label={lead ? displayName(lead) : ""}
      className={`${common.className} border ${reconfirm ? "border-bad" : "border-line"} bg-card px-1.5 py-1 shadow-sm`}
      style={{ borderInlineStartWidth: 8, borderInlineStartColor: stripe }}
      // the topic too: on a short card its stripe is all that shows of it
      aria-label={`${lead ? displayName(lead) : "שיעור"} — ${lesson.title ?? "ללא כותרת"}, ${fmtRange(lesson.start_min, lesson.end_min)}, ${cat?.name ?? "נושא: TBD"}${reconfirm ? ", לעדכן את המרצה" : ""}`}
    >
      <span className="flex items-center gap-1">
        <GenderDot gender={lead?.gender ?? null} />
        <span className="truncate text-xs font-bold text-navy">{lead ? displayName(lead) : "—"}</span>
        {parallel}
        {reconfirm && <ReconfirmDot />}
        {warnings > 0 && (
          <span data-warning-count={warnings} className="ms-auto shrink-0 rounded-full bg-amber-400 px-1 text-[10px] font-bold text-ink">
            {warnings}
          </span>
        )}
      </span>
      {!tiny && <span className="block truncate text-[11px] text-ink-soft">{lesson.title ?? "כותרת: TBD"}</span>}
      {!compact && lens !== "owner" && (
        <span data-category className="block truncate text-[10px] font-semibold" style={{ color: cat?.color ?? "#6b6457" }}>
          {cat ? cat.name : "נושא: TBD"}
        </span>
      )}
      {!compact && (
        <span className="mt-0.5 flex items-center gap-1">
          {lens === "owner" && owner ? (
            <>
              {typeof ownerId === "number" && <Initials name={owner} />}
              <span title={owner} className="truncate text-[10px] text-ink-soft">
                {owner}
              </span>
            </>
          ) : (
            <StageDots lesson={lesson} week={model.week} />
          )}
          {lesson.audience && <Chip>{lesson.audience}</Chip>}
          <span className="ms-auto">{time}</span>
        </span>
      )}
      {compact && !tiny && stages.some((s) => s.state === "problem") && <span className="sr-only">יש בעיה באחד השלבים</span>}
    </button>
  );
}
