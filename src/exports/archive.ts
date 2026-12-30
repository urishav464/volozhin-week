// The archive export (DESIGN «סיכונים»: the free plan has no backup — this is
// it): one zip, made in the browser and downloaded, never uploaded. Inside:
//   README.txt       what is in it, in Hebrew, and that it may hold personal data
//   edition.json     the edition — its settings, grid rows, rooms, categories,
//                    team names (no e-mail), roster names, lessons, approaches,
//                    pitches, availability per slot, the escorts' ticks, the activity log,
//                    notes, milestones, the designer's export snapshots, and (v26) the
//                    staff's recommendations and the logistics areas' owners
//   speakers.json    the pool's records of the speakers the edition touched
//                    (no contact detail)
//   kk.json          מכריכה לכריכה: the week's groups (book, place), leaders and
//                    sign-ups (with the trainees' names), the book orders (5ב-2;
//                    no tracks since v15)
//   memorial.json    the edition's memorial plans and the fallen the caller reads
//                    (an admin: the whole cross-year list) — never a contact (5ב-2)
//   sources.json     the sources' files: what each is, whose, where in the zip
//   reviews.json     «איך עבר» of the edition's lessons (milestone 6) — opinions
//                    about the speakers, as its admins and content read them
//   rota.json        «תורנויות» (milestone 7): load_rota's answer — the cohorts,
//                    when each is on campus, the groups and their heads' names,
//                    the duties, the assignments, the staff's shifts and the
//                    Saturday-night preparations; never a phone (format 6, v19:
//                    every cohort with can_drive, every preparation with its
//                    kind — a task or a shopping item — and qty; format 7, v20:
//                    a cohort's trainees, diet numbers and staff contact's name,
//                    cohortDuties — the duties each helps in —, no helps_rota,
//                    diets or staff kind; format 8, v23: every cohort with its
//                    staff's six numbers — staff, staff_diet_*, staff_lodge_m/f,
//                    null = TBD —, and a preparation's cohort_id in place of
//                    its group_id; format 9, v24: the food — meals (each meal's
//                    kind, base N and «נשלח»), mealItems (the base menus),
//                    shopRuns and shopExtras (each run's own lines and «נקנה»
//                    marks); the preparations are tasks alone; format 14, v31:
//                    lodgings — the buildings — and lodgingStays — how many
//                    of each cohort slept in each, by night)
//   sources/<day>/   the files themselves — only when «כולל קבצי המקורות» was
//                    asked for; a file that could not be read is listed in
//                    sources.json and README.txt, not silently left out
//   tracking.xlsx    the tracking table, without phones
//   PERSONAL-DATA_contacts_and_transport.json — only when the caller's RLS
//                    showed any (a global admin): the speakers' contacts, the
//                    lessons' transport details, the families' contact persons
//                    of the fallen this edition has a plan for — never another
//                    year's family (admins only — so only here) — and the group
//                    heads' phones the caller may see (get_rota_contacts) — and v20
//                    the cohorts' staff contacts' phones —, apart, named so
//                    nobody mistakes it.
import { strToU8, zipSync } from "fflate";
import type { KkData } from "../data/kk";
import type { Fallen, FallenContacts } from "../data/memorial";
import type { LessonReview } from "../data/reviews";
import type { ArchiveExtras } from "../data/outputs";
import { isCohortContact, isHeadContact, prepKindOf, type RotaContactRow, type RotaData, staffCountsOf } from "../data/rota";
import { parseSourcePath } from "../data/sourceRules";
import { fallenName } from "../domain/memorial";
import { displayName } from "../domain/names";
import { canDrive, codeOf } from "../domain/rota";
import { DAY_NAMES, fmt } from "../domain/time";
import type { SourceFile, Week } from "../domain/types";
import { PERSONAL_FILE, storedFileName } from "./download";
import { speakersOf } from "./logistics";
import { trackingRows, trackingTable } from "./tracking";
import { toXlsx } from "./xlsx";

