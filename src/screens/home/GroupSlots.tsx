// «המשבצות שלנו» on a trainee's home: the content group they are in (src/domain/contentGroups.ts) — who is in it, its
// topics, and its slots by day: the hour, the topic to bring, and what is there now. To read only; hidden when the
// edition has no groups, or the trainee is in none.
import { useMemo } from "react";
import { Link } from "react-router";
import { myGroup } from "../../domain/contentGroups";
import { DAYS, DAY_NAMES, fmtRange } from "../../domain/time";
import type { Week } from "../../domain/types";
import { CARD, LINK } from "./parts";

const state = (lessons: { state: string }[]) => (lessons.length === 0 ? "פנוי" : lessons.some((l) => l.state === "closed") ? "נסגר" : "בתהליך");

export function GroupSlots({ week, memberId }: { week: Week; memberId: number }) {
  const mine = useMemo(() => myGroup(week, memberId), [week, memberId]);
  if (!mine) return null;
  const { group, slots } = mine;
  const names = group.members.map((id) => week.team.find((t) => t.id === id)?.display_name).filter(Boolean);
  return (
    <section aria-labelledby="home-group" data-home-part="group" className={`${CARD} space-y-3`}>
      <div>
        <h3 id="home-group" className="font-display text-xl font-bold text-navy">
          המשבצות שלנו: {group.name} <span className="text-base font-normal tabular-nums text-ink-soft">{slots.length}</span>
        </h3>
        {names.length > 0 && <p className="text-ink">{names.join(", ")}</p>}
        <p className="text-ink">
          <span className="font-bold">נושאים:</span> {group.topics.length > 0 ? group.topics.join(" · ") : "TBD"}
        </p>
      </div>
      <div className="grid gap-x-6 gap-y-3 sm:grid-cols-2">
        {DAYS.map((day) => {
          const list = slots.filter((s) => s.day === day);
          if (list.length === 0) return null;
          return (
            <div key={day}>
              <h4 className="font-bold text-ink">יום {DAY_NAMES[day]}</h4>
              <ul className="divide-y divide-line">
                {list.map((s) => (
                  <li key={s.row.id} data-group-slot={`${day}:${s.row.start_min}`} className="flex items-baseline gap-3 py-1.5">
                    <bdi dir="ltr" className="shrink-0 font-bold tabular-nums text-navy">
                      {fmtRange(s.row.start_min, s.row.end_min)}
                    </bdi>
                    <span className="min-w-0 flex-1 text-ink">{s.topic ?? "נושא TBD"}</span>
                    <span className="shrink-0 text-sm text-ink-soft">{state(s.lessons)}</span>
                  </li>
                ))}
              </ul>
            </div>
          );
        })}
      </div>
      <p>
        <Link to="/week" className={LINK}>
          לראות אותן בלו״ז
        </Link>
      </p>
    </section>
  );
}
