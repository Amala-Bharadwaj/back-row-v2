export const READABLE_ARCMIN = 16;
export const MARGINAL_ARCMIN = 10;

const ARCMIN_PER_RADIAN = (180 * 60) / Math.PI;

export type Legibility = "readable" | "marginal" | "unreadable";

export interface Room {
  screenWidth: number;
  firstRow: number;
  rowSpacing: number;
  rows: number;
}

export function visualAngle(height: number, distance: number): number {
  return 2 * Math.atan(height / (2 * distance)) * ARCMIN_PER_RADIAN;
}

export function heightForAngle(arcmin: number, distance: number): number {
  return 2 * distance * Math.tan(arcmin / ARCMIN_PER_RADIAN / 2);
}

export function screenHeight(room: Room, pageWidth: number, pageHeight: number): number {
  return (room.screenWidth * pageHeight) / pageWidth;
}

export function rowDistances(room: Room): number[] {
  return Array.from({ length: room.rows }, (_, i) => room.firstRow + i * room.rowSpacing);
}

export function textAngle(fontSize: number, pageHeight: number, screen: number, distance: number): number {
  return visualAngle((fontSize / pageHeight) * screen, distance);
}

export function requiredFontSize(distance: number, pageHeight: number, screen: number, arcmin = READABLE_ARCMIN): number {
  return (heightForAngle(arcmin, distance) / screen) * pageHeight;
}

export function classify(arcmin: number, mar = 1): Legibility {
  if (arcmin >= READABLE_ARCMIN * mar) return "readable";
  if (arcmin >= MARGINAL_ARCMIN * mar) return "marginal";
  return "unreadable";
}

export function parseAcuity(text: string): number | null {
  const match = /^\s*(\d+(?:\.\d+)?)\s*\/\s*(\d+(?:\.\d+)?)\s*$/.exec(text);
  if (!match) return null;
  const [test, letter] = [Number(match[1]), Number(match[2])];
  return test > 0 && letter > 0 ? letter / test : null;
}
