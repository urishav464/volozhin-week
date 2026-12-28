import { TEMPLATE_2026 } from "../domain/template2026";
import type { Category, Edition, Room, Week } from "../domain/types";
import { EXPECTED_SCHEMA_VERSION } from "../lib/schema";
import type { CellTarget, EscortPatch, LessonPatch, PaymentItem, ReshapeOp, SourcesPatch, WeekCommands } from "./commands";
import { DemoKnowledge, type DemoKnowledgeStore, demoKnowledge, type DemoMilestone, DemoOutputs } from "./demoOutputs";
import { DemoSettings, type DemoStore } from "./demoSettings";
import { type DemoPool, DemoSpeakers } from "./demoSpeakers";
import { DemoRota, seedDemoRota } from "./demoRota";
import { DemoKk, type DemoLinkStore, DemoLinks, DemoPublic, demoToken, seedDemoLinks } from "./demoLinks";
import {
  DEMO_FALLEN, demoContacts, demoLogisticsStart, seedDemoFollowUps, seedDemoLogisticsHome, demoTraineeAvailability, demoFallenContacts, seedDemoTrainee, demoContentGroups, demoHistory, demoLog, demoPastReviews, demoReviews, demoTransport,
  demoWeek, seedDemoGuests, seedDemoLogistics, seedDemoPresentations, seedDemoSources,
} from "./demoWeek";
import { DemoReviews } from "./demoReviews";
import { DemoLogisticsHome, DemoRecommendations, type DemoV26Store } from "./demoRecommendations";
import type { SpeakerReview } from "./reviews";
import { DemoMemorial } from "./demoMemorial";
import { DemoImports, type DemoImportStore } from "./demoImports";
import type { Sample } from "./demoFiles";
import { DemoSources, type DemoSourceStore } from "./demoSources";
import { type Actor, emptyKk, emptyRota, Engine, type PoolShared } from "./engine";
import type { Note } from "./knowledge";
import type { ExportSnapshot } from "./outputs";
import type { DataPort } from "./port";
import type { HistoryLesson } from "./speakers";
import type { MemberRow, RosterEntry } from "./settings";
import { nameKey } from "../domain/nameKey";
import { isLogisticsRole, type WhoAmI } from "./types";

const DEMO_EMAIL = "demo@example.org";

/** `?as=trainee` (src/lib/config.ts demoAs): the demo user is «חניך/ה א׳», member 2 — content, of the demo's edition. */
export const DEMO_TRAINEE: Actor = { memberId: 2, role: "content", global: false };

/** `?as=logistics` (the reset, phase 3): the demo user is «לוגיסטיקה (הדגמה)», member 5 — logistics, of the demo's edition. */
export const DEMO_LOGISTICS: Actor = { memberId: 5, role: "logistics", global: false };

/**
 * `?as=logistics_staff` (v22): the demo user is «צוות לוגיסטיקה (הדגמה)», member 6 — logistics_staff, of the demo's edition:
 * the logistics demo's week, its screens and rules, and the payments' decision.
 */
export const DEMO_LOGISTICS_STAFF: Actor = { memberId: 6, role: "logistics_staff", global: false };

/** The demo's «צוות לוגיסטיקה» member — in the `?as=logistics_staff` demo's team only (DemoOptions.logisticsStaff). */
export const DEMO_STAFF_MEMBER = { id: DEMO_LOGISTICS_STAFF.memberId, display_name: "צוות לוגיסטיקה (הדגמה)", gender: null, role: "logistics_staff" } as const;

