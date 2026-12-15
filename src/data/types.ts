/**
 * members.role. `logistics` — the logistics team's trainees; `logistics_staff` (v22) — «צוות לוגיסטיקה», the staff who
 * run the logistics: they see and do exactly what `logistics` does (isLogisticsRole), and only they — with a global
 * admin — decide payments (src/domain/approvals.ts mayDecide ≡ public.decide_payments).
 */
export type Role = "admin" | "content" | "logistics" | "logistics_staff";

/**
 * app.is_logistics_role in the browser: either logistics role. Every rule that asks «logistics?» asks this — never
 * `role === "logistics"` (src/data/roles.test.ts holds src to it), so the two can never drift apart.
 */
export function isLogisticsRole(role: Role | string | null | undefined): boolean {
  return role === "logistics" || role === "logistics_staff";
}

/**
 * The rows only a global admin adds, changes, deactivates or deletes — and the roles only a global admin gives
 * (members_admin_write): an admin's, and (v22) «צוות לוגיסטיקה»'s — who decides the payments is not the edition's
 * admins' to name. An edition's admin manages its content and logistics rows.
 */
export const GLOBAL_ONLY_ROLES: readonly Role[] = ["admin", "logistics_staff"];

export interface Membership {
  edition_id: number | null; // null = every edition
  role: Role;
  member_id: number;
}

// public.whoami() — one round trip that decides the screen.
export type WhoAmI =
  | { status: "signed_out"; schema_version?: number }
  | { status: "wrong_provider"; schema_version: number }
  | { status: "not_member"; schema_version: number }
  | {
      status: "ok";
      schema_version: number;
      email: string;
      display_name: string | null;
      global_admin: boolean;
      memberships: Membership[];
    };

export type Me = Extract<WhoAmI, { status: "ok" }>;

// A failed call, with PostgREST's error code when there is one
// (PGRST202 = the function does not exist: schema.sql was never run).
export class PortError extends Error {
  constructor(
    readonly code: string | null,
    message: string,
  ) {
    super(message);
  }
}
