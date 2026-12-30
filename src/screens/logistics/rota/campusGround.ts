// The drawn campus behind «לינה»'s map (schema v33): the ground, the paths, the trees, and the buildings nobody of the week
// sleeps in — shapes alone. No building's name is here (the repo is public): the halls' names and the caravans, with where
// each one is, are the edition's own rows (rota_lodgings.map_x / map_y / map_angle). One constant SVG string, drawn once.
export const MAP_W = 1370;
export const MAP_H = 1135;

/** The trees' jitter: a fixed seed, so the drawing is the same on every load. */
let seed = 7;
const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;

const tree = (x: number, y: number, r: number) =>
  `<ellipse cx="${x + r * 0.25}" cy="${y + r * 0.35}" rx="${r}" ry="${r * 0.85}" fill="#6b5a3a" opacity=".22"/>` +
  `<circle cx="${x}" cy="${y}" r="${r}" fill="${["#7d9560", "#8aa06a", "#6f8855"][Math.floor(rnd() * 3)]}"/>` +
  `<circle cx="${x - r * 0.25}" cy="${y - r * 0.28}" r="${r * 0.55}" fill="#a3b783" opacity=".75"/>`;
const clump = ([x, y, n, d]: number[]) => Array.from({ length: n }, () => tree(x + (rnd() - 0.5) * d * 2, y + (rnd() - 0.5) * d, 12 + rnd() * 13)).join("");
const road = (d: string, w: number) =>
  `<g fill="none" stroke-linecap="round" stroke-linejoin="round"><path d="${d}" stroke="#cdbb94" stroke-width="${w + 5}"/><path d="${d}" stroke="#f6eedb" stroke-width="${w}"/></g>`;
const roof = ([x, y, w, h, a]: number[], fill: string, line: string) =>
  `<g transform="translate(${x} ${y}) rotate(${a})"><rect x="${-w / 2 + 5}" y="${-h / 2 + 7}" width="${w}" height="${h}" rx="4" fill="#5b4a2b" opacity=".24"/>` +
  `<rect x="${-w / 2}" y="${-h / 2}" width="${w}" height="${h}" rx="4" fill="${fill}" stroke="${line}" stroke-width="2"/><path d="M${-w / 2} 0H${w / 2}" stroke="${line}" opacity=".45"/></g>`;

const HILLS =
  `<rect x="0" width="${MAP_W}" height="${MAP_H}" fill="#e9dcc0"/>` +
  `<path d="M0 900C200 940 290 1010 510 1060S970 1120 1370 1100V1135H0Z" fill="#dccba6"/><path d="M0 980C200 1010 330 1080 530 1110L570 1135H0Z" fill="#d0bd94"/>` +
  `<path d="M1260 200C1290 420 1310 640 1370 780V160Z" fill="#dfd0ad"/><path d="M0 0H430C270 30 130 70 0 160Z" fill="#dfd0ad"/>` +
  `<path d="M120 300C290 330 570 330 670 350C770 460 750 700 630 830C470 820 290 760 170 700C90 600 70 400 120 300Z" fill="#e3dcb6" opacity=".8"/>`;

const ROADS: [string, number][] = [
  ["M0 215C100 130 200 85 430 50S870 40 990 95S1170 190 1205 290C1210 370 1110 400 945 462", 30],
  ["M0 495H340C430 500 480 520 600 575", 36],
  ["M-10 560C100 690 200 760 340 810S630 905 750 935S880 960 960 955", 32],
  ["M945 462C980 560 1030 640 1085 700S1100 880 1095 1150", 20],
  ["M1210 320C1245 480 1255 640 1370 1000", 24],
  ["M600 575C670 560 720 540 750 510S830 480 945 462", 16],
  ["M1205 290C1260 230 1300 190 1370 150", 20],
];

