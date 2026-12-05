import "@fontsource-variable/atkinson-hyperlegible-next";
import "./style.css";
import { gsap } from "gsap";
import { GlobalWorkerOptions, getDocument, type PDFDocumentLoadingTask, type PDFDocumentProxy } from "pdfjs-dist";
import workerUrl from "pdfjs-dist/build/pdf.worker.min.mjs?url";
import { DEFAULT_AMBIENT, MIN_CONTRAST, washOut } from "./contrast";
import { type Box, type Slide, type TextRun, readDeck } from "./deck";
import { READABLE_ARCMIN, type Room, heightForAngle, parseAcuity, rowDistances, screenHeight } from "./geometry";
import { drawFix, fixSize, fixedSlide, lines } from "./fix";
import { type Row, type SlideReport, handoutSize, rows, seatFit, sizeFor, slideReport, worstRows } from "./report";
import { PRESETS, type Settings, fromQuery, toQuery } from "./rooms";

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
  fix: false,
};

function shown(slide: Slide): Slide {
  return state.fix ? fixedSlide(slide, slideReport(slide, state.room, state.ambient)) : slide;
}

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
const wiper = { position: 50 };
let overflow = 0;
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
  const filter = sigma > 0 ? `blur(${sigma.toFixed(2)}px)` : "";
  $("slide").style.filter = filter;
  $("fixed").style.filter = filter;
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
  const report = slideReport(slide, state.room, state.ambient);
  const fixing = state.fix && problemRuns(report).size > 0;

  if (seat === null) {
    seatInput.setAttribute("aria-valuetext", "At your laptop, full view");
    title.textContent = `Slide ${slide.number} of ${state.slides.length}`;
    canvas.setAttribute("aria-label", `Slide ${slide.number}: ${slideTitle(slide)}`);
    if (fixing) {
      const recoloured = report.lowContrast.length
        ? `, and ${report.lowContrast.length} recoloured to pass ${MIN_CONTRAST}:1 with the room light on`
        : "";
      const fit = overflow
        ? ` ${overflow} enlarged line${overflow === 1 ? " no longer fits" : "s no longer fit"} where ${overflow === 1 ? "it was" : "they were"} (dashed), so the slide needs rearranging.`
        : " Everything still fits where it was, as far as text can tell; overlaps with lines and pictures are not checked.";
      caption.textContent = `Right of the line is a preview of this slide's fix list: ${report.tooSmall.length} text run${report.tooSmall.length === 1 ? "" : "s"} enlarged to ${fixSize(report)} pt${recoloured}. It is a preview, not an edited PDF, so make the changes in your slide software.${fit}`;
    } else {
      caption.textContent = report.tooSmall.length || report.lowContrast.length
        ? `Outlined text needs attention for the back row of this room. Move your seat back to see it from there, or show the fix.`
        : `Everything on this slide is readable from the back row. Move your seat back to see it from there.`;
    }
    return;
  }
  const distance = rowDistances(state.room)[seat];
  const shares = rows(shown(slide), state.room, state.mar)[seat].shares;
  const needed = Math.ceil(sizeFor(slide, state.room, distance, state.mar));
  seatInput.setAttribute("aria-valuetext", `Row ${seat + 1}, ${metres(distance)} from the screen`);
  title.textContent = `Slide ${slide.number} from row ${seat + 1}, ${metres(distance)} away`;
  canvas.setAttribute("aria-label", `Slide ${slide.number} blurred and washed out as seen from row ${seat + 1}`);
  caption.textContent = shares
    ? `${percent(shares.readable)} of this slide's text is readable from here${fixing ? " after the fix" : ""}. Text needs about ${needed} pt to be read from this row.`
    : "This slide has no text to check.";
}

