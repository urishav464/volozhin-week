// «הצעת שיבוץ» on the escorts' page: the suggestion (src/domain/escortSuggest.ts) as a table «שיעור → מלווה», and
// «אישור» — set_escort for each lesson in turn, at the version the suggestion was made from (no new database function).
// A lesson refused (changed meanwhile: `stale`; an escort given there meanwhile is never overwritten) is named with its
// reason, and the saving stops there (the picks after it counted on it). Then the week is read again, and what is left —
// if anything — is suggested anew.
import { useMemo, useState } from "react";
import { CommandError, type WeekCommands } from "../../data/commands";
import { suggestEscorts } from "../../domain/escortSuggest";
import { DAY_NAMES, fmtRange } from "../../domain/time";
import type { RosterMember, Week } from "../../domain/types";
import { errorMessage } from "../../errors";
import { Badge, Button, Fold, TABLE_HEAD, TABLE_KEY, TABLE_ROW, TABLE_TH, useFocusRescue } from "../settings/kit";
import type { Notify } from "../speakers/parts";
import { type EscortLessonView, lessonLine } from "./parts";

interface Refused {
  lessonId: number;
  line: string;
  reason: string;
}

export function Suggestion({ week, lessons, roster, canEdit, cmds, notify, clear, reload }: { week: Week; lessons: EscortLessonView[]; roster: RosterMember[]; canEdit: boolean; cmds: WeekCommands; notify: Notify; clear: () => void; reload: () => Promise<void> }) {
  const suggestion = useMemo(() => suggestEscorts(week, roster), [week, roster]);
  const views = useMemo(() => new Map(lessons.map((v) => [v.lesson.id, v])), [lessons]);
  const names = useMemo(() => new Map(week.roster.map((r) => [r.id, r.full_name])), [week.roster]);
  const [progress, setProgress] = useState<{ done: number; of: number } | null>(null);
  const [refused, setRefused] = useState<Refused[]>([]);
  const waiting = suggestion.picks.length + suggestion.unfilled.length;
  const rescue = useFocusRescue();

  const approve = async () => {
    if (progress) return;
    clear();
    setRefused([]);
    const picks = suggestion.picks;
    const out: Refused[] = [];
    let saved = 0;
    setProgress({ done: 0, of: picks.length });
    for (const [i, p] of picks.entries()) {
      const v = views.get(p.lessonId);
      const l = v?.lesson ?? week.lessons.find((x) => x.id === p.lessonId)!;
      try {
        // only the escort: the lesson's own «הצגה עצמית» and note as they are
        await cmds.setEscort(l.id, l.version, { roster_id: p.rosterId, self_intro: l.self_intro, escort_note: l.escort_note });
        saved++;
      } catch (e) {
        // stop here: the picks after this one were made counting on it (a trainee's overlap, the spread), so they are
        // suggested again from the reloaded week rather than saved on a guess
        out.push({ lessonId: l.id, line: v ? lessonLine(v) : `${DAY_NAMES[l.day]}`, reason: errorMessage(e instanceof CommandError ? e.code : null) });
        break;
      }
      setProgress({ done: i + 1, of: picks.length });
    }
    const left = picks.length - saved - out.length;
    try {
      await reload();
    } finally {
      setProgress(null);
    }
    setRefused(out);
    // «אישור» may be gone with the picks: the focus goes to the part's heading, not to the page
    rescue(() => document.getElementById("escorts-suggestion"));
    const savedText = saved === 0 ? "לא נשמר שיבוץ" : saved === 1 ? "נשמר שיבוץ אחד" : `נשמרו ${saved} שיבוצים`;
    if (out.length === 0) notify("ok", savedText);
    else notify("error", `${savedText}. שיעור אחד לא נשמר, והשמירה נעצרה שם${left > 0 ? ` — ההצעה לשאר (${left}) חושבה מחדש` : ""}. הפירוט בדף.`);
  };

  return (
    <section aria-labelledby="escorts-suggestion" className="space-y-3 rounded-xl border border-line bg-card p-4 shadow-sm sm:p-5">
      <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
        <h3 id="escorts-suggestion" tabIndex={-1} className="font-display text-lg font-bold text-navy outline-none">
          הצעת שיבוץ
        </h3>
        <Badge tone="accent">הצעה</Badge>
      </div>
      <p className="text-sm text-ink-soft">
        לכל שיעור סגור שעוד אין לו מלווה (ובלי הצגה עצמית), המערכת מציעה מלווה מהרשימה: קודם מי שמלווה הכי מעט, ובשוויון לפי סדר הרשימה. אף חניך/ה לא מקבל/ת
        שני שיעורים חופפים או צמודים. שיבוץ שכבר נשמר לא משתנה. <b>לא נלקחים בחשבון:</b> מגדר, מעבירי מכריכה לכריכה, ומי שמטפל/ת בשיעור. אחרי האישור אפשר לתקן כל שיעור ביד, למטה.
      </p>
      {refused.length > 0 && (
        <div role="alert" className="rounded-lg bg-bad/10 px-3 py-2 text-sm text-bad">
          <p className="font-bold">{refused.length === 1 ? "שיעור אחד לא נשמר:" : `${refused.length} שיעורים לא נשמרו:`}</p>
          <ul aria-label="לא נשמרו" className="mt-1 space-y-0.5">
            {refused.map((r) => (
              <li key={r.lessonId} data-refused-lesson={r.lessonId}>
                {r.line} — {r.reason}
              </li>
            ))}
          </ul>
        </div>
      )}
      {waiting === 0 ? (
        <p data-suggestion-empty className="text-sm">
          אין שיעור סגור שמחכה למלווה.
        </p>
      ) : roster.length === 0 ? (
        <p className="text-sm">{waiting === 1 ? "שיעור אחד מחכה" : `${waiting} שיעורים מחכים`} למלווה. קודם מכניסים את רשימת החניכים.</p>
      ) : (
        <>
          <p role="status" className="text-sm">
            {waiting === 1 ? "שיעור אחד מחכה למלווה" : `${waiting} שיעורים מחכים למלווה`}
            {suggestion.picks.length < waiting && ` · ההצעה ממלאת ${suggestion.picks.length}`}
          </p>
          {suggestion.picks.length > 0 && (
            <Fold title="ההצעה" hint={suggestion.picks.length === 1 ? "שיעור אחד" : `${suggestion.picks.length} שיעורים`} defaultOpen>
              <table aria-label="ההצעה" className="w-full border-collapse text-start text-sm">
                <thead>
                  <tr className={TABLE_HEAD}>
                    <th scope="col" className={`${TABLE_TH} px-2 py-1.5`}>
                      שיעור
                    </th>
                    <th scope="col" className={`${TABLE_TH} px-2 py-1.5`}>
                      מלווה
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {suggestion.picks.map((p) => {
                    const v = views.get(p.lessonId);
                    return (
                      <tr key={p.lessonId} data-suggested-lesson={p.lessonId} className={`${TABLE_ROW} align-top`}>
                        <th scope="row" className="px-2 py-1.5 text-start font-normal">
                          {v && (
                            <>
                              {DAY_NAMES[v.lesson.day]} <bdi dir="ltr">{fmtRange(v.lesson.start_min, v.lesson.end_min)}</bdi> · {v.speaker}
                            </>
                          )}
                        </th>
                        <td className={`px-2 py-1.5 ${TABLE_KEY}`}>{names.get(p.rosterId)}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </Fold>
          )}
          {suggestion.unfilled.length > 0 && (
            <div className="text-sm">
              <p>אין מלווה פנוי/ה בלי חפיפה ל{suggestion.unfilled.length === 1 ? "שיעור אחד" : `-${suggestion.unfilled.length} שיעורים`}:</p>
              <ul aria-label="בלי מלווה פנוי/ה" className="list-disc ps-5">
                {suggestion.unfilled.map((id) => {
                  const v = views.get(id);
                  return (
                    <li key={id}>
                      {v && (
                        <>
                          {DAY_NAMES[v.lesson.day]} <bdi dir="ltr">{fmtRange(v.lesson.start_min, v.lesson.end_min)}</bdi> · {v.speaker}
                        </>
                      )}
                    </li>
                  );
                })}
              </ul>
            </div>
          )}
          {suggestion.picks.length > 0 &&
            (canEdit ? (
              <Button kind="primary" busy={progress != null} busyLabel={progress ? `שומר… ${progress.done} מתוך ${progress.of}` : "שומר…"} onClick={() => void approve()} aria-label="אישור ההצעה">
                אישור
              </Button>
            ) : (
              <p className="text-sm text-ink-soft">המחזור בארכיון: רק המדריכים משבצים בו.</p>
            ))}
        </>
      )}
    </section>
  );
}