export const ARCHIVE_FORMAT = "volozhin-week-archive";
export { PERSONAL_FILE };

/** What the archive reads beyond the Week and the outputs' extras (5ב-2). */
export interface ArchiveMore {
  /** מכריכה לכריכה (load_kk); null: not read. */
  kk: KkData | null;
  /** The fallen the caller reads — an admin: the whole cross-year list. */
  fallen: Fallen[];
  /** The families' contact persons the caller may see, of the fallen this edition has a plan for (plannedFallen) — personal data. */
  fallenContacts: (FallenContacts & { fallen_id: number })[];
  /** «כולל קבצי המקורות»: the files' bytes by id, and those that could not be read. null: not asked for. */
  sources: { bytes: ReadonlyMap<number, Uint8Array>; skipped: { id: number; name: string }[] } | null;
  /** «איך עבר» (milestone 6) as the caller reads them (load_reviews); null: not read. */
  reviews?: LessonReview[] | null;
  /** «תורנויות» (milestone 7, load_rota — never a phone); null or absent: not read. */
  rota?: RotaData | null;
  /** The group heads' and (v20) cohort contacts' phones the caller may see (get_rota_contacts) — personal data, for the personal-data file only. */
  rotaPhones?: RotaContactRow[];
}

export const NO_MORE: ArchiveMore = { kk: null, fallen: [], fallenContacts: [], sources: null, reviews: null, rota: null, rotaPhones: [] };

/**
 * The fallen this edition has a plan for (placed or in the tray), in id order: the only families whose contact person
 * an edition's archive holds — as its speakers' contacts are only the speakers it touched. The cross-year list of the
 * fallen goes in memorial.json as names, never a contact.
 */
export function plannedFallen(week: Pick<Week, "memorialPlans">): number[] {
  return [...new Set((week.memorialPlans ?? []).map((p) => p.fallen_id))].sort((a, b) => a - b);
}

export interface ArchiveInput {
  week: Week;
  extras: ArchiveExtras;
  /** What 5ב-2 adds; absent: none of it (an older caller). */
  more?: ArchiveMore;
  schemaVersion: number;
  /** ISO time of the export. */
  exportedAt: string;
}

/** The sources' total size and count — what «כולל קבצי המקורות» will fetch, said before it starts. */
export function sourcesSize(week: Pick<Week, "sourceFiles">): { count: number; bytes: number } {
  const files = week.sourceFiles ?? [];
  return { count: files.length, bytes: files.reduce((a, f) => a + f.size_bytes, 0) };
}


/**
 * Where a file goes in the zip: sources/<day>/<time>_<id>_<name>. A memorial file goes where its plan is placed now;
 * the poster to sources/שער; a file whose lesson is gone (or a plan in the tray) to sources/בלי-שיבוץ.
 */
export function sourcePath(week: Pick<Week, "lessons" | "memorialPlans">, f: SourceFile): string {
  const name = `${f.id}_${storedFileName(f.display_name, parseSourcePath(f.storage_path)?.ext)}`; // the stored type's extension
  if (f.cover) return `sources/שער/${name}`;
  const placed = f.fallen_id != null ? (week.memorialPlans ?? []).find((p) => p.fallen_id === f.fallen_id)?.lesson_id : undefined;
  const lessonId = f.fallen_id != null ? (placed ?? null) : f.lesson_id;
  const l = lessonId == null ? undefined : week.lessons.find((x) => x.id === lessonId);
  if (!l) return `sources/בלי-שיבוץ/${name}`;
  return `sources/${l.day + 1}-${DAY_NAMES[l.day]}/${fmt(l.start_min).replace(":", "")}_${name}`;
}

function lessonTitleOf(week: Pick<Week, "lessons">, id: number): string | null {
  return week.lessons.find((l) => l.id === id)?.title ?? null;
}

