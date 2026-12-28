// What a free lesson cell says, in both views of the week: «פנוי», the row's own name, and — when the content team's
// groups are set (src/domain/contentGroups.ts) — whose slot it is and its topic, the viewer's own marked «שלנו».
import type { CellGroup } from "../domain/contentGroups";
import type { Day } from "../domain/time";
import { type CardOwners, fadedBy, type Lens } from "./LessonCard";
import type { GridModel } from "./model";
import { slotOwnerKey } from "./owners";

/** `who`: under «אחריות» (v28) — the group's members, in the topic's place. */
export function FreeLabel({ rowLabel, group, who }: { rowLabel: string; group: CellGroup | null; who?: string }) {
  return (
    <span className="block max-w-full min-w-0 px-1">
      <span className="block truncate">
        פנוי{rowLabel && group ? ` · ${rowLabel}` : ""}
      </span>
      {rowLabel && !group && <span className="block text-[10px]">{rowLabel}</span>}
      {group && (
        <span data-cell-group={group.name} data-mine={group.mine || undefined} title={(who ?? group.topic) ? `${group.name}: ${who ?? group.topic}` : group.name} className={`block truncate leading-tight ${group.mine ? "font-bold text-navy" : "text-ink-soft"}`}>
          {group.name}
          {group.mine && " (שלנו)"}
          {!who && group.topic && ` · ${group.topic}`}
        </span>
      )}
      {group && who && <span className="line-clamp-2 leading-tight text-ink-soft">{who}</span>}
    </span>
  );
}

/** The cell's frame when it is the viewer's own group's. */
export const MINE_CELL = "border-2 border-navy bg-accent-soft";

/** A free cell under «אחריות» (v28): its group's colour as the stripe, its members, and faded by «רק של X». Any other lens: nothing. */
export function freeCellOwner(model: GridModel, lens: Lens, owners: CardOwners | undefined, day: Day, start: number) {
  if (lens !== "owner") return { who: undefined, style: undefined, fade: "", key: undefined };
  const entry = owners?.of.get(slotOwnerKey(model, day, start) ?? -1);
  return {
    who: entry?.who || undefined,
    style: entry && { borderInlineStartWidth: 8, borderInlineStartColor: entry.color },
    fade: fadedBy(owners, entry?.key ?? null) ? "opacity-30" : "",
    key: entry?.key ?? "none",
  };
}