export interface DemoOptions {
  /**
   * The demo user is the trainee DEMO_TRAINEE names (demo@example.org is member 2; member 1, the instructor, gets
   * team.a@example.org); the week has a few more speakers' availability (demoTraineeAvailability), and a speaker of the
   * trainee's in every part of «המרצים שלי» (seedDemoTrainee — v26: one to call back today, one late, one stale); the
   * staff's recommendations are every demo's (two suggested to the trainee); and the edition is `real`, so the trainee
   * meets production's rules (contacts, transport details).
   */
  trainee?: boolean;
  /**
   * The demo user is the logistics member DEMO_LOGISTICS names (demo@example.org is member 5; member 1, the instructor,
   * gets team.d@example.org); the edition is `real`, so deciding a request and setting a driver meet production's rules;
   * and the transport board has something to draw — pickup times and two more staff shifts (seedDemoLogistics). The
   * other demos keep no pickup_min. Phase 4 (v19): the week has a date (demoLogisticsStart — three weeks ahead, a
   * Sunday), two cohort flags and a shopping list. (The guests' sample is every demo's since phase 5: seedDemoGuests.)
   */
  logistics?: boolean;
  /**
   * v22, with `logistics` (its week and seeding): the demo user is DEMO_LOGISTICS_STAFF — «צוות לוגיסטיקה (הדגמה)», a sixth
   * member of the team (DEMO_STAFF_MEMBER; every other demo keeps its five), who decides the requests.
   */
  logisticsStaff?: boolean;
  /** The clock the logistics demo's date is counted from (tests); absent: now. */
  now?: () => string;
}

// Synthetic data only — never a real name, phone or address. The grid's
// commands run on the same engine the parity tests hold against the SQL, so
// the demo behaves like production; nothing leaves the browser tab. Each
// edition has its own engine (a new one opens from «הגדרות»); the pool (its
// speakers, contacts and log), the categories and the team are shared, as in
// the database. The demo user is the global admin (member 1) — or, with `trainee` (`?as=trainee`), «חניך/ה א׳» (member 2);
// with `logistics` (`?as=logistics`), «לוגיסטיקה (הדגמה)» (member 5).
export class DemoPort implements DataPort, DemoStore, DemoPool, DemoKnowledgeStore, DemoLinkStore, DemoSourceStore, DemoImportStore, DemoV26Store {
  readonly mode = "demo" as const;
  readonly myEmail = DEMO_EMAIL;
  readonly engines = new Map<number, Engine>();
  readonly settings: DemoSettings;
  readonly speakers: DemoSpeakers;
  readonly outputs: DemoOutputs;
  readonly knowledge: DemoKnowledge;
  /** The edition's links (v9) — the demo's tokens are synthetic (src/data/demoLinks.ts). */
  readonly links: DemoLinks;
  /** מכריכה לכריכה. */
  readonly kk: DemoKk;
  /** «תורנויות» (v16): `shared.rota` and the heads' phones beside it (src/data/demoRota.ts). */
  readonly rota: DemoRota;
  /** What a link's public page reads: the anon functions on the engine. */
  readonly public: DemoPublic;
  /** The sources' files (v10): the engine's bucket, the bytes in this tab. */
  readonly sources: DemoSources;
  /** The fallen and their families' contacts (v11), cross-year, on the engine. */
  readonly memorial: DemoMemorial;
  /** The import of 5786 (v12), on the engine: an archive becomes one more edition here. */
  readonly imports: DemoImports;
  /** «איך עבר» (v12), on the engine; across the years with the synthetic past edition. */
  readonly reviews: DemoReviews;
  /** v26: the staff's recommendations and the logistics home's owners (in each Week) and visits (`visits`, never in a Week). */
  readonly recommendations: DemoRecommendations;
  readonly logisticsHome: DemoLogisticsHome;
  /** logistics_visits, by `${edition}:${member}`. */
  visits: Record<string, string> = {};
  readonly blobs = new Map<string, Blob>();
  readonly samples = new Map<string, Sample>();
  readonly shared: PoolShared;
  /** While the constructor seeds the demo's links, their tokens are the fixed ones (demoToken(…, true)). */
  private seeding = false;
  readonly history: Record<number, HistoryLesson[]> = demoHistory();
  readonly pastReviews: Record<number, SpeakerReview[]> = demoPastReviews();
  members: MemberRow[];
  roster: (RosterEntry & { edition_id: number })[] = [];
  categories: Category[];
  /** The knowledge base and the milestones (synthetic, «לדוגמה»), and the designer exports' snapshots. */
  notes: Note[];
  milestones: DemoMilestone[];
  snapshots: (ExportSnapshot & { edition_id: number })[] = [];
  private readonly listeners = new Set<() => void>();
  /** A test's own clock (opts.now), its engines' too; undefined = the real one. */
  private readonly clock: (() => string) | undefined;