/** The speakers an edition touched: approached, pitched, teaching — or with a slot marked (v14: no approach needed). */
export function touchedSpeakers(week: Week): number[] {
  const ids = new Set<number>();
  for (const a of week.approaches) ids.add(a.speaker_id);
  for (const x of week.lessonSpeakers) ids.add(x.speaker_id);
  for (const v of week.slotAvailability) ids.add(v.speaker_id);
  return [...ids].sort((a, b) => a - b);
}

function readme(input: ArchiveInput, more: ArchiveMore, personal: boolean): string {
  const e = input.week.edition;
  const skipped = more.sources?.skipped ?? [];
  return [
    `ייצוא ארכיון · שבוע וולוז'ין · ${e.label}`,
    `נוצר: ${input.exportedAt}`,
    "",
    "זה הגיבוי של המערכת: כל מה שנשמר על המחזור הזה, כפי שהיה ברגע הייצוא.",
    "",
    "הקבצים:",
    "- edition.json: המחזור, ההגדרות, שורות הרשת, החדרים, הקטגוריות, שמות הצוות (בלי מיילים), שמות החניכים, השיעורים, הפניות, ההצעות, הזמינות, הסימונים של המלווים, יומן הפעולות, הערות הידע, אבני הדרך, הייצואים למעצבת, ההמלצות של הצוות על מרצים והאחראים לתחומי הלוגיסטיקה.",
    "- speakers.json: המרצים שהמחזור נגע בהם (בלי פרטי קשר).",
    more.kk ? "- kk.json: מכריכה לכריכה — הקבוצות של השבוע (הספר והמרחב), המעבירים, ההרשמות (עם שמות החניכים) והזמנות הספרים." : "- מכריכה לכריכה לא נקרא בייצוא הזה.",
    "- memorial.json: תוכניות זמני הזיכרון של המחזור ורשימת החללים של כל השנים (בלי פרטי קשר).",
    "- sources.json: רשימת קבצי המקורות — מה כל קובץ, של איזה שיעור, ואיפה הוא בזיפ.",
    more.reviews ? "- reviews.json: «איך עבר» לכל שיעור שנכתב לו — דעות על המרצים. לשמור במקום מוגן, כמו כל הארכיון." : "- «איך עבר» לא נקרא בייצוא הזה.",
    more.rota
      ? "- rota.json: התורנויות — המכינות (מספרי החניכים והתזונה, צוות המכינה — כמה, התזונה שלו ומי צריך לינה —, איש/אשת הקשר מהצוות, באילו תורנויות כל אחת עוזרת) ומתי כל אחת בקמפוס, הקבוצות ושמות ראשי הקבוצות, התורנויות, השיבוצים, משמרות הצוות, משימות מוצ״ש–ראשון (כל משימה והמכינה שלה), והאוכל: לכל ארוחה קייטרינג או מכינים, לכמה אנשים הכמויות והתפריט, ויציאות הקניות עם הפריטים שנוספו להן וסימוני «נקנה», והלינה: המבנים וכמה מכל מכינה ישנו בכל מבנה בכל לילה (בלי טלפונים)."
      : "- התורנויות לא נקראו בייצוא הזה.",
    more.sources
      ? `- sources/: קבצי המקורות עצמם, בתיקייה לכל יום.${skipped.length ? ` ${skipped.length} קבצים לא נקראו ולא נכללו: ${skipped.map((x) => x.name).join(", ")}.` : ""}`
      : "- קבצי המקורות עצמם לא נכללו (אפשר לבחור «כולל קבצי המקורות»).",
    "- tracking.xlsx: טבלת המעקב (בלי טלפונים).",
    personal
      ? `- ${PERSONAL_FILE}: מידע אישי — פרטי הקשר של המרצים, פרטי ההסעה (כתובות איסוף, נהגים), אנשי הקשר של המשפחות של החללים שיש להם תוכנית במחזור הזה (לא של שנים אחרות) והטלפונים של ראשי הקבוצות ושל אנשי הקשר של המכינות בתורנויות.`
      : "- אין בקובץ הזה פרטי קשר או פרטי הסעה: מי שייצא/ה לא רשאי/ת לראות אותם.",
    "",
    personal
      ? "שימו לב: הארכיון כולל מידע אישי, גם של משפחות שכולות. שומרים אותו במקום מוגן, לא משתפים ולא מעלים אותו לשום מקום, ומוחקים עותקים ישנים."
      : "שימו לב: גם בלי פרטי קשר, הארכיון כולל שמות של מרצים, חניכים וצוות. שומרים אותו במקום מוגן.",
    "",
  ].join("\r\n");
}