const YARD =
  `<g transform="translate(212 682) rotate(22)" fill="none" stroke="#fff" stroke-width="3"><rect x="-78" y="-55" width="156" height="110" rx="3" fill="#9fc0cf"/><path d="M0-55V55M-78-20A24 24 0 0 1-78 24M78-20A24 24 0 0 0 78 24"/><circle r="15"/></g>` +
  `<circle cx="588" cy="508" r="40" fill="#d9c49a" stroke="#b9a273" stroke-width="3"/><circle cx="588" cy="508" r="13" fill="#b9a273"/>` +
  `<path d="M605 590C660 590 670 640 630 700C605 740 570 735 576 700C585 660 585 620 605 590Z" fill="#a9bd82"/>` +
  `<g fill="none" stroke="#c4b184" stroke-width="5">${[40, 58, 76, 94].map((r) => `<path d="M${1200 - r} ${745 - r * 0.6}A${r} ${r} 0 0 0 ${1200 - r * 0.2} ${745 + r}"/>`).join("")}</g>` +
  `<rect x="1182" y="728" width="40" height="46" fill="#b98f63" transform="rotate(8 1202 750)"/>` +
  `<g fill="#a9bd82">${[0, 1, 2, 3].map((i) => `<rect x="${660 + (i % 2) * 34}" y="${222 + (i >> 1) * 34}" width="26" height="26" rx="4"/>`).join("")}</g>` +
  `<g fill="#fff" stroke="#9aa2ad" stroke-width="1.5">${[[35, 610], [55, 626], [75, 642], [1145, 285], [1170, 275], [200, 455], [147, 445]]
    .map(([x, y]) => `<rect x="${x}" y="${y}" width="13" height="26" rx="5" transform="rotate(35 ${x} ${y})"/>`).join("")}</g>` +
  `<path d="M1132 44L1170 5L1362 86L1338 180Q1230 160 1110 110Z" fill="#cfd8ae" stroke="#a8b57f" stroke-width="2" stroke-dasharray="8 6"/>`;

const TREES = [
  [470, 130, 6, 42], [510, 190, 4, 25], [340, 140, 4, 40], [570, 85, 4, 40], [700, 95, 3, 22], [405, 480, 4, 26], [140, 575, 6, 60], [270, 585, 5, 40],
  [800, 290, 4, 22], [860, 470, 5, 34], [750, 575, 3, 22], [670, 690, 5, 34], [960, 850, 5, 26], [970, 985, 3, 18], [600, 345, 3, 18], [100, 410, 2, 14],
  [430, 830, 2, 20], [950, 400, 3, 22], [1100, 630, 2, 10], [70, 240, 3, 20], [110, 745, 2, 12], [255, 1010, 2, 30], [430, 1040, 2, 30], [1130, 870, 2, 14],
];

/** The halls: x, y, width, height, angle (the offices' L is drawn by itself). */
const HALLS = [
  [460, 300, 160, 46, -4], [568, 406, 110, 108, -3], [701, 497, 156, 44, 61], [1054, 508, 112, 48, 75], [1132, 505, 160, 60, 83], [467, 655, 176, 130, 25],
  [794, 682, 150, 42, 70], [367, 745, 72, 74, 2], [715, 790, 160, 94, -13], [740, 874, 146, 76, -10],
];
/** The staff's own caravans: x, y, angle. The map writes «צוות» on each, unless the edition names the place itself. */
export const STAFF = [
  [1066, 218, 52], [1017, 272, 52], [935, 300, 52], [873, 357, 55], [810, 398, 55], [747, 433, 52], [983, 535, 72], [911, 582, 75], [841, 599, 75], [908, 698, -8],
  [1025, 697, 82], [1059, 940, 90],
];

export const GROUND =
  HILLS +
  ROADS.map(([d, w]) => road(d, w)).join("") +
  YARD +
  TREES.map(clump).join("") +
  tree(1220, 935, 46) +
  tree(560, 715, 18) +
  Array.from({ length: 46 }, () => `<circle cx="${10 + rnd() * 520}" cy="${985 + rnd() * 140}" r="${3 + rnd() * 5}" fill="#a39a68" opacity=".6"/>`).join("") +
  `<path d="M145 350H373V502H265V435H145Z" fill="#5b4a2b" opacity=".24"/><path d="M140 343H368V495H260V428H140Z" fill="#d3dcb4" stroke="#8f9c66" stroke-width="2"/>` +
  HALLS.map((h) => roof(h, "#d3dcb4", "#8f9c66")).join("") +
  STAFF.map(([x, y, a]) => roof([x, y, 122, 50, a], "#ddd0b4", "#b09d75")).join("");
