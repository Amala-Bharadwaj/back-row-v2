import { contrastRatio, luminance } from "./contrast";
import type { Box, Slide, TextRun } from "./deck";
import type { SlideReport } from "./report";

type Rgb = [number, number, number];

const FONT = '"Atkinson Hyperlegible Next Variable", "Segoe UI", sans-serif';

export function fixSize(report: SlideReport): number {
  return Math.ceil(report.requiredSize);
}

export function fixedSlide(slide: Slide, report: SlideReport): Slide {
  const size = fixSize(report);
  const small = new Set(report.tooSmall);
  return { ...slide, runs: slide.runs.map((run) => (small.has(run) ? { ...run, fontSize: size } : run)) };
}

export function lines(slide: Slide): TextRun[][] {
  const flat = (run: TextRun) => Math.abs(run.angle) < 0.01;
  const bands: TextRun[][] = [];
  for (const run of [...slide.runs].sort((a, b) => a.origin.y - b.origin.y)) {
    const band = bands.at(-1);
    const near = band && flat(run) && flat(band[0]) && (run.origin.y - band[0].origin.y) * slide.height < 0.3 * run.fontSize;
    if (near) band.push(run);
    else bands.push([run]);
  }
  const groups: TextRun[][] = [];
  for (const band of bands) {
    band.sort((a, b) => a.origin.x - b.origin.x);
    let group: TextRun[] = [];
    for (const run of band) {
      const last = group.at(-1);
      const gap = last ? (run.box.x - last.box.x - last.box.w) * slide.width : 0;
      if (last && (gap > 1.5 * last.fontSize || !flat(run))) {
        groups.push(group);
        group = [];
      }
      group.push(run);
    }
    groups.push(group);
  }
  return groups;
}

function css([r, g, b]: Rgb): string {
  return `rgb(${r} ${g} ${b})`;
}

function rgbAt(pixels: Uint8ClampedArray, width: number, x: number, y: number): Rgb {
  const i = (y * width + x) * 4;
  return [pixels[i], pixels[i + 1], pixels[i + 2]];
}

function ringColour(pixels: Uint8ClampedArray, width: number, height: number, box: Box): Rgb {
  const x0 = Math.max(0, Math.floor(box.x) - 3);
  const y0 = Math.max(0, Math.floor(box.y) - 3);
  const x1 = Math.min(width - 1, Math.ceil(box.x + box.w) + 3);
  const y1 = Math.min(height - 1, Math.ceil(box.y + box.h) + 3);
  const counts = new Map<string, { n: number; rgb: Rgb }>();
  const add = (x: number, y: number) => {
    const rgb = rgbAt(pixels, width, x, y);
    const key = rgb.map((c) => c >> 3).join();
    const bucket = counts.get(key) ?? { n: 0, rgb };
    bucket.n++;
    counts.set(key, bucket);
  };
  for (let x = x0; x <= x1; x++) {
    add(x, y0);
    add(x, y1);
  }
  for (let y = y0; y <= y1; y++) {
    add(x0, y);
    add(x1, y);
  }
  return [...counts.values()].reduce((a, b) => (b.n > a.n ? b : a)).rgb;
}

function inkColour(pixels: Uint8ClampedArray, width: number, box: Box, background: Rgb): Rgb {
  const base = luminance(...background);
  let ink = background;
  let best = 1;
  for (let y = Math.floor(box.y); y < box.y + box.h; y++) {
    for (let x = Math.floor(box.x); x < box.x + box.w; x++) {
      const rgb = rgbAt(pixels, width, x, y);
      const ratio = contrastRatio(luminance(...rgb), base);
      if (ratio > best) [ink, best] = [rgb, ratio];
    }
  }
  return ink;
}

function passingInk(background: Rgb, ambient: number): Rgb {
  const base = luminance(...background);
  const dark: Rgb = [17, 17, 17];
  const light: Rgb = [255, 255, 255];
  return contrastRatio(luminance(...dark), base, ambient) >= contrastRatio(luminance(...light), base, ambient) ? dark : light;
}

function union(boxes: Box[]): Box {
  const x = Math.min(...boxes.map((b) => b.x));
  const y = Math.min(...boxes.map((b) => b.y));
  const right = Math.max(...boxes.map((b) => b.x + b.w));
  const bottom = Math.max(...boxes.map((b) => b.y + b.h));
  return { x, y, w: right - x, h: bottom - y };
}

function overlaps(a: Box, b: Box): boolean {
  return Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x) > 2 && Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y) > 2;
}

export function drawFix(canvas: HTMLCanvasElement, slide: Slide, report: SlideReport, ambient: number): Box[] {
  const context = canvas.getContext("2d")!;
  const { width, height } = canvas;
  const scale = height / slide.height;
  const size = fixSize(report);
  const small = new Set(report.tooSmall);
  const faint = new Set(report.lowContrast.map(({ run }) => run));
  const pixels = context.getImageData(0, 0, width, height).data;
  const toPixels = (box: Box): Box => ({ x: box.x * width, y: box.y * height, w: box.w * width, h: box.h * height });
  const placed: { box: Box; changed: boolean }[] = [];

  for (const group of lines(slide)) {
    const boxes = group.map((run) => toPixels(run.box));
    if (!group.some((run) => small.has(run) || faint.has(run))) {
      for (const box of boxes) placed.push({ box, changed: false });
      continue;
    }
    const area = union(boxes);
    const background = ringColour(pixels, width, height, area);
    const ink = group.some((run) => faint.has(run)) ? passingInk(background, ambient) : inkColour(pixels, width, area, background);
    context.fillStyle = css(background);
    for (const box of boxes) context.fillRect(box.x - 2, box.y - 2, box.w + 4, box.h + 4);

    context.fillStyle = css(ink);
    context.textBaseline = "alphabetic";
    let cursor = 0;
    let previousEnd = 0;
    const drawn: Box[] = [];
    group.forEach((run, i) => {
      const fontPx = (small.has(run) ? size : run.fontSize) * scale;
      context.font = `${fontPx}px ${FONT}`;
      const length = context.measureText(run.text).width;
      const originX = run.origin.x * width;
      const originY = run.origin.y * height;
      const x = i === 0 ? originX : cursor + Math.max(0, originX - previousEnd);
      context.save();
      context.translate(x, originY);
      context.rotate(-run.angle);
      context.fillText(run.text, 0, 0);
      context.restore();
      cursor = x + length;
      previousEnd = (run.box.x + run.box.w) * width;
      const cos = Math.cos(-run.angle);
      const sin = Math.sin(-run.angle);
      const corners = [0, length].flatMap((u) => [-0.9 * fontPx, 0.25 * fontPx].map((v) => [x + u * cos - v * sin, originY + u * sin + v * cos]));
      const xs = corners.map(([cx]) => cx);
      const ys = corners.map(([, cy]) => cy);
      drawn.push({ x: Math.min(...xs), y: Math.min(...ys), w: Math.max(...xs) - Math.min(...xs), h: Math.max(...ys) - Math.min(...ys) });
    });
    placed.push({ box: union(drawn), changed: true });
  }

  return placed
    .filter(({ box, changed }, i) => {
      if (!changed) return false;
      const outside = box.x < 0 || box.y < 0 || box.x + box.w > width || box.y + box.h > height;
      return outside || placed.some((other, j) => j !== i && overlaps(box, other.box));
    })
    .map(({ box }) => ({ x: box.x / width, y: box.y / height, w: box.w / width, h: box.h / height }));
}