  constructor(
    private readonly actor: Actor = { memberId: 1, role: "admin", global: true },
    opts: DemoOptions = {},
  ) {
    const week = demoWeek();
    this.clock = opts.now;
    const nowIso = (opts.now ?? (() => new Date().toISOString()))();
    if (opts.trainee || opts.logistics) week.edition.kind = "real";
    if (opts.logistics) week.edition.start_date = demoLogisticsStart(nowIso);
    // v26, every demo: when each approach was touched, and two «לחזור ב-» dates (seedDemoFollowUps)
    seedDemoFollowUps(week, nowIso);
    if (opts.trainee) {
      week.slotAvailability.push(...demoTraineeAvailability(Math.max(0, ...week.slotAvailability.map((v) => v.id)) + 1));
      seedDemoTrainee(week, DEMO_TRAINEE.memberId, nowIso);
      week.edition.settings.content_groups = demoContentGroups(DEMO_TRAINEE.memberId);
    }
    if (opts.logisticsStaff) week.team.push({ ...DEMO_STAFF_MEMBER });
    // whose address the demo signs in with: the instructor's (member 1), the trainee's (DEMO_TRAINEE), logistics' (DEMO_LOGISTICS)
    // or «צוות לוגיסטיקה»'s (DEMO_LOGISTICS_STAFF)
    const me = opts.trainee ? DEMO_TRAINEE.memberId : opts.logisticsStaff ? DEMO_LOGISTICS_STAFF.memberId : opts.logistics ? DEMO_LOGISTICS.memberId : 1;
    const seeded = seedDemoSources(week);
    // the reset, phase 5: two lessons' presentations and the week's deck, after the sources (their ids go on)
    const decks = seedDemoPresentations(week);
    for (const [path, sample] of [...Object.entries(seeded.samples), ...Object.entries(decks.samples)]) this.samples.set(path, sample);
    this.shared = {
      contacts: demoContacts(), log: demoLog(week), transport: demoTransport(week), links: [], linkHits: {}, kk: emptyKk(), objects: { ...seeded.objects, ...decks.objects },
      fallen: structuredClone(DEMO_FALLEN), fallenContacts: demoFallenContacts(), reviews: demoReviews(week),
      importNotes: {}, rota: emptyRota(), rotaContacts: {}, rotaCohortContacts: {}, photos: {},
    };
    this.engines.set(week.edition.id, this.newEngine(week));
    this.roster = week.roster.map((r) => ({ ...r, name_key: nameKey(r.full_name), edition_id: week.edition.id }));
    this.categories = structuredClone(week.categories);
    // The demo team, with placeholder addresses (example.org never delivers); the trainee's and logistics' demos give
    // the instructor (member 1) the address the demo user would have had.
    this.members = week.team.map((t, i) => ({
      ...t,
      // the trainee's demo: the instructor (member 1) takes the address the trainee had (team.a); logistics': team.d
      email: t.id === me ? DEMO_EMAIL : `team.${String.fromCharCode(96 + (t.id === 1 ? me - 1 : i))}@example.org`,
      edition_id: t.role === "admin" ? null : week.edition.id,
      active: true,
    }));
    ({ notes: this.notes, milestones: this.milestones } = demoKnowledge(week.edition.id));
    this.settings = new DemoSettings(this);
    this.speakers = new DemoSpeakers(this);
    this.outputs = new DemoOutputs(this);
    this.knowledge = new DemoKnowledge(this);
    this.links = new DemoLinks(this);
    this.kk = new DemoKk(this);
    this.rota = new DemoRota(this, actor);
    this.public = new DemoPublic(this);
    this.sources = new DemoSources(this);
    this.memorial = new DemoMemorial(this);
    this.imports = new DemoImports(this);
    this.reviews = new DemoReviews(this);
    this.recommendations = new DemoRecommendations(this);
    this.logisticsHome = new DemoLogisticsHome(this, actor);
    // seeded as the demo's instructor (member 1), whoever the demo user is
    this.seeding = true;
    // by the demo's own clock (opts.now): a test's fixed date would else give links that have already expired (link_past)
    seedDemoLinks(this.newEngine(this.engine(week.edition.id).week, { memberId: 1, role: "admin", global: true }, () => nowIso), Date.parse(nowIso));
    this.seeding = false;
    // «תורנויות» (v16): cohorts, groups, presence, last year's duties, staff shifts, preparations — no assignments
    // the edition's first logistics member (member 5, «לוגיסטיקה (הדגמה)», in every demo — the staff demo's too)
    const logistics = this.members.find((m) => isLogisticsRole(m.role) && m.edition_id === week.edition.id) ?? null;
    seedDemoRota(this.shared, this.engine(week.edition.id).week.edition, logistics);
    // the guests' site (the reset, phase 5), in every demo: two lessons' descriptions, two speakers approved (one with
    // the photo), one with a description and not approved
    seedDemoGuests(this.shared, this.engine(week.edition.id).week);
    // `?as=logistics`: the transport board's pickup times and two more staff shifts, after the rota's own
    if (opts.logistics) seedDemoLogistics(this.shared, this.engine(week.edition.id).week, logistics);
    // v26, `?as=logistics`: an owner for two areas, and what was asked since the demo user's last visit (seedDemoLogisticsHome)
    if (opts.logistics) this.visits = seedDemoLogisticsHome(this.engine(week.edition.id).week, me, nowIso);
  }

