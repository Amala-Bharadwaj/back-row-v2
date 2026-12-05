import { GlobalWorkerOptions, getDocument, type PDFDocumentLoadingTask, type PDFDocumentProxy } from "pdfjs-dist";
import workerUrl from "pdfjs-dist/build/pdf.worker.min.mjs?url";
import { type Slide, readDeck } from "./deck";

GlobalWorkerOptions.workerSrc = workerUrl;

export interface Deck {
  task: PDFDocumentLoadingTask;
  doc: PDFDocumentProxy;
  name: string;
  slides: Slide[];
}

export async function openDeck(data: ArrayBuffer, name: string): Promise<Deck> {
  const task = getDocument({ data: new Uint8Array(data) });
  const doc = await task.promise;
  return { task, doc, name, slides: await readDeck(doc) };
}

export async function fetchSample(file: string): Promise<ArrayBuffer> {
  const response = await fetch(`${import.meta.env.BASE_URL}samples/${file}`);
  return response.arrayBuffer();
}

export async function renderPage(doc: PDFDocumentProxy, number: number, cssWidth: number): Promise<HTMLCanvasElement> {
  const page = await doc.getPage(number);
  const base = page.getViewport({ scale: 1 });
  const viewport = page.getViewport({ scale: (cssWidth / base.width) * window.devicePixelRatio });
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(viewport.width);
  canvas.height = Math.round(viewport.height);
  await page.render({ canvas, viewport }).promise;
  return canvas;
}
