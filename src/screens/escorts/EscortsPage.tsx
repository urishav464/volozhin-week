// «מלווים» — the escorts page (the logistics areas, PR A): the trainees' list, the suggested assignment and the
// assignment per lesson, in one place; also at /escorts. A placeholder until the page is built.
import type { DataPort } from "../../data/port";
import type { Me } from "../../data/types";

export function EscortsPage(_props: { port: DataPort; me: Me; embedded?: boolean }) {
  return <p className="text-ink-soft">מלווים</p>;
}