  private newEngine(week: Week, actor: Actor = this.actor, now: (() => string) | undefined = this.clock): Engine {
    const editionId = week.edition.id;
    return new Engine(week, actor, now, this.shared, () => [...this.engines.values()].map((e) => e.week), (scope, subject) =>
      demoToken(scope, editionId, subject, this.seeding),
    );
  }

  notify(): void {
    this.listeners.forEach((l) => l());
  }

  addEngine(edition: Edition, room: Room): void {
    const first = [...this.engines.values()][0].week;
    const week: Week = {
      edition,
      rows: structuredClone(TEMPLATE_2026),
      rooms: [room],
      categories: structuredClone(this.categories),
      speakers: first.speakers, // one pool across the years
      approaches: [],
      slotAvailability: [],
      lessons: [],
      lessonSpeakers: [],
      pitches: [],
      team: [],
      roster: [],
      escortTicks: [],
      sourceFiles: [],
      memorialPlans: [],
      fallen: [],
      recommendations: [], // v26: start_edition carries no recommendation
      areaOwners: [], // nor an area's owner
    };
    this.engines.set(edition.id, this.newEngine(week));
    this.syncTeams();
  }

  /** The import's archive edition: one more engine (the shared pool), or the one of that label with its week replaced. */
  installWeek(week: Week): void {
    const e = this.engines.get(week.edition.id);
    if (e) Object.assign(e.week, week);
    else this.engines.set(week.edition.id, this.newEngine(week));
    this.syncTeams();
  }

  /**
   * Each engine's team — the active members of its edition and the all-editions ones (public.team), which
   * hand-overs check — and its roster (names only), which escorts check.
   */
  private syncTeams(): void {
    for (const e of this.engines.values()) {
      e.week.team = this.members
        .filter((m) => m.active && (m.edition_id == null || m.edition_id === e.week.edition.id))
        .map(({ id, display_name, gender, role }) => ({ id, display_name, gender, role }));
      e.week.roster = this.rosterOf(e.week.edition.id);
    }
  }

