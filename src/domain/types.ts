// The week's domain — the same shapes the database returns (supabase/schema.sql)
// and DemoPort holds in memory. Screens and rules only ever see these.
import type { Role } from "../data/types";
import type { Day } from "./time";

export type Gender = "m" | "f";

export type RowKind = "lesson" | "fixed" | "kk" | "memorial";

/** A row of the week's grid: a lesson slot, a fixed block (meal/חבורות), מכריכה לכריכה, or a memorial slot. */
export interface GridRow {
  id: number;
  start_min: number;
  end_min: number;
  kind: RowKind;
  label: string;
  days: Day[];
}

export interface Room {
  id: number;
  name: string;
  sort: number;
  is_default: boolean;
}

export interface Category {
  id: number;
  name: string;
  color: string;
  sort: number;
  active: boolean;
}

export type Vetting = "pending" | "approved" | "rejected";

/** How a speaker prefers to be reached (the channel only — never the number or address). */
export type ContactPref = "phone" | "whatsapp" | "email" | "secretary";

/** A person in the cross-year pool. Contact details are NOT here — they live in speaker_contacts. */
export interface Speaker {
  id: number;
  title: string | null;
  /** Without the title («פלונית אלמונית»). */
  name: string;
  /** Tells two people of the same name apart («ירושלים», «מכון X»); required when the name key is taken. */
  disambiguator: string | null;
  /** What someone typed — never guessed from the name. */
  gender: Gender | null;
  affiliation: string | null;
  bio_short: string | null;
  topics: string[];
  contact_pref: ContactPref | null;
  vetted: Vetting;
  /** The admin who approved or rejected (a members.id), and their word on it — the team sees both. */
  vetted_by: number | null;
  vetted_note: string | null;
  retired: boolean;
  name_key: string;
  version: number;
  /** v19: a short description for the guests' schedule (≤ 600, no contact); absent = null. Kept with the speaker across years. */
  public_bio?: string | null;
  /** v19: a photo for the guests' schedule is stored (speaker_photos — its bytes come one speaker at a time); absent = false. */
  has_photo?: boolean;
}

/** speaker_contacts — reached only through the port's contacts calls, never in a Week or in Realtime. */
export interface SpeakerContacts {
  phone: string | null;
  email: string | null;
  secretary_note: string | null;
  notes: string | null;
}

export type ApproachStatus = "claimed" | "approached" | "positive" | "declined" | "no_answer";

/** Who handles a speaker this year — exactly one approach per speaker per edition. */
export interface Approach {
  id: number;
  speaker_id: number;
  owner_member_id: number | null;
  /** v29: a second handler beside the owner (set_second_handler), never the owner; null/absent = none. Ask isHandler (src/domain/handler.ts). */
  second_member_id?: number | null;
  status: ApproachStatus;
  avail_note: string | null;
  /** A hand-over («העברה») the handler offered this member, waiting for their answer. */
  offered_to: number | null;
  version: number;
  /**
   * v19: the handler (or an admin) approved showing this speaker — name, description, photo — on this edition's guests'
   * schedule (`set_public_ok`); absent = false. Never copied to the next edition.
   */
  public_ok?: boolean;
  /**
   * v26: «לחזור ב-» — the date (YYYY-MM-DD) the handler means to come back to the speaker; null/absent = none. Written
   * through set_approach_status (the handler or an edition admin).
   */
  follow_up_on?: string | null;
  /**
   * v26: when anything last happened to the speaker in the edition (ISO UTC) — the database's clock, on every action
   * (app.touch_approach / the engine's `touch`); «תקוע» after settings.stale_days of none. Absent: unknown (never stale).
   */
  touched_at?: string;
}

/**
 * v14: a speaker's word on one lesson row of one day this edition — «יכול/ה» (can) or «לא» (cannot); no row = nothing
 * said («לא ידוע»). Any content member writes it (no approach needed); the whole team reads it (src/domain/availability.ts).
 */
