import { describe, expect, it } from "vitest";
import type { Me } from "../data/types";
import type { Edition } from "../domain/types";
import { actorIn, mayAssignEscorts, mayDeleteRoster, mayRegisterKk, mayWriteRoster } from "./weekStore";

const edition = (patch: Partial<Edition> = {}): Edition => ({
  id: 3, label: "בדיקה", kind: "real", start_date: null, first_day_from: null, last_day_until: 1140, status: "planning", settings: {}, ...patch,
});
const me = (patch: Partial<Me>): Me => ({ status: "ok", schema_version: 6, email: "a@example.org", display_name: "א", global_admin: false, memberships: [], ...patch });

describe("actorIn: what a member may do in an edition", () => {
  it("my membership of that edition, else my all-editions row", () => {
    const m = me({ memberships: [{ edition_id: 3, role: "content", member_id: 7 }, { edition_id: null, role: "admin", member_id: 1 }] });
    expect(actorIn(m, edition())).toMatchObject({ memberId: 7, role: "content", isAdmin: false, canEdit: true });
    expect(actorIn(m, edition({ id: 9 }))).toMatchObject({ memberId: 1, role: "admin", isAdmin: true });
  });

  it("a global admin is admin everywhere; logistics never edits", () => {
    expect(actorIn(me({ global_admin: true, memberships: [{ edition_id: null, role: "admin", member_id: 1 }] }), edition())).toMatchObject({ role: "admin", global: true, canEdit: true });
    expect(actorIn(me({ memberships: [{ edition_id: 3, role: "logistics", member_id: 5 }] }), edition())).toMatchObject({ role: "logistics", canEdit: false });
    expect(actorIn(me({}), edition())).toMatchObject({ memberId: -1, role: "logistics", canEdit: false });
  });

  it("an archive is read-only except for admins (the database refuses `archived`)", () => {
    const content = me({ memberships: [{ edition_id: 3, role: "content", member_id: 7 }] });
    expect(actorIn(content, edition({ status: "archived" })).canEdit).toBe(false);
    expect(actorIn(content, edition({ kind: "archive" })).canEdit).toBe(false);
    expect(actorIn(me({ memberships: [{ edition_id: 3, role: "admin", member_id: 2 }] }), edition({ status: "archived" })).canEdit).toBe(true);
  });
});

describe("v21: the logistics areas' writers — each rule the database's own", () => {
  const as = (role: "admin" | "content" | "logistics") => me({ memberships: [{ edition_id: 3, role, member_id: 7 }] });
  const live = edition();
  const archived = edition({ status: "archived" });
  const imported = edition({ kind: "archive" });
  const rule = (fn: typeof mayAssignEscorts, e: Edition) => (["admin", "content", "logistics"] as const).filter((r) => fn(actorIn(as(r), e), e));

  it("escorts (set_escort) and the roster's add and rename: every role of a live edition; an archive's admins alone", () => {
    for (const fn of [mayAssignEscorts, mayWriteRoster]) {
      expect(rule(fn, live)).toEqual(["admin", "content", "logistics"]);
      expect(rule(fn, edition({ kind: "practice" }))).toEqual(["admin", "content", "logistics"]);
      expect(rule(fn, archived)).toEqual(["admin"]);
      expect(rule(fn, imported)).toEqual(["admin"]);
    }
  });

  it("the roster's delete and מכריכה לכריכה's registration: an admin, or logistics while live — never content", () => {
    for (const fn of [mayDeleteRoster, mayRegisterKk]) {
      expect(rule(fn, live)).toEqual(["admin", "logistics"]);
      expect(rule(fn, archived)).toEqual(["admin"]);
      expect(rule(fn, imported)).toEqual(["admin"]);
    }
  });

  it("a global admin everywhere; a member of no edition nowhere", () => {
    const global = me({ global_admin: true, memberships: [{ edition_id: null, role: "admin", member_id: 1 }] });
    const stranger = me({});
    for (const fn of [mayAssignEscorts, mayWriteRoster, mayDeleteRoster, mayRegisterKk]) {
      expect(fn(actorIn(global, archived), archived)).toBe(true);
      expect(fn(actorIn(stranger, live), live)).toBe(false);
    }
  });
});

describe("the review: a logistics delete never undoes what only the admins write", () => {
  const as = (role: "admin" | "content" | "logistics") => actorIn(me({ memberships: [{ edition_id: 3, role, member_id: 7 }] }), edition());
  const live = edition();

  it("logistics: not a memorial time's liaison, not a מכריכה לכריכה leader — an admin: any trainee", () => {
    const none = { memorialLiaison: false, kkLeader: false };
    expect(mayDeleteRoster(as("logistics"), live, none)).toBe(true);
    expect(mayDeleteRoster(as("logistics"), live, { memorialLiaison: true, kkLeader: false })).toBe(false);
    expect(mayDeleteRoster(as("logistics"), live, { memorialLiaison: false, kkLeader: true })).toBe(false);
    expect(mayDeleteRoster(as("admin"), live, { memorialLiaison: true, kkLeader: true })).toBe(true);
    expect(mayDeleteRoster(as("content"), live, none)).toBe(false);
    // without the ties: whether the role may delete at all (the button)
    expect(mayDeleteRoster(as("logistics"), live)).toBe(true);
  });
});
