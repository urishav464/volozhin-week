// One group's card on /kk: its name (the book, or — before the book — its leaders), the author, the place, the leaders,
// the sign-ups against the capacity (behind their count; a registrar — v21: an admin, or logistics while live — moves
// one to another group or removes it), the books
// to order (a group with a book — or an order line its book left, to be seen and removed), and the admin's «עריכה» and
// «מחיקה».
import { useId, useMemo, useState } from "react";
import type { KkData, KkGroup } from "../../data/kk";
import type { DataPort } from "../../data/port";
import { LEADER_KIND_LABEL, groupName, leaderName, leadersOf } from "../../domain/kk";
import type { Week } from "../../domain/types";
import { errorMessage } from "../../errors";
import { Badge, Button, Confirm, Fold, useFocusBack } from "../settings/kit";
import { BookOrder } from "./BookOrder";
import { GroupForm } from "./GroupForm";
import type { Act } from "./parts";

export function GroupCard({
  g,
  groups,
  week,
  kk,
  admin,
  registrar,
  books,
  busy,
  act,
  port,
}: {
  g: KkGroup;
  groups: KkGroup[];
  week: Week;
  kk: KkData;
  /** Builds the group: «עריכה», «מחיקה» (the edition's admins). */
  admin: boolean;
  /** Moves and removes a sign-up (kk_place, kk_unplace — mayRegisterKk). */
  registrar: boolean;
  books: boolean;
  busy: string | null;
  act: Act;
  port: DataPort;
}) {
  const [editing, setEditing] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  // the form or the confirm closed: the button that opened it has the focus back
  const focusBack = useFocusBack();
  const names = useMemo(() => new Map(week.roster.map((r) => [r.id, r.full_name])), [week.roster]);
  const name = groupName(g, kk, week.roster);
  const leaders = leadersOf(kk, g.id);
  const signups = kk.signups.filter((s) => s.group_id === g.id).sort((a, b) => (names.get(a.roster_id) ?? "").localeCompare(names.get(b.roster_id) ?? "", "he"));
  const full = g.capacity != null && signups.length >= g.capacity;
  const count = g.capacity != null ? `נרשמו ${signups.length} מתוך ${g.capacity}` : signups.length === 1 ? "נרשם/ה אחד/ת" : `נרשמו ${signups.length}`;
  const others = groups.filter((x) => x.id !== g.id).map((x) => ({ id: x.id, name: groupName(x, kk, week.roster) }));

  if (editing) {
    return (
      <GroupForm
        week={week}
        kk={kk}
        title={`עריכה · ${name}`}
        initial={{ g, leaders }}
        busy={busy === `edit-${g.id}`}
        onCancel={() => {
          setEditing(false);
          focusBack.back("edit");
        }}
        onSave={async (fields, onRefused) => {
          const ok = await act(`edit-${g.id}`, () => port.kk.updateGroup(g.id, fields), "הקבוצה נשמרה", onRefused);
          if (ok) {
            setEditing(false);
            focusBack.back("edit");
          }
        }}
      />
    );
  }
  return (
    <article aria-label={name} data-kk-group={g.id} className="space-y-2 rounded-xl border border-line bg-card p-3 shadow-sm sm:p-4">
      <div className="flex flex-wrap items-start gap-x-2 gap-y-1">
        <div className="min-w-0 flex-1 basis-48">
          <h4 className="font-display text-[17px] font-extrabold leading-snug text-navy break-words">
            {name}
            {g.author && <span className="font-normal text-ink-soft"> — {g.author}</span>}
          </h4>
          <p className="text-sm text-ink-soft break-words">
            {[g.place ?? "עוד אין מרחב", leaders.length ? `מעבירים: ${leaders.map((x) => `${leaderName(x, week.roster)} (${LEADER_KIND_LABEL[x.kind]})`).join(", ")}` : "עוד אין מעבירים"].join(" · ")}
          </p>
        </div>
        <div className="flex flex-wrap gap-1">
          {g.title == null && <Badge tone="accent">עוד לא מוצעת בקישור</Badge>}
          {g.title != null && g.capacity == null && <Badge tone="accent">אין תפוסה: לא מוצעת בקישור</Badge>}
          {!g.open && <Badge tone="muted">סגורה להרשמה</Badge>}
          {full && <Badge tone="neutral">מלאה</Badge>}
        </div>
      </div>
      {signups.length === 0 ? (
        <p className="text-sm font-bold" data-kk-count>
          {count}
        </p>
      ) : (
        // the names behind their count: open, the list — and for a registrar, moving one or removing them
        <Fold title={<span data-kk-count>{count}</span>} size="sm">
          <ul aria-label={`הנרשמים · ${name}`} className="divide-y divide-sage/60 border-y border-sage/60">
            {signups.map((s) => (
              <SignupItem
                key={s.id}
                name={names.get(s.roster_id) ?? "חניך/ה שנמחק/ה"}
                via={s.via}
                group={name}
                others={others}
                registrar={registrar}
                moveBusy={busy === `move-${s.id}`}
                removeBusy={busy === `remove-${s.id}`}
                onMove={(to) => act(`move-${s.id}`, () => port.kk.place(to, s.roster_id), "ההרשמה הועברה")}
                onRemove={() => act(`remove-${s.id}`, () => port.kk.unplace(week.edition.id, s.roster_id), "ההרשמה הוסרה")}
              />
            ))}
          </ul>
        </Fold>
      )}
      {/* a book cleared after its order keeps the order (as «לוגיסטיקה ← ספרים» lists it): shown, to remove — new copies wait for a book (`no_book`) */}
      {(g.title != null || kk.orders.some((o) => o.group_id === g.id)) && <BookOrder g={g} kk={kk} signed={signups.length} leaders={leaders.length} editable={books} folded busy={busy} act={act} port={port} />}
      {problem && (
        <p role="alert" className="text-sm text-bad">
          {problem}
        </p>
      )}
      {admin &&
        (deleting ? (
          <Confirm
            text={
              <>
                למחוק את הקבוצה <b>{name}</b>?{signups.length > 0 && " יש בה נרשמים: קודם מעבירים אותם או מסירים."}
              </>
            }
            confirm="מחיקה"
            busy={busy === `delete-${g.id}`}
            onConfirm={() =>
              void act(`delete-${g.id}`, () => port.kk.deleteGroup(g.id), "הקבוצה נמחקה", (code) => {
                if (code !== "group_has_signups") return false;
                setProblem(errorMessage(code));
                return true;
              }).then((ok) => {
                setDeleting(false);
                if (!ok) focusBack.back("delete");
              })
            }
            onCancel={() => {
              setDeleting(false);
              focusBack.back("delete");
            }}
          />
        ) : (
          <div className="flex flex-wrap gap-1">
            <Button
              ref={focusBack.ref("edit")}
              onClick={() => {
                setProblem(null);
                setEditing(true);
              }}
              aria-label={`עריכה: ${name}`}
            >
              עריכה
            </Button>
            <Button
              ref={focusBack.ref("delete")}
              kind="danger"
              onClick={() => {
                setProblem(null);
                setDeleting(true);
              }}
              aria-label={`מחיקה: ${name}`}
            >
              מחיקה
            </Button>
          </div>
        ))}
    </article>
  );
}

