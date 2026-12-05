import { readFileSync } from "node:fs";
import { beforeAll, describe, expect, it } from "vitest";
import { getDocument } from "pdfjs-dist/legacy/build/pdf.mjs";
import { type Slide, readDeck } from "../src/deck";
import { classify, parseAcuity, rowDistances, screenHeight, textAngle } from "../src/geometry";
import { rows, seatFit, sizeFor, worstRows } from "../src/report";
import { PRESETS } from "../src/rooms";

const hall = PRESETS.find((p) => p.id === "hall")!;

async function load(name: string): Promise<Slide[]> {
  const data = new Uint8Array(readFileSync(new URL(`../public/samples/${name}`, import.meta.url)));
  const task = getDocument({ data, verbosity: 0 });
  const slides = await readDeck(await task.promise);
  await task.destroy();
  return slides;
}

function originalShares(slide: Slide, distance: number) {
  const screen = screenHeight(hall, slide.width, slide.height);
  const shares = { readable: 0, marginal: 0, unreadable: 0 };
  let total = 0;
  for (const run of slide.runs) {
    const angle = textAngle(run.fontSize, slide.height, screen, distance);
    shares[angle >= 16 ? "readable" : angle >= 10 ? "marginal" : "unreadable"] += run.chars;
    total += run.chars;
  }
  if (total === 0) return null;
  return { readable: shares.readable / total, marginal: shares.marginal / total, unreadable: shares.unreadable / total };
}

describe("parseAcuity", () => {
  it("turns a Snellen fraction into the minimum angle of resolution", () => {
    expect(parseAcuity("20/20")).toBe(1);
    expect(parseAcuity("20/70")).toBe(3.5);
    expect(parseAcuity(" 6 / 18 ")).toBe(3);
    expect(parseAcuity("20/15")).toBe(0.75);
  });

  it("rejects anything that is not a fraction of positive numbers", () => {
    for (const text of ["", "20", "20/0", "0/20", "twenty/seventy", "20/70/1"]) expect(parseAcuity(text)).toBeNull();
  });
});

describe("classify with acuity", () => {
  it("scales both thresholds by the minimum angle of resolution", () => {
    expect(classify(56, 3.5)).toBe("readable");
    expect(classify(55.99, 3.5)).toBe("marginal");
    expect(classify(35, 3.5)).toBe("marginal");
    expect(classify(34.99, 3.5)).toBe("unreadable");
  });
});

describe("acuity on the sample deck", () => {
  let slides: Slide[];
  beforeAll(async () => {
    slides = await load("lecture.pdf");
  });

  it("reproduces the original results exactly at 20/20", () => {
    for (const slide of slides) {
      const chart = rows(slide, hall, parseAcuity("20/20")!);
      expect(chart).toEqual(rows(slide, hall));
      for (const row of chart) expect(row.shares).toEqual(originalShares(slide, row.distance));
    }
    expect(worstRows(slides, hall, 1)).toEqual(worstRows(slides, hall));
  });

  it("finds the furthest row where every slide is fully readable", () => {
    const fit = seatFit(slides, hall, 1);
    const distances = rowDistances(hall);
    for (const { slide, lastRow } of fit.reach) {
      const chart = rows(slide, hall);
      if (lastRow > 0) expect(chart[lastRow - 1].shares!.readable).toBe(1);
      if (lastRow < distances.length) expect(chart[lastRow].shares!.readable).toBeLessThan(1);
    }
    expect(fit.row).toBe(Math.min(...fit.reach.map(({ lastRow }) => lastRow)));
    expect(fit.row).toBe(2);
  });

  it("finds no seat at 20/70 for the original deck and row 3 for the fixed deck", async () => {
    expect(seatFit(slides, hall, 3.5).row).toBe(0);
    expect(seatFit(await load("lecture-fixed.pdf"), hall, 3.5).row).toBe(3);
  });

  it("moves the recommended seat forward as acuity gets worse", () => {
    const seats = ["20/20", "20/40", "20/70", "20/100"].map((text) => seatFit(slides, hall, parseAcuity(text)!).row);
    for (let i = 1; i < seats.length; i++) expect(seats[i]).toBeLessThanOrEqual(seats[i - 1]);
    expect(seats[2]).toBeLessThan(seats[0]);
  });

  it("asks for text MAR times larger than a typical viewer needs", () => {
    const slide = slides[0];
    expect(sizeFor(slide, hall, 6.5, 3.5)).toBeCloseTo(3.5 * sizeFor(slide, hall, 6.5, 1), 1);
  });
});