export interface SlotAvailability {
  id: number;
  speaker_id: number;
  day: Day;
  row_id: number;
  kind: "can" | "cannot";
  note: string | null;
  updated_by: number | null;
}

export type LessonKind = "lesson" | "memorial";
export type LessonState = "draft" | "closed" | "cancelled";
export type SourcesKind = "pending" | "sheet" | "presentation" | "sheet_presentation" | "sheet_video" | "none" | "other";
/** What was asked for the speaker's travel: nothing, one way, or both ways. */
export type Transport = "none" | "one_way" | "round_trip";
/**
 * The word on the PAYMENT (v25 — before, the payment and the transport together): none asked, waiting, approved,
 * rejected. 'pending' only with an amount.
 */
export type Approval = "none" | "pending" | "approved" | "rejected";
/**
 * v25: a transport's own state, with no approval step — none asked; «התבקשה» (requested: a kind, not arranged);
 * «סודרה» (arranged: logistics set a driver and a time). Derived from `transport` and `transport_arranged`
 * (transportState, src/domain/stages.ts).
 */
export type TransportState = "none" | "requested" | "arranged";
export type PrintWhen = "none" | "before" | "same_day";

/** One lesson — or a shaped cell with no speaker yet (a draft). Every output is derived from these. */
export interface Lesson {
  id: number;
  kind: LessonKind;
  state: LessonState;
  day: Day;
  start_min: number;
  end_min: number;
  room_id: number;
  title: string | null;
  category_id: number | null;
  audience: string | null;
  teach_min: number | null;
  parallel_reason: string | null;
  // ---- payment and transport (milestone 3): what the handler asked, and the word on the payment
  /** Whole shekels; null = none asked (a volunteer, or not decided) — never a default. */
  pay_amount: number | null;
  transport: Transport;
  /**
   * v25: «סודרה» — logistics set the transport's driver and time (set_transport_driver). The state is the lesson's,
   * in the Week for every member; the driver, the phone and the pickup stay in transport_details. Never true with
   * transport 'none'.
   */
  transport_arranged: boolean;
  /** The payment's (v25: the payment's alone). */
  approval: Approval;
  approval_note: string | null;
  /** Who decided the payment (members.id), and when. */
  approved_by: number | null;
  approved_at: string | null;
  /** Logistics marked the approved payment paid. */
  paid_at: string | null;
  // ---- the summary message to the speaker
  confirm_sent_at: string | null;
  confirm_sent_by: number | null;
  /** The lesson changed after the message went out: «לעדכן את המרצה». */
  needs_reconfirm: boolean;
  // ---- the escort
  /** A trainee of the edition's roster. */
  escort_roster_id: number | null;
  self_intro: boolean;
  escort_note: string | null;
  // ---- sources
  sources_kind: SourcesKind;
  print_when: PrintWhen;
  sources_note: string | null;
  /** http(s) only. */
  presentation_url: string | null;
  in_reader: boolean;
  version: number;
  updated_by: number | null;
  /**
   * v19: a short description for the guests' schedule (≤ 400, no contact); absent = null. Not a stage field — a reopen
   * keeps it, like the title.
   */
  public_note?: string | null;
  /**
   * v26: when the handler last asked or changed the transport (set_transport_request — never logistics' own arranging),
   * and when an amount was last set or changed (set_payment) — ISO UTC, the database's clock; null/absent: never. The
   * logistics home's «חדש מאז הביקור הקודם». A reopen clears both.
   */
  transport_asked_at?: string | null;
  pay_asked_at?: string | null;
  /** v30: the handler saved «בלי תשלום» (set_payment with no amount); absent = false: nobody decided yet. */
  pay_none?: boolean;
}