async function renderViewer(): Promise<void> {
  const slide = state.slides[state.current];
  if (!slide) return;
  const token = ++renderToken;
  const stage = $("stage");
  const cssWidth = stage.clientWidth;
  if (!cssWidth) return;
  const report = slideReport(slide, state.room, state.ambient);
  const fixing = state.fix && problemRuns(report).size > 0;
  const key = `${slide.number} ${cssWidth} ${window.devicePixelRatio} ${state.seat === null ? "full" : "seat"} ${state.ambient} ${fixing} ${state.room.screenWidth} ${backDistance()}`;
  let overflowBoxes: Box[] = [];
  if (key !== shownKey) {
    const canvas = await renderPage(slide.number, cssWidth);
    if (token !== renderToken) return;
    const fixed = el("canvas");
    fixed.width = canvas.width;
    fixed.height = canvas.height;
    if (fixing) {
      fixed.getContext("2d")!.drawImage(canvas, 0, 0);
      overflowBoxes = drawFix(fixed, slide, report, state.ambient);
    }
    if (state.seat !== null) {
      for (const target of fixing ? [canvas, fixed] : [canvas]) {
        const context = target.getContext("2d")!;
        const image = context.getImageData(0, 0, target.width, target.height);
        washOut(image.data, state.ambient);
        context.putImageData(image, 0, 0);
      }
    }
    canvas.id = "slide";
    canvas.setAttribute("role", "img");
    fixed.id = "fixed";
    fixed.setAttribute("role", "img");
    fixed.setAttribute("aria-label", `Preview of slide ${slide.number} with the fix list applied`);
    $("slide").replaceWith(canvas);
    $("fixed").replaceWith(fixed);
    overflow = overflowBoxes.length;
    shownKey = key;
    const fixMarks = $("fix-marks");
    fixMarks.replaceChildren(...overflowBoxes.map((box) => markAt(box, "mark mark-overflow")));
  }
  $("fix-layer").hidden = !fixing;
  $("wipe").hidden = !fixing;
  $("stage").classList.toggle("fixing", fixing);
  $("show-fix").hidden = problemRuns(report).size === 0;
  $("show-fix").setAttribute("aria-pressed", String(state.fix));
  $("show-fix").textContent = state.fix ? "Hide the fix" : "Show the fix";
  $("mark-key").classList.toggle("with-fix", fixing);

  const marks = $("marks");
  marks.replaceChildren();
  $("fix-marks").hidden = state.seat !== null;
  if (state.seat === null) {
    const lowContrast = new Set(report.lowContrast.map(({ run }) => run));
    for (const run of problemRuns(report)) {
      const kinds = [report.tooSmall.includes(run) && "mark-small", lowContrast.has(run) && "mark-contrast"].filter(Boolean);
      marks.append(markAt(run.box, `mark ${kinds.join(" ")}`));
    }
  }
  showBlur();
  syncSeat(Math.round(walker.position));
}

function markAt(box: Box, className: string): HTMLElement {
  const mark = el("div", className);
  Object.assign(mark.style, {
    left: `${box.x * 100}%`,
    top: `${box.y * 100}%`,
    width: `${box.w * 100}%`,
    height: `${box.h * 100}%`,
  });
  return mark;
}

function setWipe(position: number): void {
  wiper.position = position;
  $("stage").style.setProperty("--wipe", `${position}%`);
  $<HTMLInputElement>("wipe").value = String(Math.round(position));
}

async function toggleFix(): Promise<void> {
  state.fix = !state.fix;
  renderFinder();
  renderRows(true);
  await renderViewer();
  if (!state.fix) return;
  if (reducedMotion.matches) {
    setWipe(50);
    return;
  }
  gsap.fromTo(wiper, { position: 100 }, { position: 50, duration: 0.9, ease: "power3.out", onUpdate: () => setWipe(wiper.position) });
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
  const data: Row[] = state.worst ? worstRows(state.slides.map(shown), state.room, state.mar) : rows(shown(slide), state.room, state.mar);
  const fit = seatFit(state.slides.map(shown), state.room, state.mar).row;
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
  const fit = seatFit(state.slides.map(shown), state.room, state.mar);
  const after = state.fix ? " after the fix" : "";
  const result = $("finder-result");
  const sit = $<HTMLButtonElement>("sit");
  sit.hidden = fit.row === 0;
  if (fit.row) {
    const distance = rowDistances(state.room)[fit.row - 1];
    result.textContent = fit.row === state.room.rows
      ? `With ${state.acuity} vision, every slide is readable${after} from every row, including the back row at ${metres(distance)}.`
      : `With ${state.acuity} vision, every slide is readable${after} from row ${fit.row} or closer, ${metres(distance)} from the screen.`;
    sit.textContent = `Sit in row ${fit.row}`;
  } else {
    const failing = fit.reach.filter(({ lastRow }) => lastRow === 0).length;
    result.textContent = `With ${state.acuity} vision, no seat in this room shows every slide clearly${after}. ${failing} of ${state.slides.length} slides have text that is too small even from row 1.`;
  }
}

