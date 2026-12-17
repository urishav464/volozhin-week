// v26's direct writes in demo mode: in memory, with the database's rules — the policies (who writes, in which edition;
// a visit its member's alone), the guards (the same cleaners and codes as src/data/recommendations.ts — the twins) and
// the stamps the database sets (who recommended and when; a visit's time). The recommendations and the areas' owners
// live in each edition's Week (load_week carries them); the visits beside it, never in a Week.
import type { AreaOwner, Edition, Recommendation, TeamMember, Week } from "../domain/types";
import { CommandError } from "./commands";
import type { Actor, Engine } from "./engine";
import { cleanAreaOwner, cleanRecommendation, type LogisticsHomePort, type RecommendationFields, type RecommendationsPort } from "./recommendations";
import { isLogisticsRole } from "./types";

const fail = (code: string): never => {
  throw new CommandError(code);
};

const live = (e: Edition) => e.kind !== "archive" && e.status !== "archived";

/** What DemoPort shares with them. */
export interface DemoV26Store {
  engine(editionId: number): Engine;
  /** app.my_role(e) = 'admin'. */
  adminOf(editionId: number): boolean;
  /** app.my_member_id. */
  memberIdFor(editionId: number | null): number | null;
  /** The listeners' call after a write (the week reloads). */
  notify(): void;
  /** logistics_visits: `${edition}:${member}` → when (ISO UTC). */
  visits: Record<string, string>;
}

export class DemoRecommendations implements RecommendationsPort {
  constructor(private readonly s: DemoV26Store, private readonly now: () => string = () => new Date().toISOString()) {}

  private writable(editionId: number): Week {
    const w = this.s.engine(editionId).week;
    // the policies: an admin of the edition (a global admin too), the edition live — else RLS refuses (42501 → forbidden)
    if (!this.s.adminOf(editionId) || !live(w.edition)) fail("forbidden");
    return w;
  }

  async set(editionId: number, speakerId: number, fields: RecommendationFields, team: readonly Pick<TeamMember, "id" | "role">[], stored?: number | null): Promise<void> {
    const v = cleanRecommendation(fields, team, stored);
    const w = this.writable(editionId);
    const old = w.recommendations.find((r) => r.speaker_id === speakerId);
    // the guard: the database's own team and row, whatever the screen held («מוצע ל-» checked when new or changed)
    cleanRecommendation(v, w.team, old ? old.suggested_to : undefined);
    if (old) Object.assign(old, v);
    else {
      const s = w.speakers.find((x) => x.id === speakerId);
      if (!s || s.retired) fail("speaker_retired");
      const row: Recommendation = {
        id: Math.max(0, ...w.recommendations.map((r) => r.id)) + 1, speaker_id: speakerId, ...v, created_by: this.s.memberIdFor(editionId), created_at: this.now(),
      };
      w.recommendations.push(row);
    }
    this.s.notify();
  }

  async clear(editionId: number, speakerId: number): Promise<void> {
    const w = this.s.engine(editionId).week;
    if (!w.recommendations.some((r) => r.speaker_id === speakerId)) return;
    this.writable(editionId);
    w.recommendations = w.recommendations.filter((r) => r.speaker_id !== speakerId);
    this.s.notify();
  }
}

export class DemoLogisticsHome implements LogisticsHomePort {
  constructor(
    private readonly s: DemoV26Store,
    private readonly actor: Pick<Actor, "role">,
    private readonly now: () => string = () => new Date().toISOString(),
  ) {}

  /** app.may_write_rota: an admin of the edition; its logistics roles while it is live. */
  private writable(editionId: number): Week {
    const w = this.s.engine(editionId).week;
    const ok = this.s.adminOf(editionId) || (isLogisticsRole(this.actor.role) && this.s.memberIdFor(editionId) != null && live(w.edition));
    return ok ? w : fail("forbidden");
  }

  async setAreaOwner(editionId: number, area: AreaOwner["area"], memberId: number | null, team: readonly Pick<TeamMember, "id" | "role">[]): Promise<void> {
    const w = this.s.engine(editionId).week;
    if (memberId == null) {
      if (!w.areaOwners.some((o) => o.area === area)) return;
      this.writable(editionId);
      w.areaOwners = w.areaOwners.filter((o) => o.area !== area);
      this.s.notify();
      return;
    }
    const v = cleanAreaOwner(area, memberId, team);
    this.writable(editionId);
    cleanAreaOwner(v.area, v.member_id, w.team); // the guard, on the database's own team
    w.areaOwners = [...w.areaOwners.filter((o) => o.area !== v.area), v].sort((a, b) => (a.area < b.area ? -1 : a.area > b.area ? 1 : 0));
    this.s.notify();
  }

  async lastVisit(editionId: number): Promise<string | null> {
    const me = this.s.memberIdFor(editionId);
    return me == null ? null : (this.s.visits[`${editionId}:${me}`] ?? null);
  }

  async markVisit(editionId: number): Promise<void> {
    const me = this.s.memberIdFor(editionId) ?? fail("not_member");
    this.s.visits[`${editionId}:${me}`] = this.now();
  }
}