  private rosterOf(editionId: number) {
    return this.roster
      .filter((r) => r.edition_id === editionId)
      .map(({ id, full_name, gender }) => ({ id, full_name, gender }))
      .sort((a, b) => a.full_name.localeCompare(b.full_name, "he") || a.id - b.id);
  }

  changed(): void {
    for (const e of this.engines.values()) e.week.categories = structuredClone(this.categories);
    this.syncTeams();
    this.listeners.forEach((l) => l());
  }

  poolChanged(from: Engine): void {
    for (const e of this.engines.values()) if (e !== from) e.week.speakers = from.week.speakers;
    this.listeners.forEach((l) => l());
  }

  engine(editionId: number): Engine {
    return this.engines.get(editionId) ?? [...this.engines.values()][0];
  }

  canSee(editionId: number): boolean {
    return this.members.some((m) => m.active && m.email === DEMO_EMAIL && (m.edition_id == null || m.edition_id === editionId));
  }

  private mine() {
    return this.members.filter((m) => m.active && m.email === DEMO_EMAIL);
  }

  isMember(): boolean {
    return this.mine().length > 0;
  }

  isGlobalAdmin(): boolean {
    return this.mine().some((m) => m.role === "admin" && m.edition_id == null);
  }

  /** app.my_role(edition) = 'admin'. */
  adminOf(editionId: number): boolean {
    return this.isGlobalAdmin() || this.mine().some((m) => m.role === "admin" && m.edition_id === editionId);
  }

  /** app.my_member_id: the edition's own row first. */
  memberIdFor(editionId: number | null): number | null {
    const mine = this.mine().filter((m) => m.edition_id == null || m.edition_id === editionId);
    return (mine.find((m) => m.edition_id != null) ?? mine[0])?.id ?? null;
  }

  /** The knowledge base, the snapshots and «איך עבר» (v12) in app.member_has_history. */
  authored(memberId: number): boolean {
    return (
      this.notes.some((n) => n.created_by === memberId || n.updated_by === memberId) ||
      this.milestones.some((m) => m.created_by === memberId || m.done_by === memberId) ||
      this.snapshots.some((x) => x.created_by === memberId) ||
      this.shared.reviews.some((r) => r.written_by === memberId)
    );
  }

  async sessionEmail(): Promise<string | null> {
    return DEMO_EMAIL;
  }

  /** The demo keeps no snapshot (its data is in memory, and so works offline as it is); this is never stored. */
  deviceUserId(): string | null {
    return "demo";
  }

  async whoami(): Promise<WhoAmI> {
    const mine = this.members.filter((m) => m.active && m.email === DEMO_EMAIL);
    return {
      status: "ok",
      schema_version: EXPECTED_SCHEMA_VERSION,
      email: DEMO_EMAIL,
      display_name: mine.find((m) => m.role === "admin")?.display_name ?? mine[0]?.display_name ?? null,
      global_admin: mine.some((m) => m.role === "admin" && m.edition_id == null),
      memberships: mine.map((m) => ({ edition_id: m.edition_id, role: m.role, member_id: m.id })),
    };
  }

  async signInWithGoogle(): Promise<void> {}
  async signOut(): Promise<void> {}
  onAuthChange(): () => void {
    return () => {};
  }
  async authError(): Promise<string | null> {
    return null;
  }

  async editions(): Promise<Edition[]> {
    return [...this.engines.values()].map((e) => structuredClone(e.week.edition)).sort((a, b) => b.id - a.id);
  }