/** The archive's files, by name (a test reads them; archiveZip zips them). */
export function archiveFiles(input: ArchiveInput): Record<string, Uint8Array> {
  const { week, extras } = input;
  const more = input.more ?? NO_MORE;
  const touched = new Set(touchedSpeakers(week));
  const speakers = week.speakers.filter((s) => touched.has(s.id));
  const json = (v: unknown) => strToU8(JSON.stringify(v, null, 2));
  const rosterName = new Map(week.roster.map((r) => [r.id, r.full_name]));
  const edition = {
    format: ARCHIVE_FORMAT,
    format_version: 15, // v33: a building carries map_x, map_y, map_angle in place of map_col, map_row; v31: rota.json carries lodgings and lodgingStays; v30: a lesson carries pay_none («בלי תשלום», saved); v29: an approach carries its second_member_id; v26: edition.json carries the staff's recommendations and the logistics areas' owners, an approach its follow_up_on and touched_at, a lesson its transport_asked_at and pay_asked_at (v18's day owners were never in it); v25: a lesson carries transport_arranged (the transport's state — «סודרה»), and its approval is the payment's alone; the personal file's transport rows keep their five fields (arranged read from the lesson); v24: rota.json carries meals, mealItems, shopRuns and shopExtras (the preparations are tasks alone); v23: rota.json's cohorts carry staff/staff_diet_*/staff_lodge_m/f, a preparation its cohort_id (no group_id); v20: rota.json's cohorts carry trainees/diet_*/contact_name and cohortDuties, no helps_rota/diets/staff kind; the cohorts' contacts' phones in the personal file; v19: can_drive, prep kind/qty; v16: rota.json; v15: kk.json without tracks (a group is the week's); v14: slot_availability in place of availability
    schema_version: input.schemaVersion,
    exported_at: input.exportedAt,
    edition: week.edition,
    rows: week.rows,
    rooms: week.rooms,
    categories: week.categories,
    team: week.team.map(({ id, display_name, gender, role }) => ({ id, display_name, gender, role })),
    roster: week.roster.map(({ id, full_name, gender }) => ({ id, full_name, gender })),
    lessons: week.lessons,
    lesson_speakers: week.lessonSpeakers,
    approaches: week.approaches,
    pitches: week.pitches,
    slot_availability: week.slotAvailability,
    escort_ticks: week.escortTicks ?? [],
    recommendations: week.recommendations ?? [],
    area_owners: week.areaOwners ?? [],
    activity: extras.activity,
    notes: extras.notes,
    milestones: extras.milestones,
    export_snapshots: extras.snapshots,
  };
  const files: Record<string, Uint8Array> = {
    "edition.json": json(edition),
    "speakers.json": json({ format: ARCHIVE_FORMAT, exported_at: input.exportedAt, speakers }),
    "tracking.xlsx": toXlsx([trackingTable(trackingRows(week), week.edition.label)], new Date(input.exportedAt)),
  };
  if (more.kk) {
    const kk = more.kk;
    files["kk.json"] = json({
      format: ARCHIVE_FORMAT,
      exported_at: input.exportedAt,
      window: week.edition.settings?.kk_window ?? null,
      groups: kk.groups,
      leaders: kk.leaders.map((x) => ({ ...x, name: x.roster_id != null ? (rosterName.get(x.roster_id) ?? null) : x.label })),
      signups: kk.signups.map((x) => ({ ...x, name: rosterName.get(x.roster_id) ?? null })),
      book_orders: kk.orders,
    });
  }
  files["memorial.json"] = json({
    format: ARCHIVE_FORMAT,
    exported_at: input.exportedAt,
    policy: week.edition.settings?.memorial ?? null,
    plans: (week.memorialPlans ?? []).map((p) => ({ ...p, fallen: fallenName({ fallen: more.fallen.length ? more.fallen : week.fallen }, p.fallen_id) })),
    fallen: (more.fallen.length ? more.fallen : (week.fallen ?? []).map((f) => ({ ...f, note: null, active: true }))).map(({ id, name, gender, note, active }) => ({ id, name, gender, note, active })),
  });
  if (more.reviews) {
    const speakerName = new Map(week.speakers.map((s) => [s.id, displayName(s)]));
    files["reviews.json"] = json({
      format: ARCHIVE_FORMAT,
      exported_at: input.exportedAt,
      reviews: more.reviews.map((r) => ({ ...r, speaker: r.speaker_id != null ? (speakerName.get(r.speaker_id) ?? null) : null, lesson_title: lessonTitleOf(week, r.lesson_id) })),
    });
  }
  if (more.rota) {
    // load_rota's answer, as it came — never a phone: a head's phone is its own table, and a stray key is dropped here too.
    // v19's keys are written out even when a port left them out (absent reads as the column's default); v20 (format 7):
    // the cohorts' numbers and staff contact's name, and the duties each helps in — never the contact's phone. v23 (format
    // 8): the staff's six numbers written out on every cohort (absent: null, TBD), a preparation's cohort (an item's null).
    // v24 (format 9): the food's four lists, as load_rota answered them (absent: none).
    const { presence, groups, duties, assignments, staff } = more.rota;
    const food = { meals: more.rota.meals ?? [], mealItems: more.rota.mealItems ?? [], shopRuns: more.rota.shopRuns ?? [], shopExtras: more.rota.shopExtras ?? [] };
    const lodging = { lodgings: more.rota.lodgings ?? [], lodgingStays: more.rota.lodgingStays ?? [] }; // v31 (format 14)
    const cohortDuties = more.rota.cohortDuties ?? [];
    const cohorts = more.rota.cohorts.map((c) => ({ ...c, ...staffCountsOf(c), can_drive: canDrive(c) }));
    const prep = more.rota.prep.map((t) => ({
      ...t, cohort_id: prepKindOf(t) === "task" ? (t.cohort_id ?? null) : null, kind: prepKindOf(t), qty: prepKindOf(t) === "item" ? (t.qty ?? null) : null,
    }));
    files["rota.json"] = strToU8(
      JSON.stringify(
        { format: ARCHIVE_FORMAT, exported_at: input.exportedAt, shifts: week.edition.settings?.rota_shifts ?? null, cohorts, cohortDuties, presence, groups, duties, assignments, staff, prep, ...food, ...lodging },
        (k, v) => (k === "head_phone" || k === "phone" ? undefined : v),
        2,
      ),
    );
  }
  const included = more.sources?.bytes;
  const skipped = new Set((more.sources?.skipped ?? []).map((x) => x.id));
  const lessonTitle = new Map(week.lessons.map((l) => [l.id, l.title]));
  files["sources.json"] = json({
    format: ARCHIVE_FORMAT,
    exported_at: input.exportedAt,
    files_included: more.sources != null,
    files: (week.sourceFiles ?? []).map((f) => ({
      ...f,
      lesson_title: f.lesson_id != null ? (lessonTitle.get(f.lesson_id) ?? null) : null,
      speakers: f.lesson_id != null ? speakersOf(week, f.lesson_id) || null : null,
      fallen: f.fallen_id != null ? fallenName(week, f.fallen_id) : null,
      in_zip: included?.has(f.id) ? sourcePath(week, f) : null,
      not_read: skipped.has(f.id),
    })),
  });
  if (included) {
    for (const f of week.sourceFiles ?? []) {
      const b = included.get(f.id);
      if (b) files[sourcePath(week, f)] = b;
    }
  }
  const contacts = extras.contacts.filter((c) => c.phone || c.email || c.secretary_note || c.notes);
  const transport = extras.transport.filter((t) => t.pickup_address || t.pickup_time || t.driver_name || t.driver_phone || t.arranged);
  const planned = new Set(plannedFallen(week));
  const families = more.fallenContacts.filter((c) => planned.has(c.fallen_id) && (c.contact_name || c.relation || c.phone || c.email || c.note));
  // the heads' phones the caller was given, of this edition's groups only, by their code; v20 the cohorts' contacts', by cohort
  const rotaGroups = new Map((more.rota?.groups ?? []).map((g) => [g.id, g]));
  const rotaCohorts = new Map((more.rota?.cohorts ?? []).map((c) => [c.id, c]));
  const heads = (more.rotaPhones ?? []).filter(isHeadContact).filter((c) => c.head_phone && rotaGroups.has(c.group_id)).sort((a, b) => a.group_id - b.group_id);
  const cohortPhones = (more.rotaPhones ?? []).filter(isCohortContact).filter((c) => c.phone && rotaCohorts.has(c.cohort_id)).sort((a, b) => a.cohort_id - b.cohort_id);
  const personal = contacts.length > 0 || transport.length > 0 || families.length > 0 || heads.length > 0 || cohortPhones.length > 0;
  if (personal) {
    const name = new Map(week.speakers.map((s) => [s.id, displayName(s)]));
    const fallen = new Map(more.fallen.map((f) => [f.id, f.name]));
    files[PERSONAL_FILE] = json({
      warning: "מידע אישי: פרטי קשר של מרצים, פרטי הסעה, אנשי הקשר של משפחות שכולות, הטלפונים של ראשי הקבוצות ושל אנשי הקשר של המכינות. לשמור במקום מוגן, לא לשתף ולא להעלות לשום מקום.",
      format: ARCHIVE_FORMAT,
      exported_at: input.exportedAt,
      edition: { id: week.edition.id, label: week.edition.label },
      speaker_contacts: contacts.map((c) => ({ speaker: name.get(c.speaker_id) ?? null, ...c })),
      transport_details: transport,
      family_contacts: families.map((c) => ({ fallen: fallen.get(c.fallen_id) ?? null, ...c })),
      rota_head_phones: heads.map((c) => ({ group: codeOf(more.rota!, rotaGroups.get(c.group_id)!), group_id: c.group_id, head_phone: c.head_phone })),
      rota_cohort_contacts: cohortPhones.map((c) => {
        const cohort = rotaCohorts.get(c.cohort_id)!;
        return { cohort: cohort.name, cohort_id: c.cohort_id, contact_name: cohort.contact_name, phone: c.phone };
      }),
    });
  }
  files["README.txt"] = strToU8(readme(input, more, personal));
  return files;
}

/** The zip: the sources' bytes stored as they are (PDFs and pictures are compressed already), the rest deflated. */
export function archiveZip(input: ArchiveInput): Uint8Array {
  const files = archiveFiles(input);
  const entries: Record<string, Uint8Array | [Uint8Array, { level: 0 }]> = {};
  for (const [name, bytes] of Object.entries(files)) entries[name] = name.startsWith("sources/") ? [bytes, { level: 0 }] : bytes;
  return zipSync(entries, { level: 6, mtime: new Date(input.exportedAt) });
}
