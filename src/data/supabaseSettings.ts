// The settings screens against the real database. Plain settings are direct
// table writes that RLS limits to admins; the default room and one's own name
// are functions (supabase/schema.sql, «Settings»). Every refusal comes back as
// a CommandError with a code from src/errors.ts — never a raw Postgres message.
import type { PostgrestError, SupabaseClient } from "@supabase/supabase-js";
import type { Category, DutyPhrase, Room, TeamMember } from "../domain/types";
import { cleanColor, cleanEditionPatch, cleanGender, cleanName, cleanNewEdition, cleanNewMember, cleanTraineeName } from "../settings/validate";
import { CommandError, type GridRules } from "./commands";
import {
  type EditionPatch, type EscortedLesson, type MemberPatch, type MemberRow, type NewEdition, type NewMember, type PurgeReport, type RosterEntry, type SettingsPort, type StartPreview, resort,
} from "./settings";
import { PortError } from "./types";

const MEMBER_COLUMNS = "id,email,display_name,gender,role,edition_id,active";
const ROOM_COLUMNS = "id,name,sort,is_default";

/**
 * Postgres → the contract's codes. `unique` names what a duplicate means for
 * this table. 42501 is RLS or a missing column grant: the screen offers only
 * what the caller may do, so reaching it means someone else's admin row.
 */
export function refusal(error: PostgrestError, unique = "duplicate"): Error {
  switch (error.code) {
    case "P0001":
      return new CommandError(error.message);
    case "23505":
      return new CommandError(unique);
    case "42501":
      return new CommandError("forbidden");
    case "23503":
      return new CommandError("in_use");
    case "23514":
    case "22P02":
    case "22007":
    case "22008":
      return new CommandError("bad_value");
    default:
      return new PortError(error.code ?? null, error.message);
  }
}

export class SupabaseSettings implements SettingsPort {
  constructor(private readonly sb: SupabaseClient) {}

  /** A write RLS may silently filter: no row back means "not yours to change". */
  private async one(q: PromiseLike<{ data: unknown; error: PostgrestError | null }>, unique?: string): Promise<void> {
    const { data, error } = await q;
    if (error) throw refusal(error, unique);
    if (!Array.isArray(data) || data.length === 0) throw new CommandError("forbidden");
  }

  private async rows<T>(q: PromiseLike<{ data: unknown; error: PostgrestError | null }>): Promise<T[]> {
    const { data, error } = await q;
    if (error) throw refusal(error);
    return (data ?? []) as T[];
  }

  private async rpc(fn: string, args: Record<string, unknown>): Promise<unknown> {
    const { data, error } = await this.sb.rpc(fn, args);
    if (error) throw refusal(error, fn === "start_edition" ? "edition_exists" : undefined);
    return data;
  }

  // ------------------------------------------------------------- מחזור

  async startEdition(e: NewEdition, opts: { deactivateTeam?: boolean } = {}): Promise<number> {
    const v = cleanNewEdition(e);
    return Number(
      await this.rpc("start_edition", { p_label: v.label, p_start_date: v.start_date, p_first_day_from: v.first_day_from, p_deactivate_team: opts.deactivateTeam === true }),
    );
  }

  async previewStart(deactivateTeam: boolean): Promise<StartPreview> {
    const p = (await this.rpc("start_edition_preview", { p_deactivate_team: deactivateTeam })) as StartPreview;
    const n = (v: unknown) => Number(v ?? 0);
    return {
      archive: (p.archive ?? []).map((e) => ({ id: Number(e.id), label: String(e.label) })),
      carry_from: p.carry_from ? { id: Number(p.carry_from.id), label: String(p.carry_from.label) } : null,
      grid_rows: n(p.grid_rows),
      milestones: n(p.milestones),
      confirm_template: p.confirm_template === true,
      call_template: p.call_template === true,
      duty_phrases: n(p.duty_phrases),
      rota_duties: n(p.rota_duties),
      rota_prep_tasks: n(p.rota_prep_tasks),
      rota_shifts: p.rota_shifts === true,
      rota_cohorts: n(p.rota_cohorts),
      rota_cohort_duties: n(p.rota_cohort_duties),
      rota_meal_items: n(p.rota_meal_items),
      rota_shop_runs: n(p.rota_shop_runs),
      rota_lodgings: n(p.rota_lodgings),
      titles: p.titles === true,
      deactivate: n(p.deactivate),
      admins_stay: n(p.admins_stay),
      stays: { speakers: n(p.stays?.speakers), categories: n(p.stays?.categories), fallen: n(p.stays?.fallen), notes: n(p.stays?.notes) },
    };
  }