  async loadWeek(editionId: number): Promise<Week> {
    this.engine(editionId).syncFallen(); // a name rewritten from another edition's screen
    const week = structuredClone(this.engine(editionId).week);
    // v19, as load_week sends them: every speaker's public_bio and has_photo (never the photo), every approach's
    // public_ok, every lesson's public_note, every file's kind
    week.speakers = week.speakers.map((s) => ({ ...s, public_bio: s.public_bio ?? null, has_photo: !!this.shared.photos[s.id] }));
    week.approaches = week.approaches.map((a) => ({ ...a, second_member_id: a.second_member_id ?? null, public_ok: a.public_ok === true }));
    week.lessons = week.lessons.map((l) => ({ ...l, public_note: l.public_note ?? null }));
    week.sourceFiles = week.sourceFiles.map((f) => ({ ...f, kind: f.kind === "presentation" ? "presentation" : "source" }));
    week.categories = structuredClone(this.categories);
    week.team = this.members
      .filter((m) => m.active && (m.edition_id == null || m.edition_id === week.edition.id))
      .map(({ id, display_name, gender, role }) => ({ id, display_name, gender, role }));
    week.roster = this.rosterOf(week.edition.id);
    return week;
  }


  commands(editionId: number): WeekCommands {
    const run = async <T>(fn: () => T): Promise<T> => {
      const out = fn();
      this.listeners.forEach((l) => l());
      return out;
    };
    const e = this.engine(editionId);
    return {
      propose: (speakerId: number, target: CellTarget, mode?: "self" | "offer") => run(() => e.propose(speakerId, target, mode)),
      unpropose: (pitchId: number) => run(() => e.unpropose(pitchId)),
      setPitch: (pitchId, state) => run(() => e.setPitch(pitchId, state)),
      closeLesson: (pitchId: number) => run(() => e.closeLesson(pitchId)),
      reopenLesson: (lessonId: number) => run(() => e.reopenLesson(lessonId)),
      moveLesson: (lessonId, to) => run(() => e.moveLesson(lessonId, to)),
      reshape: (day, rowStart, op: ReshapeOp) => run(() => e.reshape(day, rowStart, op)),
      updateLesson: (lessonId: number, version: number, patch: LessonPatch) => run(() => e.updateLesson(lessonId, version, patch)),
      // milestone 3 — the same engine, so a preview refuses what production refuses
      setPayment: (lessonId, version, amount) => run(() => e.setPayment(lessonId, version, amount)),
      decidePayments: (items: PaymentItem[], decision, note) => run(() => e.decidePayments(items, decision, note ?? null)),
      markConfirmSent: (lessonId, version) => run(() => e.markConfirmSent(lessonId, version)),
      setEscort: (lessonId, version, x: EscortPatch) => run(() => e.setEscort(lessonId, version, x)),
      setSources: (lessonId, version, x: SourcesPatch) => run(() => e.setSources(lessonId, version, x)),
      setPaid: (lessonId, paid) => run(() => e.setPaid(lessonId, paid)),
      transport: async (lessonId) => structuredClone(e.transportOf(lessonId)),
      importNote: async (lessonId) => e.importNoteOf(lessonId),
      setTransportRequest: (lessonId, patch) => run(() => e.setTransportRequest(lessonId, patch)),
      setTransportDriver: (lessonId, patch) => run(() => e.setTransportDriver(lessonId, patch)),
      // milestone 5ב-2
      transports: async () => structuredClone(e.transportsOf()),
      addMemorialSlot: (day, start, end, roomId) => run(() => e.addMemorialSlot(day, start, end, roomId)),
      removeMemorialSlot: (lessonId) => run(() => e.removeMemorialSlot(lessonId)),
      addMemorialPlan: (fallenId) => run(() => e.addMemorialPlan(fallenId)),
      updateMemorialPlan: (planId, version, patch) => run(() => e.updateMemorialPlan(planId, version, patch)),
      placeMemorialPlan: (planId, version, lessonId) => run(() => e.placeMemorialPlan(planId, version, lessonId)),
      deleteMemorialPlan: (planId) => run(() => e.deleteMemorialPlan(planId)),
      setMemorialPolicy: (policy) => run(() => e.setMemorialPolicy(policy)),
      setGridRules: (rules) => run(() => e.setGridRules(rules)),
    };
  }

  subscribe(_editionId: number, onChange: () => void): () => void {
    this.listeners.add(onChange);
    return () => this.listeners.delete(onChange);
  }
}
