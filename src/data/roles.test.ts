// v22: «צוות לוגיסטיקה» (members.role 'logistics_staff') in the browser — one helper (isLogisticsRole ≡
// app.is_logistics_role) for every «logistics?», the logistics persona and header, every writer's rule of the logistics
// areas the same as a logistics member's, and the row a global admin's alone to name (GLOBAL_ONLY_ROLES ≡
// members_admin_write, DemoSettings ≡ the policy). Synthetic only.
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { mayDecide } from "../domain/approvals";
import type { Edition } from "../domain/types";
import { ROLE_LABEL, topRole } from "../lib/labels";
import { actorIn, mayAssignEscorts, mayDeleteRoster, mayRegisterKk, mayWriteRoster } from "../screens/weekStore";
import { CommandError } from "./commands";
import { DEMO_LOGISTICS_STAFF, DemoPort } from "./demoPort";
import { handlesLogistics, personaOf } from "./gate";
import { GLOBAL_ONLY_ROLES, isLogisticsRole, type Me, type Role } from "./types";

const ROLES: Role[] = ["admin", "content", "logistics", "logistics_staff"];
const me = (patch: Partial<Me>): Me => ({ status: "ok", schema_version: 22, email: "a@example.org", display_name: "א", global_admin: false, memberships: [], ...patch });
const as = (role: Role, edition_id: number | null = 3) => me({ memberships: [{ edition_id, role, member_id: 7 }] });
const edition = (patch: Partial<Edition> = {}): Edition => ({
  id: 3, label: "בדיקה", kind: "real", start_date: null, first_day_from: null, last_day_until: 1140, status: "planning", settings: {}, ...patch,
});
const code = async (p: Promise<unknown>) => {
  try {
    await p;
    return "ok";
  } catch (e) {
    return e instanceof CommandError ? e.code : `raw:${String(e)}`;
  }
};

describe("isLogisticsRole — app.is_logistics_role's twin", () => {
  it("both logistics roles, nothing else", () => {
    expect(ROLES.filter(isLogisticsRole)).toEqual(["logistics", "logistics_staff"]);
    for (const v of [null, undefined, "", "Logistics", "staff"]) expect(isLogisticsRole(v)).toBe(false);
  });

  it("the rows only a global admin names: an admin's and «צוות לוגיסטיקה»'s", () => {
    expect([...GLOBAL_ONLY_ROLES]).toEqual(["admin", "logistics_staff"]);
  });
});

describe("the label, the header, the persona", () => {
  it("«צוות לוגיסטיקה» in «הגדרות ← צוות» and the header", () => {
    expect(ROLE_LABEL.logistics_staff).toBe("צוות לוגיסטיקה");
    expect(topRole(as("logistics_staff"))).toBe("logistics_staff");
    // a trainee of the logistics team elsewhere does not hide it; content and admin rank above it, as above logistics
    expect(topRole(me({ memberships: [{ edition_id: 3, role: "logistics", member_id: 1 }, { edition_id: 4, role: "logistics_staff", member_id: 2 }] }))).toBe("logistics_staff");
    expect(topRole(me({ memberships: [{ edition_id: 3, role: "content", member_id: 1 }, { edition_id: 4, role: "logistics_staff", member_id: 2 }] }))).toBe("content");
  });

  it("the logistics persona and «לוגיסטיקה», as a logistics member", () => {
    expect(personaOf(as("logistics_staff"), 3)).toBe("logistics");
    expect(personaOf(as("logistics_staff"), null)).toBe("logistics");
    expect(handlesLogistics(as("logistics_staff"))).toBe(true);
  });
});

describe("actorIn and the logistics areas' writers: «צוות לוגיסטיקה» ≡ logistics, in every kind of edition", () => {
  const kinds = [edition(), edition({ kind: "practice" }), edition({ status: "archived" }), edition({ kind: "archive" })];

  it("the actor: its own role, never an editor of the grid", () => {
    expect(actorIn(as("logistics_staff"), edition())).toMatchObject({ memberId: 7, role: "logistics_staff", isAdmin: false, global: false, canEdit: false });
  });

  it("escorts, the roster, the roster's delete (with and without ties), מכריכה לכריכה's registration", () => {
    const ties = [undefined, { memorialLiaison: false, kkLeader: false }, { memorialLiaison: true, kkLeader: false }, { memorialLiaison: false, kkLeader: true }];
    for (const e of kinds) {
      const [l, s] = [actorIn(as("logistics"), e), actorIn(as("logistics_staff"), e)];
      for (const fn of [mayAssignEscorts, mayWriteRoster, mayRegisterKk]) expect(fn(s, e), `${fn.name} · ${e.kind}/${e.status}`).toBe(fn(l, e));
      for (const t of ties) expect(mayDeleteRoster(s, e, t), `delete · ${e.kind}/${e.status}`).toBe(mayDeleteRoster(l, e, t));
    }
    expect(mayRegisterKk(actorIn(as("logistics_staff"), edition()), edition())).toBe(true);
  });
});

