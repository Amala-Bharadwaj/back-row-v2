import { readFileSync } from "node:fs";
import { beforeAll, describe, expect, it } from "vitest";
import { getDocument } from "pdfjs-dist/legacy/build/pdf.mjs";
import { DEFAULT_AMBIENT } from "../src/contrast";
import { type Slide, readDeck } from "../src/deck";
import { fixSize, fixedSlide, lines } from "../src/fix";
import { handoutSize, rows, slideReport } from "../src/report";
import { PRESETS, type Settings, fromQuery, toQuery } from "../src/rooms";

const hall = PRESETS.find((p) => p.id === "hall")!;

describe("fix preview", () => {
  let slides: Slide[];
  beforeAll(async () => {
    const data = new Uint8Array(readFileSync(new URL("../public/samples/lecture.pdf", import.meta.url)));
    const task = getDocument({ data, verbosity: 0 });
    slides = await readDeck(await task.promise);
    await task.destroy();
  });

  it("enlarges exactly the runs the fix list names to the size it prints", () => {
    for (const slide of slides) {
      const report = slideReport(slide, hall, DEFAULT_AMBIENT);
      const fixed = fixedSlide(slide, report);
      const required = Math.ceil(report.requiredSize);
      expect(fixSize(report)).toBe(required);
      slide.runs.forEach((run, i) => {
        expect(fixed.runs[i].fontSize).toBe(report.tooSmall.includes(run) ? required : run.fontSize);
      });
    }
  });

  it("makes every row read all of the text on every slide", () => {
    for (const slide of slides) {
      const fixed = fixedSlide(slide, slideReport(slide, hall, DEFAULT_AMBIENT));
      for (const row of rows(fixed, hall)) expect(row.shares!.readable).toBe(1);
    }
  });

  it("groups runs into lines in reading order without losing any", () => {
    for (const slide of slides) expect(lines(slide).flat()).toHaveLength(slide.runs.length);
    expect(lines(slides[0])[0].map((run) => run.text).join(" ")).toBe("Sorting Algorithms");
  });
});

describe("large-print size", () => {
  it("never goes below the 18 pt large-print floor and grows with acuity", () => {
    expect(handoutSize(1)).toBe(18);
    expect(handoutSize(3.5)).toBe(19);
    expect(handoutSize(10)).toBe(53);
  });
});

describe("room link", () => {
  const fallback: Settings = { preset: "hall", room: { ...hall }, ambient: 0.15, acuity: "20/20" };

  it("round-trips a preset room with light and eyesight", () => {
    const settings: Settings = { preset: "classroom", room: { ...PRESETS[0] }, ambient: 0.23, acuity: "20/70" };
    const query = toQuery(settings);
    expect(query).toBe("room=classroom&light=23&eyes=20/70");
    expect(fromQuery(query, fallback)).toEqual(settings);
  });

  it("round-trips a custom room", () => {
    const settings: Settings = {
      preset: "custom",
      room: { screenWidth: 4.2, firstRow: 2.5, rowSpacing: 0.95, rows: 22 },
      ambient: 0,
      acuity: "6/18",
    };
    expect(fromQuery(toQuery(settings), fallback)).toEqual(settings);
  });

  it("ignores values it cannot use", () => {
    expect(fromQuery("room=stadium&light=90&eyes=bad", fallback)).toEqual(fallback);
    expect(fromQuery("room=custom&screen=-1&first=2&spacing=1&rows=5", fallback)).toEqual(fallback);
  });
});
