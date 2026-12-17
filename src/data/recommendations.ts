// v26 — what the speaker-first week adds beside the grid (supabase/schema.sql «v26»; DECISIONS «גרסה 26»): the staff's
// recommendations (`port.recommendations`) and the logistics home's area owners and visits (`port.logisticsHome`). All
// three are direct writes under RLS with a guard each, like «הגדרות» and «ידע»: no engine — the guard and the cleaners
// below are the twins, refusing with the same codes (src/testing/v26Cases.ts holds the cases both answer). Two
// implementations each: Supabase* (src/data/supabaseRecommendations.ts) and Demo* (src/data/demoRecommendations.ts).
import { hasContact } from "../import/phone";
import type { AreaOwner, Edition, RecommendationPriority, TeamMember } from "../domain/types";
import { CommandError } from "./commands";
import { asText, cleanLine } from "./speakerRules";
import { isLogisticsRole } from "./types";

const fail = (code: string): never => {
  throw new CommandError(code);
};

export const RECOMMENDATION_NOTE_MAX = 300;
export const PRIORITIES: readonly RecommendationPriority[] = ["high", "normal"];
/** The words on screen: «בעדיפות» (high) and «מומלץ/ת» (normal). */
export const PRIORITY_LABEL: Record<RecommendationPriority, string> = { high: "בעדיפות", normal: "מומלץ/ת" };

/** What the staff write about a speaker: a priority, a short note, «מוצע ל-» (one content member, or nobody). */
export interface RecommendationFields {
  priority: RecommendationPriority;
  note: string | null;
  suggested_to: number | null;
}

/**
 * app.speaker_recommendations_guard in the browser, in its order: the priority (`bad_value`), the note (one line ≤ 300 —
 * `bad_value`; a phone or an e-mail — `contact_in_text`), then «מוצע ל-»: an active content member of the edition
 * (`team` — the edition's active members and the all-editions ones, as public.team gives them) or `bad_suggested_to`.
 * `stored` is the row's «מוצע ל-» as it is (absent: a new row): left as it is, it is not checked — a row whose member
 * has since left content stays editable, as the guard checks it only when it changes.
 */
export function cleanRecommendation(
  f: { priority: unknown; note: unknown; suggested_to: unknown },
  team: readonly Pick<TeamMember, "id" | "role">[],
  stored?: number | null,
): RecommendationFields {
  if (typeof f.priority !== "string" || !(PRIORITIES as readonly string[]).includes(f.priority)) fail("bad_value");
  const note = cleanLine(asText(f.note), RECOMMENDATION_NOTE_MAX);
  if (note != null && hasContact(note)) fail("contact_in_text");
  const to = f.suggested_to ?? null;
  if (to != null && (stored === undefined || to !== stored) && !team.some((t) => t.id === to && t.role === "content")) fail("bad_suggested_to");
  return { priority: f.priority as RecommendationPriority, note, suggested_to: to as number | null };
}

/** Who writes recommendations — the policies: an admin of the edition (a global admin too) while it is neither an archive nor archived. */
export function mayRecommend(actor: { isAdmin: boolean; memberId: number }, edition: Pick<Edition, "kind" | "status">): boolean {
  return actor.memberId !== -1 && actor.isAdmin && edition.kind !== "archive" && edition.status !== "archived";
}

export interface RecommendationsPort {
  /**
   * The speaker recommended for the edition — a new row, or the speaker's row changed (one per speaker and edition).
   * Cleaned first (cleanRecommendation, with the edition's `team` and `stored` — the row's «מוצע ל-» as the screen holds
   * it; absent for a new row). Refusals: `forbidden` (not an admin of a live edition), `bad_value`, `contact_in_text`,
   * `bad_suggested_to`, `speaker_retired`.
   */
  set(editionId: number, speakerId: number, fields: RecommendationFields, team: readonly Pick<TeamMember, "id" | "role">[], stored?: number | null): Promise<void>;
  /** No longer recommended (no row: nothing). `forbidden` for anyone who may not write it. */
  clear(editionId: number, speakerId: number): Promise<void>;
}

/** The five logistics areas (src/screens/logistics/areas.ts) — the table's CHECK and the guard's list. */
export const AREA_KEYS: readonly AreaOwner["area"][] = ["speakers", "rota", "staff", "trainees", "prints"];

/** A member who may own an area: an active logistics-role member of the edition (or of every edition) — `team` as public.team gives it. */
export function mayOwnArea(memberId: number, team: readonly Pick<TeamMember, "id" | "role">[]): boolean {
  return team.some((t) => t.id === memberId && isLogisticsRole(t.role));
}

/** app.logistics_area_owners_guard in the browser, in its order: the area (`bad_value`), then the owner (`bad_area_owner`). */
export function cleanAreaOwner(area: unknown, memberId: number, team: readonly Pick<TeamMember, "id" | "role">[]): AreaOwner {
  if (typeof area !== "string" || !(AREA_KEYS as readonly string[]).includes(area)) fail("bad_value");
  if (!mayOwnArea(memberId, team)) fail("bad_area_owner");
  return { area: area as AreaOwner["area"], member_id: memberId };
}

export interface LogisticsHomePort {
  /**
   * Who answers for an area (null: nobody). The rota's writers (app.may_write_rota: the edition's admins, its logistics
   * roles while live) — else `forbidden`; cleaned first (cleanAreaOwner).
   */
  setAreaOwner(editionId: number, area: AreaOwner["area"], memberId: number | null, team: readonly Pick<TeamMember, "id" | "role">[]): Promise<void>;
  /** When I last opened the logistics home (my own row; ISO UTC), or null — the first time. */
  lastVisit(editionId: number): Promise<string | null>;
  /** I opened it now (the database's clock). A member of no edition: `not_member`. */
  markVisit(editionId: number): Promise<void>;
}
