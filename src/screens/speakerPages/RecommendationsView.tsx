// «מרצים ← המלצות» (`/speakers?view=recommended`, v26 — DECISIONS «גרסה 26»): the staff's recommendations for the
// edition (src/domain/recommend.ts). For the staff who write them (mayRecommend), a table to distribute them quickly —
// cards on a phone —: each speaker's priority, note and «מוצע ל-» inline, saved per row, and whether they were taken and
// by whom; a row to add one. Everyone else reads the same list without the controls. Filters from the address: `to`
// (suggested to a member, or `none`) and `open=1` (nobody took them yet) — «תמונת מצב» links to them.
import { useId, useMemo, useState } from "react";
import { Link, useNavigate } from "react-router";
import { CommandError } from "../../data/commands";
import type { DataPort } from "../../data/port";
import { cleanRecommendation, mayRecommend, PRIORITIES, PRIORITY_LABEL, RECOMMENDATION_NOTE_MAX, type RecommendationFields } from "../../data/recommendations";
import { displayName } from "../../domain/names";
import { filterRecommendations, type RecRow, recommendationRows, suggestable, suggestedLabel } from "../../domain/recommend";
import { recommendedPath, speakerPath, type SpeakersQuery } from "../../domain/routes";
import type { RecommendationPriority, Week } from "../../domain/types";
import { errorMessage } from "../../errors";
import { Chip, GenderDot } from "../../grid/bits";
import { Button, Field, INPUT, TABLE_HEAD, TABLE_ROW, TABLE_TH, useRunner } from "../settings/kit";
import type { Notify } from "../speakers/parts";
import type { Actor } from "../weekStore";

export function RecommendationsView({ port, week, actor, q, wide, notify, clear, reload }: {
  port: DataPort;
  week: Week;
  actor: Actor;
  q: SpeakersQuery;
  wide: boolean;
  notify: Notify;
  clear: () => void;
  reload: () => Promise<void>;
}) {
  const id = useId();
  const navigate = useNavigate();
  const may = mayRecommend(actor, week.edition);
  const all = useMemo(() => recommendationRows(week), [week]);
  const rows = filterRecommendations(all, { to: q.to, open: q.open });
  const members = suggestable(week.team);
  const name = (mid: number | null) => (mid == null ? null : (week.team.find((t) => t.id === mid)?.display_name ?? "חבר/ת צוות"));
  const { busy, run } = useRunner(notify, clear);
  const act = async (key: string, fn: () => Promise<unknown>, ok: string) => {
    const done = await run(key, fn, ok);
    await reload();
    return done;
  };
  const go = (patch: { to?: number | "none"; open?: boolean }) => navigate(recommendedPath({ to: q.to, open: q.open, ...patch }), { replace: true });

  return (
    <div className="space-y-3" data-recommended-view>
      <div className="flex flex-wrap items-end gap-3 rounded-xl border border-line bg-card p-3 shadow-sm">
        <Field id={`${id}-to`} label="מוצע ל-">
          <select
            id={`${id}-to`}
            value={q.to == null ? "" : String(q.to)}
            onChange={(e) => go({ to: e.target.value === "" ? undefined : e.target.value === "none" ? "none" : Number(e.target.value) })}
            className={INPUT}
          >
            <option value="">כולם</option>
            <option value="none">לא הוצע לאף אחד/ת</option>
            {members.map((m) => (
              <option key={m.id} value={m.id}>
                {m.display_name}
              </option>
            ))}
          </select>
        </Field>
        <label className="inline-flex min-h-11 items-center gap-2 font-bold text-ink">
          <input type="checkbox" checked={!!q.open} onChange={(e) => go({ open: e.target.checked || undefined })} className="size-5" />
          רק מי שעוד לא נלקח/ה
        </label>
      </div>

      <p role="status" className="text-sm text-ink-soft">
        {rows.length === 0 ? "אין המלצות שמתאימות לסינון." : rows.length === 1 ? "המלצה אחת" : `${rows.length} המלצות`}
        {!may && " · ההמלצות של הצוות. כל מרצה פתוח/ה לכולם: «לקחת» בדף המרצה."}
      </p>

      {may && <AddRow port={port} week={week} busy={busy} act={act} />}

      {rows.length > 0 &&
        (wide ? (
          <div className="relative overflow-x-auto rounded-xl border border-line bg-card shadow-sm">
            <table aria-label="המלצות" className="w-full border-collapse text-start text-sm">
              <thead>
                <tr className={TABLE_HEAD}>
                  {["מרצה", "עדיפות", "הערה", "מוצע ל-", "נלקח/ה"].map((h) => (
                    <th key={h} scope="col" className={`${TABLE_TH} px-2 py-2 lg:px-3`}>
                      {h}
                    </th>
                  ))}
                  {may && (
                    <th scope="col" className="px-2 py-2">
                      <span className="sr-only">פעולות</span>
                    </th>
                  )}
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <RecRowView key={`${r.rec.id}:${r.rec.priority}:${r.rec.note}:${r.rec.suggested_to}`} r={r} week={week} port={port} may={may} busy={busy} act={act} name={name} table />
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <ul aria-label="המלצות" className="space-y-2">
            {rows.map((r) => (
              <RecRowView key={`${r.rec.id}:${r.rec.priority}:${r.rec.note}:${r.rec.suggested_to}`} r={r} week={week} port={port} may={may} busy={busy} act={act} name={name} table={false} />
            ))}
          </ul>
        ))}
    </div>
  );
}

