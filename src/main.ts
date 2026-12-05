import "@fontsource-variable/atkinson-hyperlegible-next";
import "./style.css";
import { gsap } from "gsap";
import { GlobalWorkerOptions, getDocument, type PDFDocumentLoadingTask, type PDFDocumentProxy } from "pdfjs-dist";
import workerUrl from "pdfjs-dist/build/pdf.worker.min.mjs?url";
import { DEFAULT_AMBIENT, MIN_CONTRAST, washOut } from "./contrast";
import { type Slide, type TextRun, readDeck } from "./deck";
import { READABLE_ARCMIN, type Room, heightForAngle, parseAcuity, rowDistances, screenHeight } from "./geometry";
import { type Row, type SlideReport, rows, seatFit, sizeFor, slideReport, worstRows } from "./report";
import { PRESETS } from "./rooms";

GlobalWorkerOptions.workerSrc = workerUrl;

const BLUR_PER_CHARACTER = 0.15;

const ICONS = {
  ok: "M3.5 8.5l3 3 6-7",
  warn: "M8 3.5v5.5M8 12.5v.01",
  bad: "M4.5 4.5l7 7M11.5 4.5l-7 7",
};

const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;

const state = {
  task: null as PDFDocumentLoadingTask | null,
  doc: null as PDFDocumentProxy | null,
  name: "",
  slides: [] as Slide[],
  current: 0,
  room: { ...PRESETS[1] } as Room,
  ambient: DEFAULT_AMBIENT,
  worst: false,
  seat: null as number | null,
  acuity: "20/20",
  mar: 1,
};

const roomSelect = $<HTMLSelectElement>("room");
const customInputs: [keyof Room, HTMLInputElement][] = [
  ["screenWidth", $<HTMLInputElement>("screen-width")],
  ["firstRow", $<HTMLInputElement>("first-row")],
  ["rowSpacing", $<HTMLInputElement>("row-spacing")],
  ["rows", $<HTMLInputElement>("row-count")],
];

function pt(size: number): string {
  return `${Number(size.toFixed(1))} pt`;
}

function percent(share: number): string {
  return `${Math.round(share * 100)}%`;
}

function metres(distance: number): string {
  return `${Number(distance.toFixed(1))} m`;
}

function el<K extends keyof HTMLElementTagNameMap>(tag: K, className = "", text = ""): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text) node.textContent = text;
  return node;
}

function icon(kind: keyof typeof ICONS): SVGSVGElement {
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  svg.setAttribute("viewBox", "0 0 16 16");
  svg.setAttribute("class", "icon");
  svg.setAttribute("aria-hidden", "true");
  const path = document.createElementNS("http://www.w3.org/2000/svg", "path");
  path.setAttribute("d", ICONS[kind]);
  svg.append(path);
  return svg;
}

function announce(message: string): void {
  $("announce").textContent = message;
}

function slideTitle(slide: Slide): string {
  const largest = slide.runs.reduce<TextRun | null>((max, run) => (!max || run.fontSize > max.fontSize ? run : max), null);
  return largest ? largest.text : "No text";
}

function examples(runs: TextRun[]): string {
  const texts = [...new Set(runs.map((run) => run.text).filter((text) => /[\p{L}\p{N}]/u.test(text)))];
  texts.sort((a, b) => b.length - a.length);
  return texts
    .slice(0, 3)
    .map((text) => `"${text.length > 40 ? `${text.slice(0, 39)}...` : text}"`)
    .join(", ");
}

function problemRuns(report: SlideReport): Set<TextRun> {
  return new Set([...report.tooSmall, ...report.lowContrast.map(({ run }) => run)]);
}

function backDistance(): number {
  return rowDistances(state.room).at(-1) ?? state.room.firstRow;
}

async function loadDeck(data: ArrayBuffer, name: string): Promise<void> {
  const status = $("deck-name");
  status.textContent = `Reading ${name}...`;
  $("main").setAttribute("aria-busy", "true");
  try {
    const task = getDocument({ data: new Uint8Array(data) });
    const doc = await task.promise;
    const slides = await readDeck(doc);
    await state.task?.destroy();
    walkTween?.kill();
    walker.position = 0;
    shownKey = "";
    Object.assign(state, { task, doc, name, slides, current: 0, seat: null });
    status.textContent = `${name} has ${slides.length} slide${slides.length === 1 ? "" : "s"}.`;
    await renderThumbs();
    render(true);
  } catch {
    status.textContent = `Could not read ${name}. Check that it is a PDF and try again.`;
  } finally {
    $("main").removeAttribute("aria-busy");
  }
}