  async purgeEdition(editionId: number, confirm: string): Promise<PurgeReport> {
    const r = (await this.rpc("purge_edition_private", { p_edition: editionId, p_confirm: confirm })) as Record<string, unknown>;
    return {
      transport_details: Number(r.transport_details ?? 0), import_notes: Number(r.import_notes ?? 0), links_revoked: Number(r.links_revoked ?? 0), link_hits: Number(r.link_hits ?? 0),
      rota_contacts: Number(r.rota_contacts ?? 0),
      purged_at: String(r.purged_at),
    };
  }

  async updateEdition(id: number, patch: EditionPatch): Promise<void> {
    await this.one(this.sb.from("editions").update(cleanEditionPatch(patch)).eq("id", id).select("id"));
  }

  // ------------------------------------------------------------- צוות

  async members(editionId: number | null): Promise<MemberRow[]> {
    const q = this.sb.from("members").select(MEMBER_COLUMNS);
    const filtered = editionId == null ? q.is("edition_id", null) : q.eq("edition_id", editionId);
    return (await this.rows<MemberRow>(filtered.order("display_name").order("id"))).map((m) => ({ ...m, id: Number(m.id), edition_id: m.edition_id == null ? null : Number(m.edition_id) }));
  }

  async team(editionId: number): Promise<TeamMember[]> {
    return ((await this.rpc("team", { p_edition: editionId })) as TeamMember[]).map((t) => ({ ...t, id: Number(t.id) }));
  }

  async addMember(m: NewMember): Promise<MemberRow> {
    const row = cleanNewMember(m);
    const { data, error } = await this.sb.from("members").insert(row).select(MEMBER_COLUMNS).single();
    if (error) throw refusal(error, "member_exists");
    const r = data as unknown as MemberRow;
    return { ...r, id: Number(r.id), edition_id: r.edition_id == null ? null : Number(r.edition_id) };
  }

  async updateMember(id: number, patch: MemberPatch): Promise<void> {
    // The four columns `authenticated` may UPDATE — an address or an edition never moves.
    const p: MemberPatch = {};
    if ("display_name" in patch) p.display_name = cleanName(patch.display_name, 80);
    if ("gender" in patch) p.gender = cleanGender(patch.gender);
    if ("role" in patch) p.role = patch.role;
    if ("active" in patch) p.active = patch.active;
    await this.one(this.sb.from("members").update(p).eq("id", id).select("id"), "member_exists");
  }

  async deleteMember(id: number): Promise<void> {
    await this.one(this.sb.from("members").delete().eq("id", id).select("id"));
  }

  async setMyProfile(p: { display_name: string; gender: "m" | "f" | null }): Promise<void> {
    await this.rpc("set_my_profile", { p_display_name: cleanName(p.display_name, 80), p_gender: cleanGender(p.gender) });
  }

  // ------------------------------------------------------------- חניכים

  async roster(editionId: number): Promise<RosterEntry[]> {
    return (await this.rows<RosterEntry>(this.sb.from("roster").select("id,full_name,name_key,gender").eq("edition_id", editionId).order("full_name"))).map((r) => ({ ...r, id: Number(r.id) }));
  }

  async addRoster(editionId: number, names: { full_name: string; gender: "m" | "f" | null }[]): Promise<number> {
    if (names.length === 0) return 0;
    const rows = names.map((n) => ({ edition_id: editionId, full_name: cleanTraineeName(n.full_name), gender: cleanGender(n.gender) }));
    // A name someone else added a moment ago is skipped, not an error.
    const { data, error } = await this.sb.from("roster").upsert(rows, { onConflict: "edition_id,name_key", ignoreDuplicates: true }).select("id");
    if (error) throw refusal(error, "roster_exists");
    return (data ?? []).length;
  }

  async updateRoster(id: number, patch: { full_name?: string; gender?: "m" | "f" | null }): Promise<void> {
    const p: { full_name?: string; gender?: "m" | "f" | null } = {};
    if ("full_name" in patch) p.full_name = cleanTraineeName(patch.full_name);
    if ("gender" in patch) p.gender = cleanGender(patch.gender);
    await this.one(this.sb.from("roster").update(p).eq("id", id).select("id"), "roster_exists");
  }

  async deleteRoster(id: number): Promise<void> {
    await this.one(this.sb.from("roster").delete().eq("id", id).select("id"));
  }