/** A new lesson's stage fields — nothing asked, nothing sent, no escort, sources pending (the database's defaults). */
export const LESSON_STAGE_DEFAULTS = {
  pay_amount: null,
  transport: "none",
  transport_arranged: false,
  approval: "none",
  approval_note: null,
  approved_by: null,
  approved_at: null,
  paid_at: null,
  confirm_sent_at: null,
  confirm_sent_by: null,
  needs_reconfirm: false,
  escort_roster_id: null,
  self_intro: false,
  escort_note: null,
  sources_kind: "pending",
  print_when: "none",
  sources_note: null,
  presentation_url: null,
  in_reader: false,
  transport_asked_at: null,
  pay_asked_at: null,
  pay_none: false,
} as const satisfies Partial<Lesson>;

/**
 * Pickup and driver — personal data: transport_details, reached only through
 * the port's transport calls (app.may_see_transport), never in a Week or Realtime.
 * (v18's `pickup_min`, the pickup time in the day's minutes, comes only with the
 * transports read — LessonTransport, src/data/commands.ts.) `arranged` is the
 * lesson's own state (v25: lessons.transport_arranged), read beside the row.
 */
export interface TransportDetails {
  pickup_address: string | null;
  /** As the team writes it («07:15», «אחרי השיעור»). */
  pickup_time: string | null;
  driver_name: string | null;
  driver_phone: string | null;
  arranged: boolean;
}

/** One of the year's trainees (roster) — a name only, never a contact detail. Escorts come from here. */
export interface RosterMember {
  id: number;
  full_name: string;
  gender: Gender | null;
}

/** The lesson facts an escorts' duty phrase applies to (src/domain/escorts.ts). */
export type DutyWhen = "always" | "self_intro" | "escort_intro" | "transport" | "memorial";

/** One phrase of «משהו שחשוב לדעת», as the instructor pasted it, and when it applies. */
export interface DutyPhrase {
  when: DutyWhen;
  text: string;
}

export interface LessonSpeaker {
  lesson_id: number;
  speaker_id: number;
  role: "lead" | "co";
}

export type PitchState = "candidate" | "approached" | "declined" | "accepted" | "withdrawn" | "superseded";

/** "I approached this speaker about this cell" — the link between a speaker and a lesson. */
export interface Pitch {
  id: number;
  lesson_id: number;
  approach_id: number;
  state: PitchState;
  proposed_by: number | null;
  at: string;
}

export interface TeamMember {
  id: number;
  display_name: string;
  gender: Gender | null;
  role: Role;
}

export interface EditionSettings {
  lesson_minutes?: number;
  row_minutes?: number;
  max_category_per_day?: number;
  /** v13: how far apart a day's closed women and men may be before it is «לא מאוזן»; absent = 1, «הצעה» (src/rules/balance.ts). */
  gender_tolerance?: number;
  /** The titles a speaker may carry this edition; absent = DEFAULT_TITLES (src/data/speakerRules.ts). */
  titles?: string[];
  /** The summary message's template (src/domain/message.ts) — the instructor's own wording; absent until pasted. */
  confirm_template?: string;
  /** v14: «נקודות לשיחה» (src/domain/callPoints.ts) — absent = the instructor's own text, built into the code. */
  call_template?: string;
  /** The escorts' «משהו שחשוב לדעת» phrases — the instructor's own; absent until pasted. */
  duty_phrases?: DutyPhrase[];
  /** מכריכה לכריכה's sign-up window (ISO instants, as toISOString writes them); absent = closed. The admin sets it. */
  kk_window?: { opens_at: string; closes_at: string };
  /** The reader's two running headers, [left, right] — the admin's own words; absent until typed (never seeded). */
  reader_headers?: [string, string];
  /** The reader's cover: one of the edition's posters (a SourceFile with `cover`); absent = a schedule page made from the week. */
  reader_cover?: number;
  /** The memorial policy — the staff meeting's (DESIGN «זמני זיכרון»); each part absent until decided, never seeded. */
  memorial?: MemorialPolicy;
  /** v16 «תורנויות»: the two cuts between the three shifts and their names; absent = last year's (src/domain/rota.ts). */
  rota_shifts?: RotaShiftsSetting;
  /** v19: logistics (or an admin) marked the reader sent to print — when (ISO UTC) and by whom (members.id); absent = not sent. */
  reader_sent?: { at: string; by: number | null };
  /** v27: each morning's topic by day ("1"–"4"; Sunday none) — schema.sql's v27 step writes it for תשפ"ז; no screen edits it (src/domain/dayTopics.ts). */
  day_topics?: Partial<Record<"0" | "1" | "2" | "3" | "4", string>>;
  /** The content team's groups and their slots — the owner's SQL writes it; no screen edits it (src/domain/contentGroups.ts). */
  content_groups?: ContentGroup[];
  /** v26: «תקוע» after this many days with nothing done (1–60, set_grid_rules); absent = 7, «הצעה» (STALE_DAYS, src/domain/pipeline.ts). */
  stale_days?: number;
}

