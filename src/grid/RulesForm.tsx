// The edition's rules, an edition admin's — the grid's two (v13) and, beside them, «תקוע»'s days (v26): one form, one
// set_grid_rules call that sends all three (an empty field = its «הצעה» default). In the day panel's «כללי הרשת» fold and
// in «הגדרות ← תבניות».
import { useState } from "react";
import type { GridRules } from "../data/commands";
import { STALE_DAYS } from "../domain/pipeline";
import type { EditionSettings } from "../domain/types";
import { DEFAULT_GENDER_TOLERANCE } from "../rules/balance";
import { DEFAULT_MAX_CATEGORY_PER_DAY } from "../rules/warnings";
import { Button, INPUT } from "../screens/settings/kit";

export function RulesForm({ settings: s, onRules }: { settings: EditionSettings; onRules: (rules: GridRules) => Promise<boolean> }) {
  const [tol, setTol] = useState(s.gender_tolerance == null ? "" : String(s.gender_tolerance));
  const [max, setMax] = useState(s.max_category_per_day == null ? "" : String(s.max_category_per_day));
  const [stale, setStale] = useState(s.stale_days == null ? "" : String(s.stale_days));
  const [busy, setBusy] = useState(false);
  const num = (v: string) => (v.trim() === "" ? null : Number(v));
  const ok = (v: string, lo: number, hi: number) => v.trim() === "" || (Number.isInteger(Number(v)) && Number(v) >= lo && Number(v) <= hi);
  const valid = ok(tol, 0, 5) && ok(max, 1, 10) && ok(stale, 1, 60);
  return (
    <>
      <div className="grid grid-cols-1 gap-3 text-sm sm:grid-cols-3">
        <label className="flex flex-col gap-1">
          <span className="text-[13px] text-ink-soft">הפרש מותר ביום בין מרצות למרצים</span>
          <input type="number" inputMode="numeric" min={0} max={5} value={tol} placeholder={`${DEFAULT_GENDER_TOLERANCE} (הצעה)`} onChange={(e) => setTol(e.target.value)} className={INPUT} />
        </label>
        <label className="flex flex-col gap-1">
          <span className="text-[13px] text-ink-soft">לכל היותר מאותו נושא ביום</span>
          <input type="number" inputMode="numeric" min={1} max={10} value={max} placeholder={`${DEFAULT_MAX_CATEGORY_PER_DAY} (הצעה)`} onChange={(e) => setMax(e.target.value)} className={INPUT} />
        </label>
        <label className="flex flex-col gap-1">
          <span className="text-[13px] text-ink-soft">«תקוע» אחרי כמה ימים בלי תזוזה</span>
          <input type="number" inputMode="numeric" min={1} max={60} value={stale} placeholder={`${STALE_DAYS} (הצעה)`} onChange={(e) => setStale(e.target.value)} className={INPUT} />
        </label>
      </div>
      <div className="mt-3 flex items-center gap-3">
        <Button
          busy={busy}
          disabled={!valid}
          onClick={async () => {
            setBusy(true);
            await onRules({ gender_tolerance: num(tol), max_category_per_day: num(max), stale_days: num(stale) });
            setBusy(false);
          }}
        >
          שמירה
        </Button>
        {/* the ranges matter only when a value is out of them («שמירה» is off then) */}
        <p className="text-[13px] text-ink-soft">
          ריק = הצעה.
          {!valid && <span className="font-semibold text-bad"> הפרש 0–5, נושאים 1–10, ימים 1–60.</span>}
        </p>
      </div>
    </>
  );
}
