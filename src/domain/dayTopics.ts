// v27: each morning's topic (the owner's «הבקרים שלנו בלו"ז השבועי»: Monday תנ"ך, Tuesday ציונות, Wednesday גמרא,
// Thursday פילוסופיה; Sunday none) — settings.day_topics, written once by schema.sql's v27 step for תשפ"ז; no screen
// edits it. The day's header shows it.
import type { EditionSettings } from "./types";
import type { Day } from "./time";

/** The day's morning topic, trimmed; null when the edition has none for that day (or what is stored is not a line). */
export function dayTopic(settings: EditionSettings | null | undefined, day: Day): string | null {
  const v = settings?.day_topics?.[String(day) as `${Day}`];
  if (typeof v !== "string") return null;
  const t = v.replace(/\s+/g, " ").trim();
  return t && t.length <= 40 ? t : null;
}