async function loadSample(file: string): Promise<void> {
  const response = await fetch(`${import.meta.env.BASE_URL}samples/${file}`);
  await loadDeck(await response.arrayBuffer(), file);
}

async function renderPage(number: number, cssWidth: number): Promise<HTMLCanvasElement> {
  const page = await state.doc!.getPage(number);
  const base = page.getViewport({ scale: 1 });
  const viewport = page.getViewport({ scale: (cssWidth / base.width) * window.devicePixelRatio });
  const canvas = el("canvas");
  canvas.width = Math.round(viewport.width);
  canvas.height = Math.round(viewport.height);
  await page.render({ canvas, viewport }).promise;
  return canvas;
}

async function renderThumbs(): Promise<void> {
  const list = $("thumbs");
  list.replaceChildren();
  for (const slide of state.slides) {
    const canvas = await renderPage(slide.number, 160);
    const image = el("img");
    image.src = canvas.toDataURL();
    image.alt = "";
    const button = el("button", "thumb");
    button.type = "button";
    button.dataset.index = String(slide.number - 1);
    button.append(image, el("span", "thumb-label", `Slide ${slide.number}`), el("span", "badge"));
    button.addEventListener("click", () => selectSlide(slide.number - 1));
    const item = el("li");
    item.append(button);
    list.append(item);
  }
}

function updateThumbs(): void {
  for (const button of document.querySelectorAll<HTMLButtonElement>(".thumb")) {
    const index = Number(button.dataset.index);
    const issues = problemRuns(slideReport(state.slides[index], state.room, state.ambient)).size;
    const badge = button.querySelector(".badge")!;
    badge.className = `badge ${issues ? "badge-issue" : "badge-ok"}`;
    badge.replaceChildren(icon(issues ? "bad" : "ok"), issues ? `${issues} to fix` : "OK");
    const summary = issues ? `${issues} text run${issues === 1 ? "" : "s"} to fix` : "no problems";
    button.setAttribute("aria-label", `Slide ${index + 1}, ${summary}`);
    if (index === state.current) button.setAttribute("aria-current", "true");
    else button.removeAttribute("aria-current");
  }
}

let renderToken = 0;
let shownKey = "";
let walkId = 0;
let walkTween: gsap.core.Tween | null = null;
const walker = { position: 0 };
const seatInput = $<HTMLInputElement>("seat");

function blurAt(position: number): number {
  const slide = state.slides[state.current];
  if (!slide || position <= 0) return 0;
  const { firstRow, rowSpacing } = state.room;
  const distance = firstRow + Math.max(0, position - 1) * rowSpacing;
  const screen = screenHeight(state.room, slide.width, slide.height);
  const cssHeight = ($("stage").clientWidth * slide.height) / slide.width;
  const sigma = (BLUR_PER_CHARACTER * heightForAngle(READABLE_ARCMIN * state.mar, distance) * cssHeight) / screen;
  return position < 1 ? position * sigma : sigma;
}

function showBlur(): void {
  const sigma = state.seat === null ? 0 : blurAt(walker.position);
  $("slide").style.filter = sigma > 0 ? `blur(${sigma.toFixed(2)}px)` : "";
}

function syncSeat(position: number): void {
  const slide = state.slides[state.current];
  if (!slide) return;
  const seat = position > 0 ? position - 1 : null;
  const title = $("view-title");
  const caption = $("caption");
  const canvas = $("slide");
  for (const [index, button] of document.querySelectorAll<HTMLButtonElement>(".row").entries()) {
    button.setAttribute("aria-pressed", String(index === seat));
  }
  seatInput.value = String(position);
  $("exit-seat").hidden = state.seat === null;
  $("mark-key").hidden = state.seat !== null;
  $("stage").classList.toggle("seat", state.seat !== null);

  if (seat === null) {
    seatInput.setAttribute("aria-valuetext", "At your laptop, full view");
    title.textContent = `Slide ${slide.number} of ${state.slides.length}`;
    const report = slideReport(slide, state.room, state.ambient);
    canvas.setAttribute("aria-label", `Slide ${slide.number}: ${slideTitle(slide)}`);
    caption.textContent = report.tooSmall.length || report.lowContrast.length
      ? `Outlined text needs attention for the back row of this room. Move your seat back to see it from there.`
      : `Everything on this slide is readable from the back row. Move your seat back to see it from there.`;
    return;
  }
  const distance = rowDistances(state.room)[seat];
  const shares = rows(slide, state.room, state.mar)[seat].shares;
  const needed = Math.ceil(sizeFor(slide, state.room, distance, state.mar));
  seatInput.setAttribute("aria-valuetext", `Row ${seat + 1}, ${metres(distance)} from the screen`);
  title.textContent = `Slide ${slide.number} from row ${seat + 1}, ${metres(distance)} away`;
  canvas.setAttribute("aria-label", `Slide ${slide.number} blurred and washed out as seen from row ${seat + 1}`);
  caption.textContent = shares
    ? `${percent(shares.readable)} of this slide's text is readable from here. Text needs about ${needed} pt to be read from this row.`
    : "This slide has no text to check.";
}

