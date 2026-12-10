import { prisma } from './prisma.js';

/** Clearly different colors, dark enough for white badge text. Handed out first. */
export const DISTINCT_COLORS = [
  '#2563eb', // blue
  '#16a34a', // green
  '#dc2626', // red
  '#9333ea', // purple
  '#ea580c', // orange
  '#0891b2', // cyan
  '#db2777', // pink
  '#a16207', // mustard
  '#4f46e5', // indigo
  '#0d9488', // teal
  '#65a30d', // lime
  '#7c2d12', // brown
];

function hue(hex: string): number {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
  const max = Math.max(r, g, b), min = Math.min(r, g, b), d = max - min;
  if (d === 0) return 0;
  const h = max === r ? ((g - b) / d) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return (h * 60 + 360) % 360;
}

function hslToHex(h: number, s: number, l: number): string {
  const a = s * Math.min(l, 1 - l);
  const f = (n: number) => {
    const k = (n + h / 30) % 12;
    return Math.round(255 * (l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1)))).toString(16).padStart(2, '0');
  };
  return `#${f(0)}${f(8)}${f(4)}`;
}

/** A color unlike the ones given: an unused palette color, else the hue farthest from all of them. */
export function pickDistinctColor(used: string[]): string {
  const taken = new Set(used.map((c) => c.toLowerCase()));
  const free = DISTINCT_COLORS.find((c) => !taken.has(c));
  if (free) return free;
  const hues = used.map(hue);
  let best = 0, bestGap = -1;
  for (let h = 0; h < 360; h += 5) {
    const gap = Math.min(...hues.map((u) => Math.min(Math.abs(h - u), 360 - Math.abs(h - u))));
    if (gap > bestGap) [best, bestGap] = [h, gap];
  }
  return hslToHex(best, 0.65, 0.4);
}

/** Picks a color not used by any saved project. */
export async function nextProjectColor(): Promise<string> {
  const projects = await prisma.project.findMany({ select: { color: true } });
  return pickDistinctColor(projects.map((p) => p.color));
}
