import type { Slide, TextRun } from "../deck";
import { READABLE_ARCMIN, type Room, heightForAngle, rowDistances, screenHeight } from "../geometry";
import type { SlideReport } from "../report";

const BLUR_PER_CHARACTER = 0.15;

export const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");

export function pt(size: number): string {
  return `${Number(size.toFixed(1))} pt`;
}

export function percent(share: number): string {
  return `${Math.round(share * 100)}%`;
}

export function metres(distance: number): string {
  return `${Number(distance.toFixed(1))} m`;
}

export function plural(count: number, one: string, many: string): string {
  return count === 1 ? one : many;
}

export function slideTitle(slide: Slide): string {
  const largest = slide.runs.reduce<TextRun | null>((max, run) => (!max || run.fontSize > max.fontSize ? run : max), null);
  return largest ? largest.text : "No text";
}

export function examples(runs: TextRun[]): string {
  const texts = [...new Set(runs.map((run) => run.text).filter((text) => /[\p{L}\p{N}]/u.test(text)))];
  texts.sort((a, b) => b.length - a.length);
  return texts
    .slice(0, 3)
    .map((text) => `"${text.length > 40 ? `${text.slice(0, 39)}...` : text}"`)
    .join(", ");
}

export function problemRuns(report: SlideReport): Set<TextRun> {
  return new Set([...report.tooSmall, ...report.lowContrast.map(({ run }) => run)]);
}

export function backDistance(room: Room): number {
  return rowDistances(room).at(-1) ?? room.firstRow;
}

export function blurAt(slide: Slide, room: Room, mar: number, cssWidth: number, position: number): number {
  if (position <= 0) return 0;
  const distance = room.firstRow + Math.max(0, position - 1) * room.rowSpacing;
  const screen = screenHeight(room, slide.width, slide.height);
  const cssHeight = (cssWidth * slide.height) / slide.width;
  const sigma = (BLUR_PER_CHARACTER * heightForAngle(READABLE_ARCMIN * mar, distance) * cssHeight) / screen;
  return position < 1 ? position * sigma : sigma;
}
