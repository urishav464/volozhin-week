// «לינה»'s drawn map (schema v33): the campus (campusGround.ts) with the edition's own buildings on it — blue for men, pink
// for women, lilac for either — each filled as far as its beds are taken that night, and how many are free written on it.
// On a phone the whole campus shows with the free beds' numbers alone, and a tap comes closer, to the names; a computer
// starts with everything. Two uses: picking a building (`pick`), and pointing at a place for one (`point`, its form).
import { type KeyboardEvent, type MouseEvent, useId, useLayoutEffect, useRef, useState } from "react";
import { type BuildingNight, nightGender } from "../../../domain/lodging";
import type { RotaLodging } from "../../../data/rota";
import { GROUND, MAP_H, MAP_W, STAFF } from "./campusGround";

const COLOR = {
  m: { bed: "#74b3ea", room: "#d3e8fa", line: "#1f6fb5" },
  f: { bed: "#f193ab", room: "#fcdbe3", line: "#b83a5e" },
  either: { bed: "#c9b6e6", room: "#ece4f7", line: "#6b4aa0" },
} as const;
const INK = "#14233f";
/** A caravan on the drawing, and a yurt's radius. */
const L = 132;
const T = 64;
const R = 50;
/** Closer than this the names are readable; farther, the numbers alone. */
const NEAR = 0.5;

export const mapColor = (g: "m" | "f" | null) => COLOR[g ?? "either"];
export const freeWords = (free: number | null) => (free == null ? "פנוי: TBD" : free === 0 ? "מלא" : free === 1 ? "מיטה פנויה" : `${free} פנויות`);
/** On the map «קרוואן 5» is «5», as people call it. */
const short = (name: string) => name.replace(/^קרוואן\s+(?=\d+$)/, "");
const at = (l: Pick<RotaLodging, "map_x" | "map_y">) => `translate(${((l.map_x ?? 0) * MAP_W) / 1000} ${((l.map_y ?? 0) * MAP_H) / 1000})`;

function Shape({ b, on, far }: { b: BuildingNight; on: boolean; far: boolean }) {
  const l = b.lodging;
  const c = mapColor(nightGender(b));
  const full = l.beds ? Math.min(1, b.taken / l.beds) : 0;
  const clip = useId();
  const name = short(l.name);
  const line = { fill: "none", stroke: on ? INK : c.line, strokeWidth: on ? 7 : 3, strokeDasharray: b.free == null ? "9 6" : undefined };
  return (
    <>
      <g transform={`rotate(${l.map_angle ?? 0})`}>
        {l.kind === "yurt" ? (
          <>
            <circle cx={6} cy={8} r={R} fill="#5b4a2b" opacity={0.28} />
            <circle r={R} fill={c.room} />
            <clipPath id={clip}><circle r={R} /></clipPath>
            <rect x={-R} y={R - 2 * R * full} width={2 * R} height={2 * R * full} fill={c.bed} clipPath={`url(#${clip})`} />
            <circle r={R} {...line} />
          </>
        ) : (
          <>
            <rect x={-L / 2 + 6} y={-T / 2 + 8} width={L} height={T} rx={6} fill="#5b4a2b" opacity={0.3} />
            <rect x={-L / 2} y={-T / 2} width={L} height={T} rx={6} fill={c.room} />
            <clipPath id={clip}><rect x={-L / 2} y={-T / 2} width={L} height={T} rx={6} /></clipPath>
            <rect x={L / 2 - L * full} y={-T / 2} width={L * full} height={T} fill={c.bed} clipPath={`url(#${clip})`} />
            <rect x={-L / 2} y={-T / 2} width={L} height={T} rx={6} {...line} />
          </>
        )}
        {!far && (
          <g textAnchor="middle" fill={INK}>
            <text y={-4} fontWeight={800} fontSize={Math.min(/^\d+$/.test(name) ? 30 : 25, 215 / Math.max(1, name.length))}>{name}</text>
            <text y={21} fontWeight={700} fontSize={20}>{freeWords(b.free)}</text>
          </g>
        )}
      </g>
      {far && <text y={17} textAnchor="middle" fill={INK} fontWeight={800} fontSize={50}>{b.free ?? "?"}</text>}
    </>
  );
}