  async rosterEscorts(editionId: number, rosterId: number): Promise<EscortedLesson[]> {
    const rows = await this.rows<EscortedLesson>(
      this.sb.from("lessons").select("id,kind,day,start_min,end_min,title").eq("edition_id", editionId).eq("escort_roster_id", rosterId).order("day").order("start_min").order("id"),
    );
    return rows.map((l) => ({ ...l, id: Number(l.id) }));
  }

  async rosterLeadsKk(_editionId: number, rosterId: number): Promise<boolean> {
    return (await this.rows<{ id: number }>(this.sb.from("kk_leaders").select("id").eq("roster_id", rosterId).limit(1))).length > 0;
  }

  // ------------------------------------------------------------- חדרים

  async rooms(editionId: number): Promise<Room[]> {
    return (await this.rows<Room>(this.sb.from("rooms").select(ROOM_COLUMNS).eq("edition_id", editionId).order("sort").order("id"))).map((r) => ({ ...r, id: Number(r.id) }));
  }

  async addRoom(editionId: number, name: string): Promise<void> {
    const rooms = await this.rooms(editionId);
    const sort = Math.max(0, ...rooms.map((r) => r.sort)) + 1;
    await this.one(this.sb.from("rooms").insert({ edition_id: editionId, name: cleanName(name, 60), sort }).select("id"), "room_exists");
  }

  async renameRoom(id: number, name: string): Promise<void> {
    await this.one(this.sb.from("rooms").update({ name: cleanName(name, 60) }).eq("id", id).select("id"), "room_exists");
  }

  async setDefaultRoom(id: number): Promise<void> {
    await this.rpc("set_default_room", { p_room: id });
  }

  async reorderRooms(editionId: number, ids: number[]): Promise<void> {
    for (const r of resort(await this.rooms(editionId), ids)) {
      await this.one(this.sb.from("rooms").update({ sort: r.sort }).eq("id", r.id).select("id"));
    }
  }

  async deleteRoom(id: number): Promise<void> {
    await this.one(this.sb.from("rooms").delete().eq("id", id).select("id"));
  }

  // ------------------------------------------------------------- קטגוריות

  async categories(): Promise<Category[]> {
    return (await this.rows<Category>(this.sb.from("categories").select("id,name,color,sort,active").order("sort").order("id"))).map((c) => ({ ...c, id: Number(c.id) }));
  }

  async addCategory(c: { name: string; color: string }): Promise<void> {
    const sort = Math.max(0, ...(await this.categories()).map((x) => x.sort)) + 1;
    await this.one(this.sb.from("categories").insert({ name: cleanName(c.name, 60), color: cleanColor(c.color), sort }).select("id"), "category_exists");
  }

  async updateCategory(id: number, patch: Partial<Pick<Category, "name" | "color" | "active">>): Promise<void> {
    const p: Partial<Pick<Category, "name" | "color" | "active">> = { ...patch };
    if ("name" in p) p.name = cleanName(p.name, 60);
    if ("color" in p) p.color = cleanColor(p.color ?? "");
    await this.one(this.sb.from("categories").update(p).eq("id", id).select("id"), "category_exists");
  }

  async reorderCategories(ids: number[]): Promise<void> {
    for (const c of resort(await this.categories(), ids)) {
      await this.one(this.sb.from("categories").update({ sort: c.sort }).eq("id", c.id).select("id"));
    }
  }

  async deleteCategory(id: number): Promise<void> {
    await this.one(this.sb.from("categories").delete().eq("id", id).select("id"));
  }

  // ------------------------------------------------------------- תבניות (functions: an admin of the edition)

  async setConfirmTemplate(editionId: number, body: string | null): Promise<void> {
    await this.rpc("set_confirm_template", { p_edition: editionId, p_body: body });
  }

  async setDutyPhrases(editionId: number, phrases: DutyPhrase[]): Promise<void> {
    await this.rpc("set_duty_phrases", { p_edition: editionId, p_phrases: phrases });
  }

  async setCallTemplate(editionId: number, body: string | null): Promise<void> {
    await this.rpc("set_call_template", { p_edition: editionId, p_body: body });
  }

  async setGridRules(editionId: number, rules: GridRules): Promise<void> {
    await this.rpc("set_grid_rules", {
      p_edition: editionId, p_gender_tolerance: rules.gender_tolerance, p_max_category_per_day: rules.max_category_per_day, p_stale_days: rules.stale_days,
    });
  }
}

