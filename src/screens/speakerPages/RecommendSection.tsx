// v26 on the speaker's page: the staff's recommendation (DECISIONS «גרסה 26») — a chip in the header for everyone, and
// for the staff who may write it (mayRecommend: an admin of a live edition) a «המלצה» section to set or clear the
// priority, the note and «מוצע ל-»; and «לחזור ב-», the follow-up date of the call (the handler or an admin), set with
// the call's result or on its own, and cleared. Every write is a port call; the cleaners are the guards' twins.
import { useId, useState } from "react";
import { cleanRecommendation, mayRecommend, PRIORITIES, PRIORITY_LABEL, RECOMMENDATION_NOTE_MAX, type RecommendationFields } from "../../data/recommendations";
import type { DataPort } from "../../data/port";
import { followUpText } from "../../domain/pipeline";
import { liveSuggestion, recommendationOf, suggestable, suggestedLabel, takenBy } from "../../domain/recommend";
import type { Approach, RecommendationPriority, Speaker, Week } from "../../domain/types";
import { CommandError } from "../../data/commands";
import { errorMessage } from "../../errors";
import { Chip } from "../../grid/bits";
import { Button, Field, INPUT } from "../settings/kit";
import type { Actor } from "../weekStore";
import { PageSection } from "./page";

type Act = (key: string, fn: () => Promise<unknown>, ok: string | null, onRefused?: (code: string | null) => boolean) => Promise<boolean>;

/** The header's chip: «בעדיפות» or «מומלץ/ת», and to whom it is suggested — every member reads it. */
export function RecommendChip({ week, speaker }: { week: Week; speaker: Speaker }) {
  const r = recommendationOf(week, speaker.id);
  if (!r) return null;
  const live = liveSuggestion(week.team, r.suggested_to); // a member no longer in content: nobody
  const to = live != null ? week.team.find((t) => t.id === live)?.display_name : null;
  return (
    <span data-recommend-chip={r.priority}>
      <Chip tone={r.priority === "high" ? "warn" : "info"} title={r.note ?? undefined}>
        {PRIORITY_LABEL[r.priority]}
        {to ? ` · מוצע ל-${to}` : ""}
      </Chip>
    </span>
  );
}

/** «המלצה» — the staff's form; for anyone else (who reads the section) the recommendation as it is, or nothing. */
export function RecommendSection({ port, week, speaker, actor, busy, act }: { port: DataPort; week: Week; speaker: Speaker; actor: Actor; busy: string | null; act: Act }) {
  const r = recommendationOf(week, speaker.id);
  const may = mayRecommend(actor, week.edition) && !speaker.retired;
  if (!may && !r) return null;
  const handler = takenBy(week, speaker.id);
  const handlerName = handler != null ? (week.team.find((t) => t.id === handler)?.display_name ?? "חבר/ת צוות") : null;
  return (
    <PageSection id="recommend" title="המלצה" aside={r ? (handlerName ? `נלקח/ה: בטיפול ${handlerName}` : "עוד לא נלקח/ה") : undefined}>
      {may ? (
        <RecommendForm key={`${r?.priority}:${r?.note}:${r?.suggested_to}`} port={port} week={week} speaker={speaker} busy={busy} act={act} />
      ) : (
        r && (
          <p className="text-sm">
            <span className="font-bold">{PRIORITY_LABEL[r.priority]}</span>
            {r.note && <> · {r.note}</>}
          </p>
        )
      )}
    </PageSection>
  );
}