function renderNote(): void {
  const fit = seatFit(state.slides, state.room, state.mar);
  const room = state.room;
  const preset = PRESETS.find((p) => p.id === roomSelect.value);
  const seatRow = Math.max(1, fit.row);
  const seatDistance = rowDistances(room)[seatRow - 1];
  const note = $("note");
  note.className = "note";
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

function renderHandout(): void {
  const size = handoutSize(state.mar);
  const note = $("note");
  note.className = "note handout";
  note.style.setProperty("--print-size", `${size}pt`);
  const sections = state.slides.map((slide) => {
    const section = el("section");
    section.append(el("h2", "", `Slide ${slide.number}`));
    const bands: string[][] = [];
    let previous: TextRun | null = null;
    for (const group of lines(slide)) {
      const first = group[0];
      const sameBand = previous && Math.abs(first.origin.y - previous.origin.y) * slide.height < 0.3 * first.fontSize;
      const text = group.map((run) => run.text).join(" ");
      if (sameBand) bands.at(-1)!.push(text);
      else bands.push([text]);
      previous = first;
    }
    if (!bands.length) section.append(el("p", "line", "This slide has no text. Pictures of text are not included."));
    for (const cells of bands) {
      const line = el("p", "line");
      line.append(...cells.map((cell) => el("span", "", cell)));
      section.append(line);
    }
    return section;
  });
  note.replaceChildren(
    el("h1", "", `Large-print copy of ${state.name}`),
    el(
      "p",
      "small",
      `Set in ${size} pt for a reader with ${state.acuity} vision at a normal reading distance of 40 cm. The text is taken from the PDF, so pictures, charts drawn as images and diagrams are not included, and the line order may differ from the slide.`,
    ),
    ...sections,
  );
}

function currentSettings(): Settings {
  return { preset: roomSelect.value, room: state.room, ambient: state.ambient, acuity: state.acuity };
}

function syncUrl(): void {
  history.replaceState(null, "", `${location.pathname}?${toQuery(currentSettings())}`);
}

function render(reveal = false): void {
  syncUrl();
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
  const row = seatFit(state.slides.map(shown), state.room, state.mar).row;
  if (row) {
    void walkTo(row - 1);
    $("viewer").scrollIntoView({ block: "nearest", behavior: reducedMotion.matches ? "auto" : "smooth" });
  }
});

$("print-note").addEventListener("click", () => {
  renderNote();
  window.print();
});

$("print-handout").addEventListener("click", () => {
  renderHandout();
  window.print();
});

$("show-fix").addEventListener("click", () => void toggleFix());

$("wipe").addEventListener("input", (event) => {
  gsap.killTweensOf(wiper);
  setWipe((event.target as HTMLInputElement).valueAsNumber);
});

$("copy-link").addEventListener("click", async () => {
  syncUrl();
  const status = $("copy-status");
  try {
    await navigator.clipboard.writeText(location.href);
    status.textContent = "Link copied. Anyone who opens it gets this room, light and eyesight.";
  } catch {
    status.textContent = `Copy this link: ${location.href}`;
  }
});

function applySettings(settings: Settings): void {
  roomSelect.value = settings.preset;
  $("custom").hidden = settings.preset !== "custom";
  if (settings.preset === "custom") fillCustom(settings.room);
  ambientInput.value = String(settings.ambient);
  $("ambient-value").textContent = percent(settings.ambient);
  const listed = [...acuitySelect.options].some((option) => option.value === settings.acuity);
  acuitySelect.value = listed ? settings.acuity : "custom";
  acuityCustom.hidden = listed;
  if (!listed) acuityCustom.value = settings.acuity;
  Object.assign(state, { room: settings.room, ambient: settings.ambient, acuity: settings.acuity, mar: parseAcuity(settings.acuity)! });
}

applySettings(fromQuery(location.search, currentSettings()));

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