/** One group of the content team: its name, its topics, who is in it (members.id), and the slots it answers for. */
export interface ContentGroup {
  name: string;
  topics: string[];
  members: number[];
  slots: ContentGroupSlot[];
}

/** A slot by its day and its row's start; the topic to bring there, null while TBD. */
export interface ContentGroupSlot {
  day: Day;
  start: number;
  topic: string | null;
}

/** settings.rota_shifts: cuts [morning→afternoon, afternoon→night] in the day's minutes (390 < a < b < 1830, ×5 — the staff clock, STAFF_DAY_START), three names. */
export interface RotaShiftsSetting {
  cuts: [number, number];
  labels: [string, string, string];
}

/** settings.memorial: where memorial times go (free text), the most minutes one may take, whether one next to a meal is warned about. */
export interface MemorialPolicy {
  placement?: string;
  max_minutes?: number;
  warn_adjacent_meal?: boolean;
}

/** What the family said: not contacted yet, invited, confirmed, cannot come, someone else speaks. */
export type FamilyStatus = "not_contacted" | "invited" | "confirmed" | "cannot_come" | "other_speaker";

/**
 * One fallen's plan for the edition (memorial_plans): the family's status, who speaks, the planned minutes, a hard
 * stop, the reader's materials note — and the memorial slot it is placed on. Never a family's contact detail.
 */
export interface MemorialPlan {
  id: number;
  fallen_id: number;
  /** The memorial slot (a lesson of kind 'memorial') it is placed on; null: in the tray. */
  lesson_id: number | null;
  family_status: FamilyStatus;
  /** Who speaks — as the instructor writes it, never a phone. */
  speaker_text: string | null;
  planned_minutes: number | null;
  hard_stop: boolean;
  /** What the reader takes for this time (a page, a text), as a note. */
  materials_note: string | null;
  version: number;
}

/** A fallen the edition has a plan for — the name the grid's yellow card shows (the full record: src/data/memorial.ts). */
export interface FallenName {
  id: number;
  name: string;
  gender: Gender | null;
}

export interface Edition {
  id: number;
  label: string;
  kind: "real" | "practice" | "demo" | "archive";
  start_date: string | null;
  first_day_from: number | null;
  last_day_until: number;
  status: "planning" | "active" | "archived";
  settings: EditionSettings;
  /**
   * When the edition's private data was deleted after the week (v12, public.purge_edition_private — the first time):
   * its transport details gone, its links revoked. Absent or null: not purged.
   */
  purged_at?: string | null;
}

/** v26: «בעדיפות» (high) or «מומלץ/ת» (normal). */
export type RecommendationPriority = "high" | "normal";

/**
 * v26: the staff recommend a speaker for this edition (speaker_recommendations) — a priority, a short note (≤ 300, no
 * phone or e-mail) and, optionally, «מוצע ל-» one content member. Not exclusive: «נלקח/ה» is derived — an approach for that
 * speaker in the edition. The edition's admins write it (src/data/recommendations.ts); the team reads it. No contact detail.
 */