async function renderViewer(): Promise<void> {
  const slide = state.slides[state.current];
  if (!slide) return;
  const token = ++renderToken;
  const stage = $("stage");
  const cssWidth = stage.clientWidth;
  const key = `${slide.number} ${cssWidth} ${window.devicePixelRatio} ${state.seat === null ? "full" : state.ambient}`;
  if (key !== shownKey) {
    const canvas = await renderPage(slide.number, cssWidth);
    if (token !== renderToken) return;
    if (state.seat !== null) {
      const context = canvas.getContext("2d")!;
      const image = context.getImageData(0, 0, canvas.width, canvas.height);
      washOut(image.data, state.ambient);
      context.putImageData(image, 0, 0);
    }
    canvas.id = "slide";
    canvas.setAttribute("role", "img");
    $("slide").replaceWith(canvas);
    shownKey = key;
  }

  const marks = $("marks");
  marks.replaceChildren();
  if (state.seat === null) {
    const report = slideReport(slide, state.room, state.ambient);
    const lowContrast = new Set(report.lowContrast.map(({ run }) => run));
    for (const run of problemRuns(report)) {
      const kinds = [report.tooSmall.includes(run) && "mark-small", lowContrast.has(run) && "mark-contrast"].filter(Boolean);
      const mark = el("div", `mark ${kinds.join(" ")}`);
      Object.assign(mark.style, {
        left: `${run.box.x * 100}%`,
        top: `${run.box.y * 100}%`,
        width: `${run.box.w * 100}%`,
        height: `${run.box.h * 100}%`,
      });
      marks.append(mark);
    }
  }
  showBlur();
  syncSeat(Math.round(walker.position));
}

async function walkTo(seat: number | null, duration = 0.6): Promise<void> {
  const id = ++walkId;
  walkTween?.kill();
  const target = seat === null ? 0 : seat + 1;
  if (seat !== null) {
    state.seat = seat;
    await renderViewer();
    if (id !== walkId) return;
  }
  const arrive = () => {
    walker.position = target;
    if (seat === null) state.seat = null;
    void renderViewer();
    announce(seat === null ? "Full slide view" : `Showing the slide from row ${seat + 1}`);
  };
  if (reducedMotion.matches || state.seat === null) {
    arrive();
    return;
  }
  walkTween = gsap.to(walker, {
    position: target,
    duration,
    ease: "power2.inOut",
    onUpdate: () => {
      showBlur();
      syncSeat(Math.round(walker.position));
    },
    onComplete: arrive,
  });
}

