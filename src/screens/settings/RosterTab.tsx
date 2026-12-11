// «חניכים» — the year's ~61 trainees, by name only (escorts pick from it, and
// מכריכה לכריכה will). The list itself, its paste and its deletes are
// RosterList.tsx — the escorts' page (/escorts) draws the same one.
import type { Edition } from "../../domain/types";
import { EditionPicker, Loading, Panel, useSettings } from "./kit";
import { RosterList } from "./RosterList";

interface Props {
  editions: Edition[];
  editionId: number | null;
  setEditionId: (id: number) => void;
}

export function RosterTab({ editions, editionId, setEditionId }: Props) {
  const { port, notify, clear, wide } = useSettings();

  if (editions.length === 0) {
    return (
      <Panel title="רשימת החניכים">
        <p className="text-ink-soft">הרשימה שייכת למחזור. קודם פותחים את המחזור של השנה (לשונית «מחזור»).</p>
      </Panel>
    );
  }

  return (
    <>
      <EditionPicker editions={editions} value={editionId} onChange={setEditionId} />
      {editionId == null ? <Loading /> : <RosterList key={editionId} port={port} editionId={editionId} notify={notify} clear={clear} wide={wide} canEdit />}
    </>
  );
}
