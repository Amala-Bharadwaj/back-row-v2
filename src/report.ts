import { MIN_CONTRAST, contrastRatio } from "./contrast";
import type { Slide, TextRun } from "./deck";
import {
  type Legibility,
  READABLE_ARCMIN,
  type Room,
  classify,
  heightForAngle,
  requiredFontSize,
  rowDistances,
  screenHeight,
  textAngle,
} from "./geometry";

export type Shares = Record<Legibility, number>;

export interface Row {
  number: number;
  distance: number;
  shares: Shares | null;
}

export interface SlideReport {
  smallest: TextRun | null;
  requiredSize: number;
  tooSmall: TextRun[];
  lowContrast: { run: TextRun; ratio: number }[];
}

export interface SlideReach {
  slide: Slide;
  lastRow: number;
}

export interface SeatFit {
  row: number;
  reach: SlideReach[];
}

export function rowShares(slide: Slide, room: Room, distance: number, mar = 1): Shares | null {
  const screen = screenHeight(room, slide.width, slide.height);
  const shares: Shares = { readable: 0, marginal: 0, unreadable: 0 };
  let total = 0;
  for (const run of slide.runs) {
    shares[classify(textAngle(run.fontSize, slide.height, screen, distance), mar)] += run.chars;
    total += run.chars;
  }
  if (total === 0) return null;
  for (const key of Object.keys(shares) as Legibility[]) shares[key] /= total;
  return shares;
}

export function rows(slide: Slide, room: Room, mar = 1): Row[] {
  return rowDistances(room).map((distance, i) => ({ number: i + 1, distance, shares: rowShares(slide, room, distance, mar) }));
}

export function worstRows(slides: Slide[], room: Room, mar = 1): Row[] {
  return rowDistances(room).map((distance, i) => {
    let worst: Shares | null = null;
    for (const slide of slides) {
      const shares = rowShares(slide, room, distance, mar);
      if (shares && (!worst || shares.readable < worst.readable)) worst = shares;
    }
    return { number: i + 1, distance, shares: worst };
  });
}

export function slideReport(slide: Slide, room: Room, ambient: number): SlideReport {
  const back = rowDistances(room).at(-1) ?? room.firstRow;
  const requiredSize = requiredFontSize(back, slide.height, screenHeight(room, slide.width, slide.height));
  const smallest = slide.runs.reduce<TextRun | null>((min, run) => (!min || run.fontSize < min.fontSize ? run : min), null);
  return {
    smallest,
    requiredSize,
    tooSmall: slide.runs.filter((run) => run.fontSize < requiredSize),
    lowContrast: slide.runs
      .map((run) => ({ run, ratio: contrastRatio(run.textLuminance, run.backgroundLuminance, ambient) }))
      .filter(({ ratio }) => ratio < MIN_CONTRAST),
  };
}

export function seatFit(slides: Slide[], room: Room, mar: number): SeatFit {
  const reach = slides
    .filter((slide) => slide.runs.length)
    .map((slide) => ({ slide, lastRow: rows(slide, room, mar).filter((row) => row.shares?.readable === 1).length }));
  return { row: Math.min(room.rows, ...reach.map(({ lastRow }) => lastRow)), reach };
}

export function sizeFor(slide: Slide, room: Room, distance: number, mar: number): number {
  return requiredFontSize(distance, slide.height, screenHeight(room, slide.width, slide.height), READABLE_ARCMIN * mar);
}

const READING_DISTANCE = 0.4;
const LARGE_PRINT_MIN = 18;
const METRES_PER_POINT = 0.0254 / 72;

export function handoutSize(mar: number): number {
  return Math.max(LARGE_PRINT_MIN, Math.ceil(heightForAngle(READABLE_ARCMIN * mar, READING_DISTANCE) / METRES_PER_POINT));
}