function renderRows(reveal = false): void {
  const slide = state.slides[state.current];
  const list = $("rows");
  list.replaceChildren();
  if (!slide) return;
  const data: Row[] = state.worst ? worstRows(state.slides, state.room, state.mar) : rows(slide, state.room, state.mar);
  const fit = seatFit(state.slides, state.room, state.mar).row;
  const scope = state.worst ? "the worst slide" : "this slide";
  for (const row of data) {
    const button = el("button", "row");
    button.type = "button";
    button.setAttribute("aria-pressed", String(Math.round(walker.position) === row.number));
    const bar = el("span", "bar");
    bar.style.width = `${55 + (45 * (row.number - 1)) / Math.max(1, data.length - 1)}%`;
    let summary: string;
    if (row.shares) {
      for (const kind of ["readable", "marginal", "unreadable"] as const) {
        const share = row.shares[kind];
        if (share <= 0) continue;
        const segment = el("span", `segment ${kind}`);
        segment.style.flexGrow = String(share);
        bar.append(segment);
      }
      summary = percent(row.shares.readable);
      button.setAttribute(
        "aria-label",
        `Row ${row.number}, ${metres(row.distance)}: on ${scope}, ${percent(row.shares.readable)} of text readable, ${percent(row.shares.marginal)} borderline, ${percent(row.shares.unreadable)} unreadable. Show the slide from this row.`,
      );
    } else {
      bar.append(el("span", "segment empty"));
      summary = "None";
      button.setAttribute("aria-label", `Row ${row.number}, ${metres(row.distance)}: no text to check.`);
    }
    const kind = !row.shares || row.shares.readable === 1 ? "ok" : row.shares.unreadable > 0 ? "bad" : "warn";
    const value = el("span", `row-value ${kind}`);
    value.append(icon(kind), summary);
    button.append(el("span", "row-label", `Row ${row.number}`), el("span", "row-distance", metres(row.distance)), bar, value);
    button.addEventListener("click", () => void walkTo(state.seat === row.number - 1 ? null : row.number - 1));
    const item = el("li");
    item.append(button);
    if (row.number === Math.max(1, fit) && fit < data.length) {
      const cutoff = el("span", "cutoff", fit ? `Every slide readable at ${state.acuity} up to here` : `No row reads every slide at ${state.acuity}`);
      cutoff.setAttribute("aria-hidden", "true");
      if (fit) item.append(cutoff);
      else item.prepend(cutoff);
    }
    list.append(item);
  }
  if (reveal && !reducedMotion.matches) {
    gsap.fromTo(
      list.querySelectorAll(".bar"),
      { clipPath: "inset(0 100% 0 0)" },
      { clipPath: "inset(0 0% 0 0)", duration: 0.65, stagger: 0.028, ease: "expo.out" },
    );
  }
}

function renderFixes(): void {
  const list = $("fix-list");
  list.replaceChildren();
  const back = backDistance();
  let failing = 0;
  for (const slide of state.slides) {
    const report = slideReport(slide, state.room, state.ambient);
    const card = el("li", "fix");
    if (slide.number - 1 === state.current) card.setAttribute("aria-current", "true");
    const heading = el("h3");
    const open = el("button", "link", `Slide ${slide.number}`);
    open.type = "button";
    open.addEventListener("click", () => {
      selectSlide(slide.number - 1);
      $("viewer").focus();
    });
    heading.append(open, el("span", "fix-title", slideTitle(slide)));
    const items = el("ul");
    const required = Math.ceil(report.requiredSize);
    if (report.smallest && report.tooSmall.length) {
      items.append(
        el(
          "li",
          "issue small",
          `Smallest text is "${report.smallest.text}" at ${pt(report.smallest.fontSize)}. The back row needs at least ${required} pt.`,
        ),
        el(
          "li",
          "issue small",
          `${report.tooSmall.length} text run${report.tooSmall.length === 1 ? " is" : "s are"} under ${required} pt, including ${examples(report.tooSmall)}.`,
        ),
      );
    }
    if (report.lowContrast.length) {
      const worst = Math.min(...report.lowContrast.map(({ ratio }) => ratio));
      items.append(
        el(
          "li",
          "issue contrast",
          `${report.lowContrast.length} text run${report.lowContrast.length === 1 ? " drops" : "s drop"} below ${MIN_CONTRAST}:1 contrast with the room light on (lowest ${worst.toFixed(1)}:1), including ${examples(report.lowContrast.map(({ run }) => run))}.`,
        ),
      );
    }
    if (!slide.runs.length) {
      items.append(el("li", "issue none", "No text found. Images of text are not checked."));
    } else if (!items.childElementCount) {
      items.append(el("li", "issue ok", `Readable from every row. Smallest text is ${pt(report.smallest!.fontSize)}.`));
    } else {
      failing++;
    }
    card.append(heading, items);
    list.append(card);
  }
  const slide = state.slides[0];
  const required = slide ? Math.ceil(slideReport(slide, state.room, state.ambient).requiredSize) : 0;
  $("fix-summary").textContent = slide
    ? `The back row sits ${metres(back)} from a ${metres(state.room.screenWidth)} wide screen, so text on these slides needs at least ${required} pt. ${failing ? `${failing} of ${state.slides.length} slides need changes.` : "Every slide passes in this room."}`
    : "";
}

function renderRoomSummary(): void {
  const r = state.room;
  seatInput.max = String(r.rows);
  seatInput.style.setProperty("--rows", String(r.rows + 1));
  $("seat-back").textContent = `Row ${r.rows}, ${metres(backDistance())}`;
  $("room-summary").textContent = `A ${metres(r.screenWidth)} screen, with rows from ${metres(r.firstRow)} to ${metres(backDistance())} away.`;
}

