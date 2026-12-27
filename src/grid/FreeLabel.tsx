// What a free lesson cell says, in both views of the week: «פנוי», the row's own name, and — when the content team's
// groups are set (src/domain/contentGroups.ts) — whose slot it is and its topic, the viewer's own marked «שלנו».
import type { CellGroup } from "../domain/contentGroups";

export function FreeLabel({ rowLabel, group }: { rowLabel: string; group: CellGroup | null }) {
  return (
    <span className="block max-w-full min-w-0 px-1">
      <span className="block truncate">
        פנוי{rowLabel && group ? ` · ${rowLabel}` : ""}
      </span>
      {rowLabel && !group && <span className="block text-[10px]">{rowLabel}</span>}
      {group && (
        <span data-cell-group={group.name} data-mine={group.mine || undefined} title={group.topic ? `${group.name}: ${group.topic}` : group.name} className={`block truncate leading-tight ${group.mine ? "font-bold text-navy" : "text-ink-soft"}`}>
          {group.name}
          {group.mine && " (שלנו)"}
          {group.topic && ` · ${group.topic}`}
        </span>
      )}
    </span>
  );
}

/** The cell's frame when it is the viewer's own group's. */
export const MINE_CELL = "border-2 border-navy bg-accent-soft";
