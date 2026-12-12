// v21's scenarios (docs/CONTRACT.md «v21 — who writes escorts, the roster and מכריכה לכריכה's registration»): logistics
// assign escorts (app.require_escort_writer ≡ Engine.requireEscortWriter), and run מכריכה לכריכה's registration — the
// window, placing, unplacing, the sign-up link (app.require_kk_registrar ≡ Engine.requireKkRegistrar) — but never build
// a group, nor issue or revoke an escort's or the schedule's link; content none of the registration; an archived
// edition its admins' alone. Every step pinned (`is`), so a twin that agrees with the other on a WRONG answer still
// fails. (The roster's RLS has no engine twin here: DemoSettings ≡ the policies, src/data/demoV21.test.ts and
// tests/sql/v21.test.ts.) Synthetic only.
import { addDays, israelDate } from "../../src/domain/israelTime";
import type { Step } from "./fixture";

const NOW = Date.now();
const isoIn = (days: number) => new Date(NOW + days * 86_400_000).toISOString();
const dateIn = (days: number) => addDays(israelDate(new Date(NOW).toISOString()), days);

export const V21: Record<string, Step[]> = {
  "v21 escorts: logistics assign — an archived edition's admins alone": [
    { as: "A", propose: "אלפא", cell: [1, 510, 600], is: "ok" },
    { as: "A", close: "אלפא", at: [1, 510], is: "ok" },
    { as: "L", escort: [1, 510], trainee: "חניכה לדוגמה", selfIntro: false, note: "הערה לדוגמה", is: "ok" },
    { as: "L", escort: [1, 510], trainee: "חניך לדוגמה", selfIntro: false, is: "ok" },
    { as: "L", escort: [1, 510], trainee: "חניך לדוגמה", selfIntro: false, staleBy: 1, is: "stale" },
    { as: "B", escort: [1, 510], trainee: null, selfIntro: true, is: "ok" }, // content, as before
    { archive: true },
    { as: "L", escort: [1, 510], trainee: "חניכה לדוגמה", selfIntro: false, is: "archived" },
    { as: "A", escort: [1, 510], trainee: "חניכה לדוגמה", selfIntro: false, is: "archived" },
    { as: "E", escort: [1, 510], trainee: "חניכה לדוגמה", selfIntro: false, is: "ok" },
  ],

  "v21 מכריכה לכריכה: logistics run the registration — the window, placing, the sign-up link — never the groups; an archived edition its admins'": [
    { as: "E", kkAdd: "א", fields: { title: "ספר א", place: "הדשא", capacity: 3 }, is: "ok" },
    { as: "E", kkAdd: "ב", fields: { title: "ספר ב", place: "הספרייה", capacity: 3 }, is: "ok" },
    // building the groups stays the admins'
    { as: "L", kkAdd: "ג", fields: { title: "ספר ג" }, is: "forbidden" },
    { as: "L", kkUpdate: "א", patch: { capacity: 4 }, is: "forbidden" },
    { as: "L", kkDelete: "ב", is: "forbidden" },
    // the window
    { as: "A", kkWindow: [isoIn(-1), isoIn(3)], is: "forbidden" },
    { as: "L", kkWindow: [isoIn(3), isoIn(1)], is: "bad_value" },
    { as: "L", kkWindow: [isoIn(-1), isoIn(3)], is: "ok" },
    // the sign-up link — the other links stay the admins'
    { as: "A", issue: "kk_signup", name: "x", is: "forbidden" },
    { as: "L", issue: "kk_signup", name: "k", is: "ok" },
    { as: "L", issue: "schedule", name: "x", is: "forbidden" },
    { as: "L", issue: "escort", trainee: "חניכה לדוגמה", name: "x", is: "forbidden" },
    { as: "L", issue: "poster", name: "x", is: "forbidden" }, // who first: nothing said about the scope
    { as: "E", issue: "schedule", name: "s", is: "ok" },
    { as: "L", revoke: "s", is: "forbidden" },
    { anon: "kkSignup", token: "k", trainee: "חניך/ה שלישי/ת לדוגמה", group: "א" },
    // placing, moving, unplacing
    { as: "A", kkPlace: "ב", trainee: "חניך/ה שלישי/ת לדוגמה", is: "forbidden" },
    { as: "L", kkPlace: "ב", trainee: "חניך/ה שלישי/ת לדוגמה", is: "ok" }, // moved from א, via staff now
    { as: "L", kkPlace: "א", trainee: "חניך/ה רביעי/ת לדוגמה", is: "ok" },
    { as: "A", kkUnplace: "חניך/ה רביעי/ת לדוגמה", is: "forbidden" },
    { as: "L", kkUnplace: "חניך/ה רביעי/ת לדוגמה", is: "ok" },
    { as: "L", issue: "kk_signup", name: "k2", is: "ok" }, // replaces k
    { anon: "kkForm", token: "k" },
    { as: "L", revoke: "k2", is: "ok" },
    { as: "L", revoke: "k2", is: "ok" }, // already revoked: nothing
    { as: "E", issue: "kk_signup", name: "k3", is: "ok" },
    // an archived edition: its admins alone
    { archive: true },
    { as: "L", kkWindow: [null, null], is: "archived" },
    { as: "L", kkPlace: "א", trainee: "חניך/ה רביעי/ת לדוגמה", is: "archived" },
    { as: "L", kkUnplace: "חניך/ה שלישי/ת לדוגמה", is: "archived" },
    { as: "L", issue: "kk_signup", name: "x", is: "archived" },
    { as: "L", revoke: "k3", is: "archived" },
    { as: "A", kkWindow: [null, null], is: "forbidden" }, // content: never theirs, archived or not
    { as: "E", kkPlace: "א", trainee: "חניך/ה רביעי/ת לדוגמה", is: "ok" },
    { as: "E", revoke: "k3", is: "ok" },
    { as: "E", kkWindow: [null, null], is: "ok" },
  ],

  // the permissions review: the purge revoked every link — nobody opens a window or issues a link after it (`archived`)
  "v21 after the purge: no window, no placing, no link — logistics, the edition's admin, a global admin": [
    { as: "E", kkAdd: "א", fields: { title: "ספר א", place: "הדשא", capacity: 3 }, is: "ok" },
    { as: "L", issue: "kk_signup", name: "k", is: "ok" },
    { startDate: dateIn(-6) },
    { as: "admin", purge: "בדיקת התאמה" },
    { anon: "kkForm", token: "k" },
    { as: "L", kkWindow: [isoIn(-1), isoIn(400)], is: "archived" },
    { as: "L", issue: "kk_signup", name: "x", is: "archived" },
    { as: "L", kkPlace: "א", trainee: "חניך/ה רביעי/ת לדוגמה", is: "archived" },
    { as: "E", kkWindow: [null, null], is: "archived" },
    { as: "E", issue: "kk_signup", name: "x", is: "archived" },
    { as: "E", issue: "schedule", name: "x", is: "archived" },
    { as: "admin", issue: "escort", trainee: "חניכה לדוגמה", name: "x", is: "archived" },
    { as: "A", issue: "kk_signup", name: "x", is: "forbidden" }, // content: never theirs, told so first
    { anon: "kkForm", token: "k" },
  ],
};