type Act = (key: string, fn: () => Promise<unknown>, ok: string) => Promise<boolean>;

/** One recommendation — the staff's controls inline (saved by «שמירה»), or read-only. A table row, or a phone's card. */
function RecRowView({ r, week, port, may, busy, act, name, table }: {
  r: RecRow;
  week: Week;
  port: DataPort;
  may: boolean;
  busy: string | null;
  act: Act;
  name: (mid: number | null) => string | null;
  table: boolean;
}) {
  const id = useId();
  const [priority, setPriority] = useState<RecommendationPriority>(r.rec.priority);
  const [note, setNote] = useState(r.rec.note ?? "");
  const [to, setTo] = useState(r.rec.suggested_to == null ? "" : String(r.rec.suggested_to));
  const [problem, setProblem] = useState<string | null>(null);
  const s = r.speaker;
  const fields = (): RecommendationFields => ({ priority, note: note.trim() || null, suggested_to: to === "" ? null : Number(to) });
  const dirty = priority !== r.rec.priority || (note.trim() || null) !== r.rec.note || (to === "" ? null : Number(to)) !== r.rec.suggested_to;
  // «מוצע ל-» as stored: a member who has since left content is a choice of its own (kept when left, cleared by «לכל מי שרוצה»)
  const stored = r.rec.suggested_to;
  const former = stored != null && !suggestable(week.team).some((m) => m.id === stored) ? stored : null;
  const save = async () => {
    setProblem(null);
    try {
      cleanRecommendation(fields(), week.team, stored);
    } catch (e) {
      setProblem(errorMessage(e instanceof CommandError ? e.code : null));
      return;
    }
    await act(`rec:${s.id}`, () => port.recommendations.set(week.edition.id, s.id, fields(), week.team, stored), `ההמלצה על ${displayName(s)} נשמרה`);
  };
  const speakerCell = (
    <span className="flex flex-wrap items-center gap-1.5">
      <GenderDot gender={s.gender} />
      <Link to={speakerPath(s.id)} className="inline-flex min-h-11 items-center font-bold text-navy underline decoration-navy/30 underline-offset-4 hover:decoration-navy">
        {displayName(s)}
      </Link>
    </span>
  );
  const taken = r.taken ? <Chip tone="ok">{`בטיפול ${name(r.handler) ?? ""}`.trim()}</Chip> : <span className="text-ink-soft">עוד לא</span>;
  const prioritySel = may ? (
    <select aria-label={`עדיפות: ${displayName(s)}`} value={priority} onChange={(e) => setPriority(e.target.value as RecommendationPriority)} className={INPUT}>
      {PRIORITIES.map((p) => (
        <option key={p} value={p}>
          {PRIORITY_LABEL[p]}
        </option>
      ))}
    </select>
  ) : (
    <Chip tone={r.rec.priority === "high" ? "warn" : "info"}>{PRIORITY_LABEL[r.rec.priority]}</Chip>
  );
  const noteIn = may ? (
    <input aria-label={`הערה: ${displayName(s)}`} value={note} maxLength={RECOMMENDATION_NOTE_MAX} onChange={(e) => setNote(e.target.value)} className={INPUT} />
  ) : (
    <span className="break-words">{r.rec.note ?? "—"}</span>
  );
  const toSel = may ? (
    <select aria-label={`מוצע ל-: ${displayName(s)}`} value={to} onChange={(e) => setTo(e.target.value)} className={INPUT}>
      <option value="">לכל מי שרוצה</option>
      {suggestable(week.team).map((m) => (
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
  ) : (
    <span>{stored == null ? "—" : suggestedLabel(week.team, stored)}</span>
  );
  const actions = may && (
    <span className="flex flex-wrap gap-1.5">
      <Button kind="primary" busy={busy === `rec:${s.id}`} disabled={!dirty} onClick={() => void save()}>
        שמירה
      </Button>
      <Button kind="quiet" busy={busy === `unrec:${s.id}`} onClick={() => void act(`unrec:${s.id}`, () => port.recommendations.clear(week.edition.id, s.id), `ההמלצה על ${displayName(s)} הוסרה`)}>
        הסרה
      </Button>
    </span>
  );
  const alert = problem && (
    <p role="alert" className="text-sm font-bold text-bad">
      {problem}
    </p>
  );
  if (table) {
    return (
      <tr data-rec-row={s.id} data-taken={r.taken} className={`${TABLE_ROW} align-top`}>
        <td className="px-2 py-2 lg:px-3">{speakerCell}</td>
        <td className="min-w-32 px-2 py-2 lg:px-3">{prioritySel}</td>
        <td className="min-w-48 px-2 py-2 lg:px-3">
          {noteIn}
          {alert}
        </td>
        <td className="min-w-36 px-2 py-2 lg:px-3">{toSel}</td>
        <td className="px-2 py-2 lg:px-3">{taken}</td>
        {may && <td className="w-px px-2 py-2 whitespace-nowrap">{actions}</td>}
      </tr>
    );
  }
  return (
    <li data-rec-row={s.id} data-taken={r.taken} className="space-y-2 rounded-xl border border-line bg-card p-3 shadow-sm">
      <div className="flex flex-wrap items-center gap-2">
        {speakerCell}
        <span className="ms-auto text-sm">{taken}</span>
      </div>
      <div className="grid gap-2">
        <Field id={`${id}-p`} label="עדיפות">
          {prioritySel}
        </Field>
        <Field id={`${id}-n`} label="הערה">
          {noteIn}
        </Field>
        <Field id={`${id}-to`} label="מוצע ל-">
          {toSel}
        </Field>
      </div>
      {alert}
      {actions}
    </li>
  );
}

/** «הוספת המלצה»: a speaker of the pool not recommended yet (never a retired one), a priority, a note, «מוצע ל-». */
function AddRow({ port, week, busy, act }: { port: DataPort; week: Week; busy: string | null; act: Act }) {
  const id = useId();
  const recommended = new Set(week.recommendations.map((r) => r.speaker_id));
  const pool = week.speakers.filter((s) => !s.retired && !recommended.has(s.id)).sort((a, b) => a.name.localeCompare(b.name, "he") || a.id - b.id);
  const [speaker, setSpeaker] = useState("");
  const [priority, setPriority] = useState<RecommendationPriority>("normal");
  const [note, setNote] = useState("");
  const [to, setTo] = useState("");
  const [problem, setProblem] = useState<string | null>(null);
  const add = async () => {
    setProblem(null);
    const f: RecommendationFields = { priority, note: note.trim() || null, suggested_to: to === "" ? null : Number(to) };
    try {
      cleanRecommendation(f, week.team);
    } catch (e) {
      setProblem(errorMessage(e instanceof CommandError ? e.code : null));
      return;
    }
    const s = week.speakers.find((x) => String(x.id) === speaker);
    if (!s) return;
    if (await act("rec:add", () => port.recommendations.set(week.edition.id, s.id, f, week.team), `${displayName(s)} סומן/ה כמומלץ/ת`)) {
      setSpeaker("");
      setNote("");
      setTo("");
      setPriority("normal");
    }
  };
  return (
    <section aria-labelledby={`${id}-h`} data-rec-add className="space-y-2 rounded-xl border border-line bg-paper-light p-3">
      <h3 id={`${id}-h`} className="font-bold text-navy">
        הוספת המלצה
      </h3>
      <div className="grid gap-2 sm:grid-cols-4">
        <Field id={`${id}-s`} label="מרצה">
          <select id={`${id}-s`} value={speaker} onChange={(e) => setSpeaker(e.target.value)} className={INPUT}>
            <option value="">בחירה…</option>
            {pool.map((s) => (
              <option key={s.id} value={s.id}>
                {displayName(s)}
              </option>
            ))}
          </select>
        </Field>
        <Field id={`${id}-p`} label="עדיפות">
          <select id={`${id}-p`} value={priority} onChange={(e) => setPriority(e.target.value as RecommendationPriority)} className={INPUT}>
            {PRIORITIES.map((p) => (
              <option key={p} value={p}>
                {PRIORITY_LABEL[p]}
              </option>
            ))}
          </select>
        </Field>
        <Field id={`${id}-n`} label="הערה">
          <input id={`${id}-n`} value={note} maxLength={RECOMMENDATION_NOTE_MAX} onChange={(e) => setNote(e.target.value)} placeholder="למה, נושא, רעיון ליום" className={INPUT} />
        </Field>
        <Field id={`${id}-to`} label="מוצע ל-">
          <select id={`${id}-to`} value={to} onChange={(e) => setTo(e.target.value)} className={INPUT}>
            <option value="">לכל מי שרוצה</option>
            {suggestable(week.team).map((m) => (
              <option key={m.id} value={m.id}>
                {m.display_name}
              </option>
            ))}
          </select>
        </Field>
      </div>
      {problem && (
        <p role="alert" className="text-sm font-bold text-bad">
          {problem}
        </p>
      )}
      <Button kind="primary" busy={busy === "rec:add"} disabled={speaker === ""} onClick={() => void add()}>
        הוספה
      </Button>
    </section>
  );
}