export function CampusMap({ buildings, places, selected, label, pick, point }: {
  buildings: BuildingNight[];
  places: RotaLodging[];
  selected: number | null;
  /** What a building's button says: its name, whose it is, what is free. */
  label: (b: BuildingNight) => string;
  pick?: (id: number) => void;
  /** A place pointed at (0–1000 from the left and from the top). */
  point?: (x: number, y: number) => void;
}) {
  const box = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  /** null: the whole campus in the frame's width. */
  const [zoom, setZoom] = useState<number | null>(null);
  /** Where the frame's middle goes once a zoom is drawn, in the drawing's own units. */
  const centre = useRef<[number, number] | null>(null);
  useLayoutEffect(() => {
    const el = box.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setWidth(el.clientWidth));
    setWidth(el.clientWidth);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const fit = width / MAP_W;
  const scale = Math.max(fit, zoom ?? 0);
  const far = scale < NEAR;
  useLayoutEffect(() => {
    const el = box.current;
    if (!el || !centre.current) return;
    const [x, y] = centre.current;
    centre.current = null;
    el.scrollLeft = x * scale - el.clientWidth / 2;
    el.scrollTop = y * scale - el.clientHeight / 2;
  }, [scale]);
  const zoomTo = (next: number, to?: [number, number]) => {
    const el = box.current;
    if (!el || !scale) return;
    centre.current = to ?? [(el.scrollLeft + el.clientWidth / 2) / scale, (el.scrollTop + el.clientHeight / 2) / scale];
    setZoom(next <= fit ? null : Math.min(1.5, next));
  };
  const spot = (ev: MouseEvent<SVGSVGElement>): [number, number] => {
    const r = ev.currentTarget.getBoundingClientRect();
    return [(ev.clientX - r.left) / scale, (ev.clientY - r.top) / scale];
  };
  const click = (ev: MouseEvent<SVGSVGElement>) => {
    const [x, y] = spot(ev);
    if (far) return zoomTo(0.72, [x, y]);
    if (point) point(Math.round((x / MAP_W) * 1000), Math.round((y / MAP_H) * 1000));
    const id = (ev.target as Element).closest("[data-map-lodging]")?.getAttribute("data-map-lodging");
    if (id && pick) pick(Number(id));
  };
  const key = (ev: KeyboardEvent, id: number) => {
    if (ev.key !== "Enter" && ev.key !== " ") return;
    ev.preventDefault();
    pick?.(id);
  };
  // the picked one last: its outline above its neighbours'
  const shown = buildings.filter((b) => b.lodging.map_x != null).sort((a, b) => Number(a.lodging.id === selected) - Number(b.lodging.id === selected));
  const zoomButton = "min-h-11 min-w-11 rounded-lg border border-line bg-card px-3 font-bold text-navy shadow-sm hover:border-navy disabled:opacity-50";
  return (
    <div data-campus-map className="overflow-hidden rounded-xl border border-line">
      <div className="flex min-h-11 flex-wrap items-center gap-2 bg-card p-2 text-sm">
        <span className="min-w-0 grow text-ink-soft">
          {far ? "המספר: כמה מיטות פנויות. לוחצים על המפה כדי להתקרב." : point ? "לוחצים על המפה במקום של המבנה." : "לוחצים על מבנה כדי לראות מי ישנים בו ולשבץ."}
          {!far && places.length > 0 && <span className="block">בירוק: אולמות ומשרדים. לא ישנים בהם.</span>}
        </span>
        <button type="button" className={zoomButton} disabled={zoom == null} onClick={() => zoomTo(0)}>כל הקמפוס</button>
        <button type="button" className={zoomButton} disabled={zoom == null} onClick={() => zoomTo(scale / 1.35)} aria-label="הקטנת המפה">−</button>
        <button type="button" className={zoomButton} disabled={scale >= 1.5} onClick={() => zoomTo(scale * 1.35)} aria-label="הגדלת המפה">+</button>
      </div>
      <div ref={box} dir="ltr" className="max-h-[75vh] overflow-auto overscroll-contain bg-sand-soft">
        <svg
          viewBox={`0 0 ${MAP_W} ${MAP_H}`}
          width={scale ? MAP_W * scale : "100%"}
          height={scale ? MAP_H * scale : undefined}
          direction="rtl"
          role="group"
          aria-label="מפת הקמפוס"
          onClick={click}
          className={`block ${point || far ? "cursor-pointer" : ""}`}
        >
          <g aria-hidden="true" dangerouslySetInnerHTML={{ __html: GROUND }} />
          {!far && STAFF.filter(([x, y]) => ![...places, ...buildings.map((b) => b.lodging)].some((p) => p.map_x != null && Math.hypot((p.map_x * MAP_W) / 1000 - x, (p.map_y! * MAP_H) / 1000 - y) < 40)).map(([x, y, a]) => (
            <text key={`${x}-${y}`} aria-hidden="true" transform={`translate(${x} ${y}) rotate(${a})`} y={7} textAnchor="middle" fontWeight={700} fontSize={19} fill="#75643f">צוות</text>
          ))}
          {!far && places.filter((p) => p.map_x != null).map((p) => (
            <g key={p.id} transform={at(p)}>
              <text transform={`rotate(${p.map_angle ?? 0})`} y={7} textAnchor="middle" fontWeight={500} fontSize={19} fill="#5d6549">{p.name}</text>
            </g>
          ))}
          {shown.map((b) => (
            <g
              key={b.lodging.id}
              data-map-lodging={b.lodging.id}
              transform={at(b.lodging)}
              {...(pick && { role: "button", tabIndex: 0, "aria-pressed": b.lodging.id === selected, "aria-label": label(b), onKeyDown: (ev: KeyboardEvent) => key(ev, b.lodging.id) })}
              className={pick ? "cursor-pointer" : "pointer-events-none"}
            >
              <Shape b={b} on={b.lodging.id === selected} far={far} />
            </g>
          ))}
        </svg>
      </div>
    </div>
  );
}