export interface Recommendation {
  id: number;
  speaker_id: number;
  priority: RecommendationPriority;
  note: string | null;
  suggested_to: number | null;
  created_by: number | null;
  created_at: string;
}

/** v26: who in the logistics team answers for one of the five areas (src/screens/logistics/areas.ts). */
export interface AreaOwner {
  area: "speakers" | "rota" | "staff" | "trainees" | "prints";
  member_id: number;
}

/** Everything the grid screen needs for one edition, loaded at once (~150 lessons: small). */
export interface Week {
  edition: Edition;
  rows: GridRow[];
  rooms: Room[];
  categories: Category[];
  speakers: Speaker[];
  approaches: Approach[];
  /** v14: availability per slot (replaces v6's per approach and part of day). */
  slotAvailability: SlotAvailability[];
  lessons: Lesson[];
  lessonSpeakers: LessonSpeaker[];
  pitches: Pitch[];
  team: TeamMember[];
  /** The edition's trainees (names only), for escorts. */
  roster: RosterMember[];
  /** The escorts' ticks, written through their links (v9) — the team reads them. */
  escortTicks: EscortTick[];
  /** The sources' files (v10): their rows — the bytes are in Storage, read through short-lived URLs. */
  sourceFiles: SourceFile[];
  /** The memorial plans (v11) — never a family's contact. */
  memorialPlans: MemorialPlan[];
  /** The names of the fallen those plans are for (v11). */
  fallen: FallenName[];
  /** v26: the staff's recommendations for this edition (speaker_recommendations), by id. (v18's dayOwners: gone in v26.) */
  recommendations: Recommendation[];
  /** v26: the logistics areas' owners (logistics_area_owners), by area. */
  areaOwners: AreaOwner[];
}

/** The five types the sources bucket takes (v19: a pptx, only as a presentation). */
export type SourceMime =
  | "application/pdf"
  | "image/png"
  | "image/jpeg"
  | "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
  | "application/vnd.openxmlformats-officedocument.presentationml.presentation";

/** v19: what a file is for — a lesson's source (the reader's), or a presentation shown in the room (never in the reader). */
export type SourceKind = "source" | "presentation";

/** One uploaded file (source_files): a lesson's source, or the reader's poster (`cover`). */
export interface SourceFile {
  id: number;
  /** null: the poster, or a lesson deleted since (its file stays for removal) — or (v19) the week's presentation. */
  lesson_id: number | null;
  cover: boolean;
  /** v19: absent = "source". A presentation is never in the reader, never the cover. */
  kind?: SourceKind;
  /** The lesson's lead speaker when it arrived — another lead now: «מהמרצה הקודם», never in the reader. */
  speaker_id: number | null;
  /** A memorial slot's file: the fallen of the plan it came for (v11) — the reader takes it wherever that plan is placed. */
  fallen_id: number | null;
  /** <edition>/<lesson|cover>/<uuid>-<safe ascii name> — never the original name. */
  storage_path: string;
  /** The name the file had (Hebrew, usually). */
  display_name: string;
  mime: SourceMime;
  size_bytes: number;
  /** Counted in the browser on upload (a PDF); an image is 1; Word, or a PDF that could not be read: null. */
  page_count: number | null;
  uploaded_by: number | null;
  uploaded_at: string;
}

/** The four things an escort ticks off: reminded the speaker, met them at the parking, introduced them, gave the gift. */
export const TICK_ITEMS = ["reminded", "met", "introduced", "gift"] as const;
export type TickItem = (typeof TICK_ITEMS)[number];

/** One tick, and when it was made (the first time is kept). */
export interface EscortTick {
  lesson_id: number;
  item: TickItem;
  at: string;
}

/** Pitch states that still mean "in play" for a cell. */
export const LIVE_PITCH: ReadonlySet<PitchState> = new Set(["candidate", "approached"]);