function RecommendForm({ port, week, speaker, busy, act }: { port: DataPort; week: Week; speaker: Speaker; busy: string | null; act: Act }) {
  const id = useId();
  const r = recommendationOf(week, speaker.id);
  const [priority, setPriority] = useState<RecommendationPriority>(r?.priority ?? "normal");
  const [note, setNote] = useState(r?.note ?? "");
  const [to, setTo] = useState(r?.suggested_to == null ? "" : String(r.suggested_to));
  const [problem, setProblem] = useState<string | null>(null);
  const members = suggestable(week.team);
  // «מוצע ל-» as stored (undefined: a new row); a member who has since left content stays a choice of its own, named for
  // what became of them, so leaving it keeps it and «לכל מי שרוצה» clears it
  const stored = r ? r.suggested_to : undefined;
  const former = stored != null && !members.some((m) => m.id === stored) ? stored : null;
  const fields = (): RecommendationFields => ({ priority, note: note.trim() || null, suggested_to: to === "" ? null : Number(to) });
  const save = async () => {
    setProblem(null);
    try {
      cleanRecommendation(fields(), week.team, stored); // said beside the form first
    } catch (e) {
      setProblem(errorMessage(e instanceof CommandError ? e.code : null));
      return;
    }
    await act("recommend", () => port.recommendations.set(week.edition.id, speaker.id, fields(), week.team, stored), r ? "ההמלצה עודכנה" : "המרצה סומן/ה כמומלץ/ת", (code) => {
      setProblem(errorMessage(code));
      return true;
    });
  };
  return (
    <div className="space-y-3" data-recommend-form>
      <div className="grid gap-3 sm:grid-cols-3">
        <Field id={`${id}-p`} label="עדיפות">
          <select id={`${id}-p`} value={priority} onChange={(e) => setPriority(e.target.value as RecommendationPriority)} className={INPUT}>
            {PRIORITIES.map((p) => (
              <option key={p} value={p}>
                {PRIORITY_LABEL[p]}
              </option>
            ))}
          </select>
        </Field>
        <Field id={`${id}-to`} label="מוצע ל-">
          <select id={`${id}-to`} value={to} onChange={(e) => setTo(e.target.value)} className={INPUT}>
            <option value="">לכל מי שרוצה</option>
            {members.map((m) => (
              <option key={m.id} value={m.id}>
                {m.display_name}
              </option>
            ))}
            {former != null && (
              <option value={former} data-former>
                {suggestedLabel(week.team, former)}
              </option>
            )}
          </select>
        </Field>
        <Field id={`${id}-n`} label={<>הערה <span className="font-normal text-ink-soft">(לא חובה)</span></>}>
          <input id={`${id}-n`} value={note} maxLength={RECOMMENDATION_NOTE_MAX} onChange={(e) => setNote(e.target.value)} placeholder="למה, נושא, רעיון ליום" className={INPUT} />
        </Field>
      </div>
      {problem && (
        <p role="alert" className="text-sm font-bold text-bad">
          {problem}
        </p>
      )}
      <div className="flex flex-wrap gap-2">
        <Button kind="primary" busy={busy === "recommend"} onClick={() => void save()}>
          {r ? "שמירת ההמלצה" : "סימון כמומלץ/ת"}
        </Button>
        {r && (
          <Button kind="quiet" busy={busy === "unrecommend"} onClick={() => void act("unrecommend", () => port.recommendations.clear(week.edition.id, speaker.id), "ההמלצה הוסרה")}>
            הסרת ההמלצה
          </Button>
        )}
      </div>
      <p className="text-xs text-ink-soft">ההמלצה לא שומרת את המרצה: כל אחד/ת מהצוות עדיין יכול/ה לקחת אותו/ה. בלי טלפון או מייל בהערה.</p>
    </div>
  );
}

/**
 * «לחזור ב-»: the date to come back to the speaker — saved on its own («שמירת התאריך»), cleared («ניקוי»), or with the
 * call's result (the page passes the field's date along with a result: `value` and `changed`).
 */
export function FollowUpForm({ a, value, setValue, busy, onSave, now = new Date().toISOString() }: {
  a: Approach;
  value: string;
  setValue: (v: string) => void;
  busy: string | null;
  onSave: (date: string | null) => Promise<boolean>;
  now?: string;
}) {
  const id = useId();
  const current = followUpText(a, now);
  const changed = (value || null) !== (a.follow_up_on ?? null);
  return (
    <div role="group" aria-labelledby={`${id}-l`} data-follow-up className="space-y-1.5 rounded-xl border border-line bg-paper-light px-3 py-2">
      <p id={`${id}-l`} className="text-sm font-bold text-ink">
        לחזור ב- <span className="font-normal text-ink-soft">{current ? `(${current})` : "(לא נקבע)"}</span>
      </p>
      <div className="flex flex-wrap items-center gap-2">
        <label htmlFor={id} className="sr-only">
          תאריך לחזור אל המרצה
        </label>
        <input id={id} type="date" value={value} onChange={(e) => setValue(e.target.value)} className={`${INPUT} w-auto`} />
        <Button kind="secondary" busy={busy === "follow-up"} disabled={!changed || value === ""} onClick={() => void onSave(value)}>
          שמירת התאריך
        </Button>
        {a.follow_up_on && (
          <Button kind="quiet" busy={busy === "follow-up-clear"} onClick={() => void onSave(null)}>
            ניקוי
          </Button>
        )}
      </div>
      <p className="text-xs text-ink-soft">תאריך שנבחר ועוד לא נשמר נשמר גם עם תוצאת השיחה.</p>
    </div>
  );
}
