// v26's direct writes against the real database (supabase/schema.sql «v26»): the staff's recommendations, the logistics
// areas' owners and each member's visit to the logistics home — RLS and the guards decide; every write asks a row back
// (`.select`), so a write RLS silently drops comes back as a refusal, never as «ok». Cleaned first by the browser's twins
// of the guards (src/data/recommendations.ts). A refusal is a CommandError with a code from src/errors.ts.
import type { PostgrestError, SupabaseClient } from "@supabase/supabase-js";
import type { AreaOwner, TeamMember } from "../domain/types";
import { CommandError } from "./commands";
import { cleanAreaOwner, cleanRecommendation, type LogisticsHomePort, type RecommendationFields, type RecommendationsPort } from "./recommendations";
import { refusal } from "./supabaseSettings";

type Q = PromiseLike<{ data: unknown; error: PostgrestError | null }>;

/** The rows a write answered; an error is the contract's refusal. */
async function got(q: Q): Promise<unknown[]> {
  const { data, error } = await q;
  if (error) throw refusal(error);
  return Array.isArray(data) ? data : [];
}

export class SupabaseRecommendations implements RecommendationsPort {
  constructor(private readonly sb: SupabaseClient) {}

  async set(editionId: number, speakerId: number, fields: RecommendationFields, team: readonly Pick<TeamMember, "id" | "role">[], stored?: number | null): Promise<void> {
    const v = cleanRecommendation(fields, team, stored);
    const update = () => this.sb.from("speaker_recommendations").update(v).eq("edition_id", editionId).eq("speaker_id", speakerId).select("id");
    if ((await got(update())).length > 0) return;
    const { error } = await this.sb.from("speaker_recommendations").insert({ edition_id: editionId, speaker_id: speakerId, ...v }).select("id");
    if (!error) return;
    // recommended from another device meanwhile: this write is an update of it after all
    if (error.code === "23505" && (await got(update())).length > 0) return;
    throw refusal(error);
  }

  async clear(editionId: number, speakerId: number): Promise<void> {
    const gone = await got(this.sb.from("speaker_recommendations").delete().eq("edition_id", editionId).eq("speaker_id", speakerId).select("id"));
    if (gone.length > 0) return;
    // nothing deleted: none there (nothing to do), or one RLS kept from this caller (the team reads it, the admins delete it)
    const still = await got(this.sb.from("speaker_recommendations").select("id").eq("edition_id", editionId).eq("speaker_id", speakerId));
    if (still.length > 0) throw new CommandError("forbidden");
  }
}

export class SupabaseLogisticsHome implements LogisticsHomePort {
  constructor(private readonly sb: SupabaseClient) {}

  async setAreaOwner(editionId: number, area: AreaOwner["area"], memberId: number | null, team: readonly Pick<TeamMember, "id" | "role">[]): Promise<void> {
    if (memberId == null) {
      const gone = await got(this.sb.from("logistics_area_owners").delete().eq("edition_id", editionId).eq("area", area).select("area"));
      if (gone.length > 0) return;
      const still = await got(this.sb.from("logistics_area_owners").select("area").eq("edition_id", editionId).eq("area", area));
      if (still.length > 0) throw new CommandError("forbidden");
      return;
    }
    const v = cleanAreaOwner(area, memberId, team);
    const update = () => this.sb.from("logistics_area_owners").update({ member_id: v.member_id }).eq("edition_id", editionId).eq("area", v.area).select("area");
    if ((await got(update())).length > 0) return;
    const { error } = await this.sb.from("logistics_area_owners").insert({ edition_id: editionId, area: v.area, member_id: v.member_id }).select("area");
    if (!error) return;
    if (error.code === "23505" && (await got(update())).length > 0) return;
    throw refusal(error);
  }

  async lastVisit(editionId: number): Promise<string | null> {
    // the policy lets me read my own row only
    const rows = (await got(this.sb.from("logistics_visits").select("visited_at").eq("edition_id", editionId))) as { visited_at: string }[];
    return rows[0]?.visited_at ? new Date(rows[0].visited_at).toISOString() : null;
  }

  async markVisit(editionId: number): Promise<void> {
    // the time is the database's (app.logistics_visits_guard), whatever is sent; the member is mine
    const update = () => this.sb.from("logistics_visits").update({ visited_at: new Date().toISOString() }).eq("edition_id", editionId).select("member_id");
    if ((await got(update())).length > 0) return;
    const { error } = await this.sb.from("logistics_visits").insert({ edition_id: editionId }).select("member_id");
    if (!error) return;
    if (error.code === "23505" && (await got(update())).length > 0) return;
    throw refusal(error);
  }
}
