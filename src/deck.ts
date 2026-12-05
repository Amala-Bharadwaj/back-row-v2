import type { PDFDocumentProxy, PDFPageProxy } from "pdfjs-dist";
import type { TextItem } from "pdfjs-dist/types/src/display/api";
import { contrastRatio, luminance } from "./contrast";

export interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface TextRun {
  text: string;
  fontSize: number;
  chars: number;
  box: Box;
  origin: { x: number; y: number };
  angle: number;
  textLuminance: number;
  backgroundLuminance: number;
}

export interface Slide {
  number: number;
  width: number;
  height: number;
  runs: TextRun[];
}

interface CanvasFactory {
  create(width: number, height: number): { canvas: HTMLCanvasElement; context: CanvasRenderingContext2D };
}

const SAMPLE_WIDTH = 1600;

export async function readDeck(doc: PDFDocumentProxy): Promise<Slide[]> {
  const slides: Slide[] = [];
  for (let n = 1; n <= doc.numPages; n++) {
    slides.push(await readSlide(doc, await doc.getPage(n)));
  }
  return slides;
}

async function readSlide(doc: PDFDocumentProxy, page: PDFPageProxy): Promise<Slide> {
  const base = page.getViewport({ scale: 1 });
  const viewport = page.getViewport({ scale: SAMPLE_WIDTH / base.width });
  const width = Math.ceil(viewport.width);
  const height = Math.ceil(viewport.height);
  const { canvas, context } = (doc.canvasFactory as CanvasFactory).create(width, height);
  await page.render({ canvas, canvasContext: context, viewport }).promise;
  const pixels = context.getImageData(0, 0, width, height).data;
  const lum = new Float32Array(width * height);
  for (let i = 0; i < lum.length; i++) lum[i] = luminance(pixels[i * 4], pixels[i * 4 + 1], pixels[i * 4 + 2]);

  const content = await page.getTextContent();
  const runs: TextRun[] = [];
  for (const item of content.items) {
    if (!("str" in item) || !item.str.trim()) continue;
    const fontSize = Math.hypot(item.transform[2], item.transform[3]);
    if (fontSize <= 0) continue;
    const [x0, y0, x1, y1] = pixelBox(item, viewport.convertToViewportPoint.bind(viewport), width, height);
    if (x1 <= x0 || y1 <= y0) continue;
    const { text: textLuminance, background: backgroundLuminance } = sampleColours(lum, width, x0, y0, x1, y1);
    const [ox, oy] = viewport.convertToViewportPoint(item.transform[4], item.transform[5]);
    runs.push({
      text: item.str.trim(),
      fontSize,
      chars: item.str.replace(/\s/g, "").length,
      box: { x: x0 / width, y: y0 / height, w: (x1 - x0) / width, h: (y1 - y0) / height },
      origin: { x: ox / width, y: oy / height },
      angle: Math.atan2(item.transform[1], item.transform[0]),
      textLuminance,
      backgroundLuminance,
    });
  }
  page.cleanup();
  return { number: page.pageNumber, width: base.width, height: base.height, runs };
}

function pixelBox(
  item: TextItem,
  toPixels: (x: number, y: number) => number[],
  width: number,
  height: number,
): [number, number, number, number] {
  const [a, b, c, d, e, f] = item.transform;
  const along = Math.hypot(a, b) || 1;
  const corners = [0, item.width].flatMap((s) =>
    [-0.25, 0.9].map((k) =>
      toPixels(e + (a / along) * s + c * k, f + (b / along) * s + d * k),
    ),
  );
  const xs = corners.map((p) => p[0]);
  const ys = corners.map((p) => p[1]);
  return [
    Math.max(0, Math.floor(Math.min(...xs))),
    Math.max(0, Math.floor(Math.min(...ys))),
    Math.min(width, Math.ceil(Math.max(...xs))),
    Math.min(height, Math.ceil(Math.max(...ys))),
  ];
}

function sampleColours(lum: Float32Array, width: number, x0: number, y0: number, x1: number, y1: number) {
  const counts = new Map<number, { n: number; sum: number }>();
  for (let y = y0; y < y1; y++) {
    for (let x = x0; x < x1; x++) {
      const l = lum[y * width + x];
      const key = Math.round(l * 64);
      const bucket = counts.get(key) ?? { n: 0, sum: 0 };
      bucket.n++;
      bucket.sum += l;
      counts.set(key, bucket);
    }
  }
  let mode = { n: 0, sum: 0 };
  for (const bucket of counts.values()) if (bucket.n > mode.n) mode = bucket;
  const background = mode.sum / mode.n;
  let text = background;
  for (let y = y0; y < y1; y++) {
    for (let x = x0; x < x1; x++) {
      const l = lum[y * width + x];
      if (contrastRatio(l, background) > contrastRatio(text, background)) text = l;
    }
  }
  return { text, background };
}
