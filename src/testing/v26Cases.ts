// v26's direct writes have no engine: the SQL guard and the browser's cleaner are the twins, and these cases are what
// both must answer — tests/sql/v26.test.ts runs them through the guards (as an edition's admin, or its logistics
// member), src/data/recommendations.test.ts through the cleaners. Synthetic only.

/** Who «מוצע ל-» names, by the part they play in the edition (the SQL test maps each to its member row). */
export type SuggestedKey = "t1" | "t2" | "off" | "logistics" | "admin" | "other";

export interface RecommendationCase {
  priority: unknown;
  note: string | null;
  suggested: SuggestedKey | null;
  /**
   * The row is there already, suggested to `stored` — valid when it was written; the member deactivated or moved to
   * another role since — and the write is its UPDATE. «מוצע ל-» is checked only when it changes (absent: a new row).
   */
  stored?: SuggestedKey | null;
  /** "ok:<priority>:<note or ->" — what was kept (with `stored`: then ":<who it is suggested to, or ->") — or the refusal's code. */
  expect: string;
}

const LONG = "א".repeat(300);

export const RECOMMENDATION_CASES: readonly RecommendationCase[] = [
  { priority: "high", note: null, suggested: null, expect: "ok:high:-" },
  { priority: "normal", note: "  רעיון   ליום   שני  ", suggested: "t1", expect: "ok:normal:רעיון ליום שני" },
  { priority: "normal", note: "   ", suggested: "t2", expect: "ok:normal:-" },
  { priority: "high", note: LONG, suggested: null, expect: `ok:high:${LONG}` },
  { priority: "high", note: `${LONG}ב`, suggested: null, expect: "bad_value" },
  { priority: "urgent", note: null, suggested: null, expect: "bad_value" },
  { priority: null, note: null, suggested: null, expect: "bad_value" },
  { priority: "high", note: "להתקשר ל-000-000-0061", suggested: null, expect: "contact_in_text" },
  { priority: "high", note: "לכתוב ל-someone@example.org", suggested: null, expect: "contact_in_text" },
  // the order of the checks: the priority, the note, then «מוצע ל-»
  { priority: "x", note: "להתקשר ל-000-000-0061", suggested: "logistics", expect: "bad_value" },
  { priority: "high", note: "להתקשר ל-000-000-0061", suggested: "logistics", expect: "contact_in_text" },
  { priority: "high", note: null, suggested: "off", expect: "bad_suggested_to" },
  { priority: "high", note: null, suggested: "logistics", expect: "bad_suggested_to" },
  { priority: "high", note: null, suggested: "admin", expect: "bad_suggested_to" },
  { priority: "high", note: null, suggested: "other", expect: "bad_suggested_to" },
  // a member who left content after the row was written: the row stays editable — kept as it is, cleared, or moved on
  { priority: "normal", note: "עודכן", suggested: "off", stored: "off", expect: "ok:normal:עודכן:off" },
  { priority: "high", note: null, suggested: "logistics", stored: "logistics", expect: "ok:high:-:logistics" },
  { priority: "high", note: null, suggested: null, stored: "off", expect: "ok:high:-:-" },
  { priority: "high", note: null, suggested: "t1", stored: "off", expect: "ok:high:-:t1" },
  { priority: "high", note: null, suggested: "logistics", stored: "off", expect: "bad_suggested_to" },
  { priority: "high", note: "להתקשר ל-000-000-0061", suggested: "off", stored: "off", expect: "contact_in_text" },
];

/** Who an area's owner would be: the edition's logistics member or «צוות לוגיסטיקה», or anyone else. */
export type OwnerKey = "logistics" | "staff" | "content" | "admin" | "other";

export interface AreaOwnerCase {
  area: string;
  member: OwnerKey;
  expect: string;
}

export const AREA_OWNER_CASES: readonly AreaOwnerCase[] = [
  { area: "rota", member: "logistics", expect: "ok" },
  { area: "speakers", member: "staff", expect: "ok" },
  { area: "prints", member: "content", expect: "bad_area_owner" },
  { area: "staff", member: "admin", expect: "bad_area_owner" },
  { area: "trainees", member: "other", expect: "bad_area_owner" },
  { area: "kitchen", member: "logistics", expect: "bad_value" },
  { area: "kitchen", member: "content", expect: "bad_value" },
];