/**
 * One sign-up: the name and how it came; for a registrar, a move to another group and «הסרה» (asked first). The select only
 * picks the group (a closed select changes on an arrow key): «העברה» moves.
 */
function SignupItem({
  name,
  via,
  group,
  others,
  registrar,
  moveBusy,
  removeBusy,
  onMove,
  onRemove,
}: {
  name: string;
  via: "link" | "staff";
  /** The group it is in, by its name on screen. */
  group: string;
  others: { id: number; name: string }[];
  registrar: boolean;
  moveBusy: boolean;
  removeBusy: boolean;
  onMove: (to: number) => Promise<boolean>;
  onRemove: () => Promise<boolean>;
}) {
  const id = useId();
  const [removing, setRemoving] = useState(false);
  // the group picked to move to, while it is still one of the others
  const [to, setTo] = useState("");
  const target = others.some((x) => String(x.id) === to) ? to : "";
  // «ביטול» (or a refusal) takes the confirm away: «הסרה» takes the focus back; a move refused, «העברה» has it back
  const focusBack = useFocusBack();
  return (
    <li className="flex flex-wrap items-center gap-x-2 gap-y-1 px-2 py-1">
      <span className="min-w-0 flex-1 basis-32 break-words">
        {name} <span className="text-xs text-ink-soft">{via === "link" ? "· בקישור" : "· שובץ/ה בידי הצוות"}</span>
      </span>
      {registrar &&
        (removing ? (
          <div className="w-full">
            <Confirm
              text={
                <>
                  להסיר את ההרשמה של <b>{name}</b>?
                </>
              }
              confirm="הסרה"
              busy={removeBusy}
              onConfirm={() =>
                void onRemove().then((ok) => {
                  setRemoving(false);
                  if (!ok) focusBack.back();
                })
              }
              onCancel={() => {
                setRemoving(false);
                focusBack.back();
              }}
            />
          </div>
        ) : (
          <span className="flex flex-wrap items-center gap-1">
            {others.length > 0 && (
              <>
                <label htmlFor={`${id}-m`} className="sr-only">
                  העברה של {name} לקבוצה אחרת
                </label>
                <select
                  id={`${id}-m`}
                  value={target}
                  disabled={moveBusy}
                  onChange={(e) => setTo(e.target.value)}
                  className="min-h-11 max-w-48 rounded-lg border border-line bg-card px-2 text-sm hover:border-ink-faint focus:border-navy disabled:bg-paper-light disabled:text-ink-soft"
                >
                  <option value="">{`בקבוצה: ${group}`}</option>
                  {others.map((x) => (
                    <option key={x.id} value={x.id}>
                      {`העברה ל: ${x.name}`}
                    </option>
                  ))}
                </select>
                <Button
                  ref={focusBack.ref("move")}
                  disabled={target === ""}
                  keepFocus
                  busy={moveBusy}
                  onClick={() => void onMove(Number(target)).then((ok) => !ok && focusBack.back("move"))}
                  aria-label={`העברה: ${name}`}
                >
                  העברה
                </Button>
              </>
            )}
            <Button ref={focusBack.ref()} kind="danger" onClick={() => setRemoving(true)} aria-label={`הסרה: ${name}`}>
              הסרה
            </Button>
          </span>
        ))}
    </li>
  );
}