function renderFinder(): void {
  const fit = seatFit(state.slides, state.room, state.mar);
  const result = $("finder-result");
  const sit = $<HTMLButtonElement>("sit");
  sit.hidden = fit.row === 0;
  if (fit.row) {
    const distance = rowDistances(state.room)[fit.row - 1];
    result.textContent = fit.row === state.room.rows
      ? `With ${state.acuity} vision, every slide is readable from every row, including the back row at ${metres(distance)}.`
      : `With ${state.acuity} vision, every slide is readable from row ${fit.row} or closer, ${metres(distance)} from the screen.`;
    sit.textContent = `Sit in row ${fit.row}`;
  } else {
    const failing = fit.reach.filter(({ lastRow }) => lastRow === 0).length;
    result.textContent = `With ${state.acuity} vision, no seat in this room shows every slide clearly. ${failing} of ${state.slides.length} slides have text that is too small even from row 1.`;
  }
}

function renderNote(): void {
  const fit = seatFit(state.slides, state.room, state.mar);
  const room = state.room;
  const preset = PRESETS.find((p) => p.id === roomSelect.value);
  const seatRow = Math.max(1, fit.row);
  const seatDistance = rowDistances(room)[seatRow - 1];
  const note = $("note");
  const table = el("table");
  const head = el("tr");
  for (const label of ["Slide", "Readable up to", "Smallest text", `Needed from row ${seatRow}`]) head.append(el("th", "", label));
  table.append(el("thead"), el("tbody"));
  table.tHead!.append(head);
  for (const { slide, lastRow } of fit.reach) {
    const line = el("tr");
    const smallest = Math.min(...slide.runs.map((run) => run.fontSize));
    const needed = sizeFor(slide, room, seatDistance, state.mar);
    line.append(
      el("td", "", `${slide.number}. ${slideTitle(slide)}`),
      el("td", "", lastRow === room.rows ? "Every row" : lastRow ? `Row ${lastRow}` : "No row"),
      el("td", "", pt(smallest)),
      el("td", "", smallest >= needed ? "Readable" : `${Math.ceil(needed)} pt`),
    );
    table.tBodies[0].append(line);
  }
  note.replaceChildren(
    el("h1", "", "Seating note"),
    el("p", "", `Prepared with Back Row on ${new Date().toLocaleDateString(undefined, { dateStyle: "long" })} for ${state.name}.`),
    el("p", "", `Student's visual acuity: ${state.acuity}.`),
    el(
      "p",
      "",
      `Room: ${preset ? preset.label : "custom room"}. The screen is ${metres(room.screenWidth)} wide and the rows run from ${metres(room.firstRow)} to ${metres(backDistance())} from it.`,
    ),
    el(
      "p",
      "recommendation",
      fit.row
        ? `Recommended seat: row ${fit.row} or closer, ${metres(seatDistance)} from the screen. From there the student can read all of the text on every slide.`
        : "No seat in this room lets the student read every slide. The slides marked below need larger text, or a large-print copy.",
    ),
    table,
    el(
      "p",
      "small",
      `Back Row counts text as readable when it covers at least 16 arcminutes for a viewer with 20/20 vision, and scales that by the student's acuity, so ${Number((16 * state.mar).toFixed(1))} arcminutes at ${state.acuity}. This is a model of the room, not a vision assessment.`,
    ),
  );
}

function render(reveal = false): void {
  renderRoomSummary();
  renderFinder();
  updateThumbs();
  renderRows(reveal);
  renderFixes();
  void renderViewer();
}

function selectSlide(index: number): void {
  if (index < 0 || index >= state.slides.length) return;
  state.current = index;
  render(true);
  document.querySelector<HTMLElement>(`.thumb[data-index="${index}"]`)?.scrollIntoView({ block: "nearest", inline: "nearest" });
  announce(`Slide ${index + 1} of ${state.slides.length}`);
}


function setRoom(room: Room, reveal = false): void {
  state.room = room;
  if (state.seat !== null && state.seat >= room.rows) {
    walkTween?.kill();
    state.seat = null;
    walker.position = 0;
  }
  render(reveal);
}

for (const preset of PRESETS) roomSelect.append(new Option(preset.label, preset.id));
roomSelect.append(new Option("Custom room", "custom"));
roomSelect.value = "hall";

function fillCustom(room: Room): void {
  for (const [key, input] of customInputs) input.value = String(room[key]);
}