describe("the review: who decides is the member's row OF the edition on screen (≡ decide_payments)", () => {
  it("actorIn says it (editionRole), and mayDecide asks it — an all-editions staff row decides nowhere", () => {
    const everywhere = me({ memberships: [{ edition_id: null, role: "logistics_staff", member_id: 1 }] });
    expect(actorIn(everywhere, edition())).toMatchObject({ role: "logistics_staff", editionRole: null });
    expect(mayDecide(actorIn(everywhere, edition()), edition())).toBe(false);
  });

  it("an all-editions content row and this edition's staff row: decides here, nowhere else", () => {
    const mixed = me({ memberships: [{ edition_id: null, role: "content", member_id: 1 }, { edition_id: 3, role: "logistics_staff", member_id: 2 }] });
    expect(actorIn(mixed, edition())).toMatchObject({ memberId: 2, role: "logistics_staff", editionRole: "logistics_staff" });
    expect(mayDecide(actorIn(mixed, edition()), edition())).toBe(true);
    expect(mayDecide(actorIn(mixed, edition({ id: 4 })), edition({ id: 4 }))).toBe(false); // edition 4: the content row alone
  });

  it("staff of edition 4 in edition 3: no row there, no decision", () => {
    const other = as("logistics_staff", 4);
    expect(actorIn(other, edition()).editionRole).toBeNull();
    expect(mayDecide(actorIn(other, edition()), edition())).toBe(false);
  });
});

describe("no role compared to \"logistics\" by hand: every «logistics?» goes through isLogisticsRole", () => {
  const root = fileURLToPath(new URL("../", import.meta.url));
  const files = (dir: string): string[] =>
    readdirSync(dir).flatMap((n) => {
      const p = join(dir, n);
      return statSync(p).isDirectory() ? files(p) : /\.(ts|tsx)$/.test(n) && !/\.test\.ts$/.test(n) ? [p] : [];
    });
  // `x.role === "logistics"`, `role !== 'logistics'`, `"logistics" === m.role` — a persona compared is not a role
  const BY_HAND = [/\brole\s*[!=]==?\s*["']logistics["']/, /["']logistics["']\s*[!=]==?\s*[\w.?]*\brole\b/, /\.role\s*\)\s*===?\s*["']logistics["']/];

  it("in src/ (but the helper itself)", () => {
    const offenders = files(root)
      .filter((f) => !f.endsWith(join("data", "types.ts")))
      .flatMap((f) =>
        readFileSync(f, "utf8")
          .split("\n")
          .map((line, i) => [line, i] as const)
          .filter(([line]) => BY_HAND.some((re) => re.test(line)))
          .map(([line, i]) => `${f.slice(root.length)}:${i + 1}: ${line.trim()}`),
      );
    expect(offenders).toEqual([]);
    expect(files(root).length).toBeGreaterThan(100); // the walk did walk
  });
});

describe("members_admin_write in the demo: «צוות לוגיסטיקה» is a global admin's to name", () => {
  it("an edition's admin adds content and logistics, never «צוות לוגיסטיקה», and changes no such row", async () => {
    const port = new DemoPort();
    // the demo's instructor stands in for an edition's admin: their row moved into edition 1
    const instructor = port.members.find((m) => m.id === 1)!;
    instructor.edition_id = 1;
    const s = port.settings;
    expect(await code(s.addMember({ email: "new.l@example.org", display_name: "חדש/ה", gender: null, role: "logistics", edition_id: 1 }))).toBe("ok");
    expect(await code(s.addMember({ email: "new.s@example.org", display_name: "חדש/ה", gender: null, role: "logistics_staff", edition_id: 1 }))).toBe("forbidden");
    const logistics = port.members.find((m) => m.role === "logistics")!;
    expect(await code(s.updateMember(logistics.id, { role: "logistics_staff" }))).toBe("forbidden");
    expect(logistics.role).toBe("logistics");
    // a «צוות לוגיסטיקה» row already there (a global admin's doing): not theirs to change, deactivate or delete
    port.members.push({ id: 60, email: "staff@example.org", display_name: "צוות", gender: null, role: "logistics_staff", edition_id: 1, active: true });
    for (const p of [s.updateMember(60, { display_name: "אחר" }), s.updateMember(60, { active: false }), s.updateMember(60, { role: "logistics" }), s.deleteMember(60)]) {
      expect(await code(p)).toBe("forbidden");
    }
  });

  it("a global admin names one, and back", async () => {
    const port = new DemoPort();
    const s = port.settings;
    expect(await code(s.addMember({ email: "new.s@example.org", display_name: "חדש/ה", gender: null, role: "logistics_staff", edition_id: 1 }))).toBe("ok");
    const logistics = port.members.find((m) => m.role === "logistics")!;
    expect(await code(s.updateMember(logistics.id, { role: "logistics_staff" }))).toBe("ok");
    expect(await code(s.updateMember(logistics.id, { role: "logistics" }))).toBe("ok");
  });

  it("«צוות לוגיסטיקה» manage nobody", async () => {
    const port = new DemoPort(DEMO_LOGISTICS_STAFF, { logistics: true, logisticsStaff: true });
    expect(await code(port.settings.addMember({ email: "new.c@example.org", display_name: "חדש/ה", gender: null, role: "content", edition_id: 1 }))).toBe("forbidden");
  });
});