roomSelect.addEventListener("change", () => {
  const preset = PRESETS.find((p) => p.id === roomSelect.value);
  $("custom").hidden = Boolean(preset);
  if (preset) setRoom({ ...preset }, true);
  else fillCustom(state.room);
});

for (const [, input] of customInputs) {
  input.addEventListener("input", () => {
    const values = customInputs.map(([key, field]) => [key, field.valueAsNumber] as const);
    if (values.some(([, v]) => !Number.isFinite(v) || v <= 0)) return;
    const room = Object.fromEntries(values) as unknown as Room;
    room.rows = Math.min(60, Math.round(room.rows));
    setRoom(room);
  });
}

const ambientInput = $<HTMLInputElement>("ambient");
ambientInput.value = String(DEFAULT_AMBIENT);
$("ambient-value").textContent = percent(DEFAULT_AMBIENT);
ambientInput.addEventListener("input", () => {
  state.ambient = ambientInput.valueAsNumber;
  $("ambient-value").textContent = percent(state.ambient);
  render();
});

for (const radio of document.querySelectorAll<HTMLInputElement>('input[name="mode"]')) {
  radio.addEventListener("change", () => {
    state.worst = radio.value === "worst";
    renderRows(true);
  });
}

for (const button of document.querySelectorAll<HTMLButtonElement>("[data-sample]")) {
  button.addEventListener("click", () => loadSample(button.dataset.sample!));
}

$<HTMLInputElement>("file").addEventListener("change", async (event) => {
  const file = (event.target as HTMLInputElement).files?.[0];
  if (file) await loadDeck(await file.arrayBuffer(), file.name);
});

$("exit-seat").addEventListener("click", () => void walkTo(null));

const acuitySelect = $<HTMLSelectElement>("acuity");
const acuityCustom = $<HTMLInputElement>("acuity-custom");

function setAcuity(text: string): void {
  const mar = parseAcuity(text);
  acuityCustom.setAttribute("aria-invalid", String(mar === null));
  if (mar === null) {
    $("finder-result").textContent = "Enter the acuity as a fraction, such as 20/60 or 6/18.";
    return;
  }
  Object.assign(state, { acuity: text.replace(/\s/g, ""), mar });
  render(true);
}

acuitySelect.addEventListener("change", () => {
  const custom = acuitySelect.value === "custom";
  acuityCustom.hidden = !custom;
  if (custom) {
    acuityCustom.focus();
    if (acuityCustom.value) setAcuity(acuityCustom.value);
  } else setAcuity(acuitySelect.value);
});

acuityCustom.addEventListener("input", () => setAcuity(acuityCustom.value));

$("sit").addEventListener("click", () => {
  const row = seatFit(state.slides, state.room, state.mar).row;
  if (row) {
    void walkTo(row - 1);
    $("viewer").scrollIntoView({ block: "nearest", behavior: reducedMotion.matches ? "auto" : "smooth" });
  }
});

$("print-note").addEventListener("click", () => {
  renderNote();
  window.print();
});

seatInput.addEventListener("input", () => {
  const position = seatInput.valueAsNumber;
  void walkTo(position === 0 ? null : position - 1, 0.35);
});

window.addEventListener("dragover", (event) => {
  event.preventDefault();
  $("drop").classList.add("dragging");
});
window.addEventListener("dragleave", (event) => {
  if (!event.relatedTarget) $("drop").classList.remove("dragging");
});
window.addEventListener("drop", async (event) => {
  event.preventDefault();
  $("drop").classList.remove("dragging");
  const file = event.dataTransfer?.files[0];
  if (file) await loadDeck(await file.arrayBuffer(), file.name);
});

document.addEventListener("keydown", (event) => {
  if (event.target instanceof HTMLInputElement || event.target instanceof HTMLSelectElement) return;
  if (event.key === "ArrowRight") selectSlide(state.current + 1);
  else if (event.key === "ArrowLeft") selectSlide(state.current - 1);
  else if (event.key === "Escape" && state.seat !== null) void walkTo(null);
});

let resizeTimer = 0;
new ResizeObserver(() => {
  clearTimeout(resizeTimer);
  resizeTimer = window.setTimeout(() => void renderViewer(), 150);
}).observe($("stage"));

if (import.meta.env.PROD && "serviceWorker" in navigator) {
  void navigator.serviceWorker.register(`${import.meta.env.BASE_URL}sw.js`);
}

void loadSample("lecture.pdf").then(() => {
  if (!reducedMotion.matches && state.seat === null) gsap.delayedCall(0.6, () => void walkTo(state.room.rows - 1, 2.4));
});
