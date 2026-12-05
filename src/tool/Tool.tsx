import { gsap } from "gsap";
import { type Ref, useCallback, useEffect, useImperativeHandle, useLayoutEffect, useMemo, useRef, useState } from "react";
import { flushSync } from "react-dom";
import NumberFlow from "@number-flow/react";
import { DEFAULT_AMBIENT, MIN_CONTRAST, washOut } from "../contrast";
import type { Box, TextRun } from "../deck";
import { drawFix, fixSize, fixedSlide } from "../fix";
import { type Room, parseAcuity, rowDistances } from "../geometry";
import { type Row, rows, seatFit, sizeFor, slideReport, worstRows } from "../report";
import { PRESETS, fromQuery, toQuery } from "../rooms";
import { type Deck, fetchSample, openDeck, renderPage } from "../pdf";
import ClickSpark from "../components/bits/ClickSpark";
import ElasticSlider from "../components/bits/ElasticSlider";
import SpotlightCard from "../components/bits/SpotlightCard";
import { Icon, type IconKind } from "./icons";
import { Note } from "./Note";
import { backDistance, blurAt, examples, metres, percent, plural, problemRuns, pt, reducedMotion, slideTitle } from "./format";

export interface ToolHandle {
  openFile(file: File): void;
  openSample(): void;
}

const ACUITIES: [string, string][] = [
  ["20/20", "Typical, 20/20"],
  ["20/40", "20/40"],
  ["20/70", "20/70, low vision"],
  ["20/100", "20/100"],
  ["20/200", "20/200"],
];

const CUSTOM: [keyof Room, string, string, number, number, number][] = [
  ["screenWidth", "Screen width", "m", 0.5, 30, 0.1],
  ["firstRow", "First row", "m", 0.5, 50, 0.1],
  ["rowSpacing", "Row spacing", "m", 0.3, 5, 0.05],
  ["rows", "Rows", "", 1, 60, 1],
];

type Draft = Record<keyof Room, string>;

function draftOf(room: Room): Draft {
  return {
    screenWidth: String(room.screenWidth),
    firstRow: String(room.firstRow),
    rowSpacing: String(room.rowSpacing),
    rows: String(room.rows),
  };
}

function MarkBox({ box, className }: { box: Box; className: string }) {
  return (
    <div
      className={className}
      style={{ left: `${box.x * 100}%`, top: `${box.y * 100}%`, width: `${box.w * 100}%`, height: `${box.h * 100}%` }}
    />
  );
}

export function Tool({ ref }: { ref?: Ref<ToolHandle> }) {
  const initial = useMemo(
    () => fromQuery(location.search, { preset: "hall", room: { ...PRESETS[1] }, ambient: DEFAULT_AMBIENT, acuity: "20/20" }),
    [],
  );
  const listedAtStart = ACUITIES.some(([value]) => value === initial.acuity);

  const [deck, setDeck] = useState<Deck | null>(null);
  const [thumbs, setThumbs] = useState<string[]>([]);
  const [status, setStatus] = useState("");
  const [busy, setBusy] = useState(false);
  const [current, setCurrent] = useState(0);
  const [preset, setPreset] = useState(initial.preset);
  const [room, setRoomState] = useState<Room>(initial.room);
  const [draft, setDraft] = useState<Draft>(() => draftOf(initial.room));
  const [ambient, setAmbient] = useState(initial.ambient);
  const [acuityChoice, setAcuityChoice] = useState(listedAtStart ? initial.acuity : "custom");
  const [acuityText, setAcuityText] = useState(listedAtStart ? "" : initial.acuity);
  const [acuityInvalid, setAcuityInvalid] = useState(false);
  const [acuity, setAcuity] = useState(initial.acuity);
  const [worst, setWorst] = useState(false);
  const [fix, setFix] = useState(false);
  const [seat, setSeat] = useState<number | null>(null);
  const [position, setPosition] = useState(0);
  const [goal, setGoal] = useState(0);
  const [reveal, setReveal] = useState(0);
  const [announcement, setAnnouncement] = useState("");
  const [note, setNote] = useState<"note" | "handout" | null>(null);
  const [copyStatus, setCopyStatus] = useState("");
  const [dragging, setDragging] = useState(false);
  const [stageWidth, setStageWidth] = useState(0);
  const [overflow, setOverflow] = useState<Box[]>([]);

  const mar = useMemo(() => parseAcuity(acuity)!, [acuity]);
  const slides = deck?.slides ?? [];
  const slide = slides[current];
  const report = useMemo(() => (slide ? slideReport(slide, room, ambient) : null), [slide, room, ambient]);
  const problems = report ? problemRuns(report) : new Set<TextRun>();
  const fixing = fix && problems.size > 0;
  const shownSlides = useMemo(
    () => slides.map((s) => (fix ? fixedSlide(s, slideReport(s, room, ambient)) : s)),
    [slides, fix, room, ambient],
  );
  const fit = useMemo(() => seatFit(shownSlides, room, mar), [shownSlides, room, mar]);
  const back = backDistance(room);

  const stageRef = useRef<HTMLDivElement>(null);
  const slideCanvas = useRef<HTMLCanvasElement>(null);
  const fixedCanvas = useRef<HTMLCanvasElement>(null);
  const wipeInput = useRef<HTMLInputElement>(null);
  const rowsList = useRef<HTMLOListElement>(null);
  const viewerRef = useRef<HTMLElement>(null);
  const acuityInput = useRef<HTMLInputElement>(null);
  const walker = useRef({ position: 0 });
  const wiper = useRef({ position: 50 });
  const walkTween = useRef<gsap.core.Tween | null>(null);
  const live = useRef({ slide, room, mar, seat, stageWidth, current, count: slides.length });
  live.current = { slide, room, mar, seat, stageWidth, current, count: slides.length };

  const applyBlur = useCallback(() => {
    const { slide, room, mar, seat, stageWidth } = live.current;
    const sigma = seat === null || !slide ? 0 : blurAt(slide, room, mar, stageWidth, walker.current.position);
    const filter = sigma > 0 ? `blur(${sigma.toFixed(2)}px)` : "";
    if (slideCanvas.current) slideCanvas.current.style.filter = filter;
    if (fixedCanvas.current) fixedCanvas.current.style.filter = filter;
  }, []);

  useLayoutEffect(applyBlur);

  const walkTo = useCallback(
    (target: number | null, duration = 0.6) => {
      walkTween.current?.kill();
      const goal = target === null ? 0 : target + 1;
      const from = live.current.seat;
      setGoal(goal);
      if (target !== null) {
        live.current.seat = target;
        setSeat(target);
      }
      const arrive = () => {
        walker.current.position = goal;
        if (target === null) {
          live.current.seat = null;
          setSeat(null);
        }
        setPosition(goal);
        applyBlur();
        setAnnouncement(target === null ? "Full slide view" : `Showing the slide from row ${target + 1}`);
      };
      if (reducedMotion.matches || (target === null && from === null)) {
        arrive();
        return;
      }
      walkTween.current = gsap.to(walker.current, {
        position: goal,
        duration,
        ease: "power2.inOut",
        onUpdate: () => {
          applyBlur();
          setPosition(Math.round(walker.current.position));
        },
        onComplete: arrive,
      });
    },
    [applyBlur],
  );

  const loadDeck = useCallback(async (data: ArrayBuffer, name: string) => {
    setStatus(`Reading ${name}...`);
    setBusy(true);
    try {
      const next = await openDeck(data, name);
      const images: string[] = [];
      for (const s of next.slides) images.push((await renderPage(next.doc, s.number, 160)).toDataURL());
      setDeck((old) => {
        void old?.task.destroy();
        return next;
      });
      walkTween.current?.kill();
      walker.current.position = 0;
      live.current.seat = null;
      setGoal(0);
      setThumbs(images);
      setCurrent(0);
      setSeat(null);
      setPosition(0);
      setStatus(`${name} has ${next.slides.length} ${plural(next.slides.length, "slide", "slides")}.`);
      setReveal((r) => r + 1);
    } catch {
      setStatus(`Could not read ${name}. Check that it is a PDF and try again.`);
    } finally {
      setBusy(false);
    }
  }, []);

  const loadSample = useCallback(async (file: string) => loadDeck(await fetchSample(file), file), [loadDeck]);
  const loadFile = useCallback(async (file: File) => loadDeck(await file.arrayBuffer(), file.name), [loadDeck]);

  useImperativeHandle(
    ref,
    () => ({
      openFile: (file) => void loadFile(file),
      openSample: () => {
        if (live.current.count === 0 || deck?.name !== "lecture.pdf") void loadSample("lecture.pdf");
      },
    }),
    [loadFile, loadSample, deck],
  );

  useEffect(() => {
    void loadSample("lecture.pdf");
  }, [loadSample]);

  useEffect(() => {
    history.replaceState(null, "", `${location.pathname}?${toQuery({ preset, room, ambient, acuity })}`);
  }, [preset, room, ambient, acuity]);

  useEffect(() => {
    const stage = stageRef.current!;
    setStageWidth(stage.clientWidth);
    let timer = 0;
    const observer = new ResizeObserver(() => {
      clearTimeout(timer);
      timer = window.setTimeout(() => setStageWidth(stage.clientWidth), 150);
    });
    observer.observe(stage);
    return () => observer.disconnect();
  }, []);

  const seatOn = seat !== null;
  useEffect(() => {
    if (!deck || !slide || !report || !stageWidth) return;
    let cancelled = false;
    void (async () => {
      const canvas = await renderPage(deck.doc, slide.number, stageWidth);
      if (cancelled) return;
      const fixed = document.createElement("canvas");
      fixed.width = canvas.width;
      fixed.height = canvas.height;
      let boxes: Box[] = [];
      if (fixing) {
        fixed.getContext("2d")!.drawImage(canvas, 0, 0);
        boxes = drawFix(fixed, slide, report, ambient);
      }
      if (seatOn) {
        for (const target of fixing ? [canvas, fixed] : [canvas]) {
          const context = target.getContext("2d")!;
          const image = context.getImageData(0, 0, target.width, target.height);
          washOut(image.data, ambient);
          context.putImageData(image, 0, 0);
        }
      }
      for (const [source, shown] of [
        [canvas, slideCanvas.current],
        [fixed, fixedCanvas.current],
      ] as const) {
        if (!shown) continue;
        shown.width = source.width;
        shown.height = source.height;
        shown.getContext("2d")!.drawImage(source, 0, 0);
      }
      setOverflow(boxes);
    })();
    return () => {
      cancelled = true;
    };
  }, [deck, slide, stageWidth, seatOn, ambient, fixing, room.screenWidth, back]);

  useLayoutEffect(() => {
    if (!reveal || reducedMotion.matches || !rowsList.current) return;
    gsap.fromTo(
      rowsList.current.querySelectorAll(".bar"),
      { clipPath: "inset(0 100% 0 0)" },
      { clipPath: "inset(0 0% 0 0)", duration: 0.65, stagger: 0.028, ease: "expo.out" },
    );
  }, [reveal, worst]);

  const setWipe = useCallback((value: number) => {
    wiper.current.position = value;
    stageRef.current?.style.setProperty("--wipe", `${value}%`);
    if (wipeInput.current) wipeInput.current.value = String(Math.round(value));
  }, []);

  function toggleFix() {
    const next = !fix;
    setFix(next);
    setReveal((r) => r + 1);
    if (!next) return;
    if (reducedMotion.matches) {
      setWipe(50);
      return;
    }
    gsap.fromTo(
      wiper.current,
      { position: 100 },
      { position: 50, duration: 0.9, ease: "power3.out", onUpdate: () => setWipe(wiper.current.position) },
    );
  }

  const selectSlide = useCallback((index: number) => {
    if (index < 0 || index >= live.current.count) return;
    setCurrent(index);
    setReveal((r) => r + 1);
    document.querySelector<HTMLElement>(`.thumb[data-index="${index}"]`)?.scrollIntoView({ block: "nearest", inline: "nearest" });
    setAnnouncement(`Slide ${index + 1} of ${live.current.count}`);
  }, []);

  function setRoom(next: Room, withReveal = false) {
    if (live.current.seat !== null && live.current.seat >= next.rows) {
      walkTween.current?.kill();
      live.current.seat = null;
      setSeat(null);
      walker.current.position = 0;
      setPosition(0);
      setGoal(0);
    }
    setRoomState(next);
    if (withReveal) setReveal((r) => r + 1);
  }

  function choosePreset(id: string) {
    setPreset(id);
    const found = PRESETS.find((p) => p.id === id);
    if (found) setRoom({ ...found }, true);
    else setDraft(draftOf(room));
  }

  function editCustom(key: keyof Room, value: string) {
    const next = { ...draft, [key]: value };
    setDraft(next);
    const values = CUSTOM.map(([name]) => [name, Number(next[name])] as const);
    if (values.some(([, v]) => !Number.isFinite(v) || v <= 0)) return;
    const custom = Object.fromEntries(values) as unknown as Room;
    custom.rows = Math.min(60, Math.round(custom.rows));
    setRoom(custom);
  }

  function applyAcuity(text: string) {
    const parsed = parseAcuity(text);
    setAcuityInvalid(parsed === null);
    if (parsed === null) return;
    setAcuity(text.replace(/\s/g, ""));
    setReveal((r) => r + 1);
  }

  function chooseAcuity(value: string) {
    setAcuityChoice(value);
    if (value === "custom") {
      requestAnimationFrame(() => acuityInput.current?.focus());
      if (acuityText) applyAcuity(acuityText);
    } else applyAcuity(value);
  }

  function printAs(kind: "note" | "handout") {
    flushSync(() => setNote(kind));
    window.print();
  }

  async function copyLink() {
    const url = `${location.origin}${location.pathname}?${toQuery({ preset, room, ambient, acuity })}`;
    history.replaceState(null, "", url);
    try {
      await navigator.clipboard.writeText(location.href);
      setCopyStatus("Link copied. Anyone who opens it gets this room, light and eyesight.");
    } catch {
      setCopyStatus(`Copy this link: ${location.href}`);
    }
  }

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement;
      if (target instanceof HTMLInputElement || target instanceof HTMLSelectElement || target.getAttribute?.("role") === "slider") return;
      if (event.key === "ArrowRight") selectSlide(live.current.current + 1);
      else if (event.key === "ArrowLeft") selectSlide(live.current.current - 1);
      else if (event.key === "Escape" && live.current.seat !== null) walkTo(null);
    };
    const onDragOver = (event: DragEvent) => {
      event.preventDefault();
      setDragging(true);
    };
    const onDragLeave = (event: DragEvent) => {
      if (!event.relatedTarget) setDragging(false);
    };
    const onDrop = (event: DragEvent) => {
      event.preventDefault();
      setDragging(false);
      const file = event.dataTransfer?.files[0];
      if (file) void loadFile(file);
    };
    document.addEventListener("keydown", onKey);
    window.addEventListener("dragover", onDragOver);
    window.addEventListener("dragleave", onDragLeave);
    window.addEventListener("drop", onDrop);
    return () => {
      document.removeEventListener("keydown", onKey);
      window.removeEventListener("dragover", onDragOver);
      window.removeEventListener("dragleave", onDragLeave);
      window.removeEventListener("drop", onDrop);
    };
  }, [selectSlide, walkTo, loadFile]);

  const walked = useRef(false);
  useEffect(() => {
    if (!deck || walked.current || reducedMotion.matches) return;
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (!entry.isIntersecting || walked.current) return;
        walked.current = true;
        observer.disconnect();
        if (live.current.seat === null) gsap.delayedCall(0.4, () => walkTo(live.current.room.rows - 1, 2.4));
      },
      { threshold: 0.6 },
    );
    observer.observe(stageRef.current!);
    return () => observer.disconnect();
  }, [deck, walkTo]);

  const localSeat = position > 0 ? position - 1 : null;
  let viewTitle = "Slide";
  let caption = "";
  if (slide && report) {
    if (localSeat === null) {
      viewTitle = `Slide ${slide.number} of ${slides.length}`;
      if (fixing) {
        const recoloured = report.lowContrast.length
          ? `, and ${report.lowContrast.length} recoloured to pass ${MIN_CONTRAST}:1 with the room light on`
          : "";
        const count = overflow.length;
        const fits = count
          ? ` ${count} enlarged line${count === 1 ? " no longer fits" : "s no longer fit"} where ${count === 1 ? "it was" : "they were"} (dashed), so the slide needs rearranging.`
          : " Everything still fits where it was, as far as text can tell; overlaps with lines and pictures are not checked.";
        caption = `Right of the line is a preview of this slide's fix list: ${report.tooSmall.length} text run${report.tooSmall.length === 1 ? "" : "s"} enlarged to ${fixSize(report)} pt${recoloured}. It is a preview, not an edited PDF, so make the changes in your slide software.${fits}`;
      } else {
        caption =
          report.tooSmall.length || report.lowContrast.length
            ? "Outlined text needs attention for the back row of this room. Move your seat back to see it from there, or show the fix."
            : "Everything on this slide is readable from the back row. Move your seat back to see it from there.";
      }
    } else {
      const distance = rowDistances(room)[localSeat];
      const shares = rows(shownSlides[current], room, mar)[localSeat]?.shares;
      const needed = Math.ceil(sizeFor(slide, room, distance, mar));
      viewTitle = `Slide ${slide.number} from row ${localSeat + 1}, ${metres(distance)} away`;
      caption = shares
        ? `${percent(shares.readable)} of this slide's text is readable from here${fixing ? " after the fix" : ""}. Text needs about ${needed} pt to be read from this row.`
        : "This slide has no text to check.";
    }
  }

  const rowData: Row[] = !slide ? [] : worst ? worstRows(shownSlides, room, mar) : rows(shownSlides[current], room, mar);
  const scope = worst ? "the worst slide" : "this slide";
  const after = fix ? " after the fix" : "";
  let finderText: string;
  if (acuityInvalid && acuityChoice === "custom") finderText = "Enter the acuity as a fraction, such as 20/60 or 6/18.";
  else if (fit.row) {
    const distance = rowDistances(room)[fit.row - 1];
    finderText =
      fit.row === room.rows
        ? `With ${acuity} vision, every slide is readable${after} from every row, including the back row at ${metres(distance)}.`
        : `With ${acuity} vision, every slide is readable${after} from row ${fit.row} or closer, ${metres(distance)} from the screen.`;
  } else {
    const failing = fit.reach.filter(({ lastRow }) => lastRow === 0).length;
    finderText = `With ${acuity} vision, no seat in this room shows every slide clearly${after}. ${failing} of ${slides.length} slides have text that is too small even from row 1.`;
  }

  const firstReport = slides[0] ? slideReport(slides[0], room, ambient) : null;
  const failingSlides = slides.filter((s) => {
    const r = slideReport(s, room, ambient);
    return s.runs.length && (r.tooSmall.length || r.lowContrast.length);
  }).length;
  const lowContrastRuns = new Set(report?.lowContrast.map(({ run }) => run));

  return (
    <div className="tool" aria-busy={busy || undefined}>
      <section className="setup" aria-label="Deck and room">
        <div className={`ticket deck-field${dragging ? " dragging" : ""}`}>
          <span className="field-label" id="deck-label">
            Deck
          </span>
          <div className="drop">
            <div className="drop-hatch" aria-hidden="true" />
            <ClickSpark sparkColor={["#ffb23f", "#c22a38"]} sparkCount={10} sparkRadius={28} className="spark">
              <label className="button primary" htmlFor="file">
                Upload PDF
              </label>
            </ClickSpark>
            <input
              type="file"
              id="file"
              accept="application/pdf,.pdf"
              className="visually-hidden"
              onChange={(event) => {
                const file = event.target.files?.[0];
                if (file) void loadFile(file);
              }}
            />
            <span className="or" aria-hidden="true">
              or try
            </span>
            <div className="samples" role="group" aria-labelledby="deck-label">
              <button type="button" className="button" onClick={() => void loadSample("lecture.pdf")}>
                Sample lecture
              </button>
              <button type="button" className="button" onClick={() => void loadSample("lecture-fixed.pdf")}>
                Same lecture, fixed
              </button>
            </div>
          </div>
          <p className="hint">
            <span role="status">{status}</span> You can also drop a PDF anywhere on the page.
          </p>
        </div>

        <div className="ticket">
          <label className="field-label" htmlFor="room">
            Room
          </label>
          <select id="room" value={preset} onChange={(event) => choosePreset(event.target.value)}>
            {PRESETS.map((p) => (
              <option key={p.id} value={p.id}>
                {p.label}
              </option>
            ))}
            <option value="custom">Custom room</option>
          </select>
          {preset === "custom" && (
            <fieldset className="custom">
              <legend className="visually-hidden">Custom room</legend>
              {CUSTOM.map(([key, label, unit, min, max, step]) => (
                <label key={key}>
                  {label} {unit && <span className="unit">{unit}</span>}
                  <input
                    type="number"
                    min={min}
                    max={max}
                    step={step}
                    value={draft[key]}
                    onChange={(event) => editCustom(key, event.target.value)}
                  />
                </label>
              ))}
            </fieldset>
          )}
          <p className="hint">
            A {metres(room.screenWidth)} screen, with rows from {metres(room.firstRow)} to {metres(back)} away.
          </p>
          <p className="share">
            <button type="button" className="link" onClick={() => void copyLink()}>
              Copy a link to this room
            </button>{" "}
            <span className="hint" role="status">
              {copyStatus}
            </span>
          </p>
        </div>

        <div className="ticket">
          <span className="field-label" id="ambient-label">
            Room light on the screen
          </span>
          <div className="slider-row">
            <ElasticSlider
              value={Math.round(ambient * 100)}
              startingValue={0}
              maxValue={50}
              isStepped
              stepSize={1}
              onChange={(value) => setAmbient(value / 100)}
              valuePosition="none"
              formatValue={(value) => `${value}%`}
              ariaLabel="Room light on the screen"
              thumb
              thickness={8}
              activeThickness={14}
              maxStretch={24}
              rangeColor="#a8640a"
              trackColor="rgba(29, 21, 18, 0.16)"
              thumbColor="#1d1512"
              className="elastic"
            />
            <output className="slider-value">{percent(ambient)}</output>
          </div>
          <p className="hint">Share of white added to every colour by room light. 15% is a lit lecture hall.</p>
        </div>
      </section>

      <div className="workspace">
        <nav className="strip" aria-label="Slides">
          <ol>
            {slides.map((s, index) => {
              const issues = problemRuns(slideReport(s, room, ambient)).size;
              const summary = issues ? `${issues} text run${issues === 1 ? "" : "s"} to fix` : "no problems";
              return (
                <li key={`${deck?.name}-${s.number}`}>
                  <button
                    type="button"
                    className="thumb"
                    data-index={index}
                    aria-label={`Slide ${index + 1}, ${summary}`}
                    aria-current={index === current || undefined}
                    onClick={() => selectSlide(index)}
                  >
                    <img src={thumbs[index]} alt="" />
                    <span className="thumb-label">Slide {s.number}</span>
                    <span className={`badge ${issues ? "badge-issue" : "badge-ok"}`}>
                      <Icon kind={issues ? "bad" : "ok"} />
                      {issues ? `${issues} to fix` : "OK"}
                    </span>
                  </button>
                </li>
              );
            })}
          </ol>
        </nav>

        <section className="viewer" id="viewer" ref={viewerRef} aria-labelledby="view-title" tabIndex={-1}>
          <div className="viewer-head">
            <h3 id="view-title">{viewTitle}</h3>
            <div className="viewer-actions">
              {seat !== null && (
                <button type="button" className="button" onClick={() => walkTo(null)}>
                  Back to full view <kbd>Esc</kbd>
                </button>
              )}
              {problems.size > 0 && (
                <button type="button" className="button fix-toggle" aria-pressed={fix} onClick={toggleFix}>
                  {fix ? "Hide the fix" : "Show the fix"}
                </button>
              )}
            </div>
          </div>
          <SpotlightCard className="stage-frame" spotlightColor="rgba(255, 214, 150, 0.22)" theme="dark" intensity={0.5}>
            <div className={`stage${seat !== null ? " seat" : ""}${fixing ? " fixing" : ""}`} ref={stageRef}>
              <canvas
                ref={slideCanvas}
                role="img"
                aria-label={
                  slide
                    ? localSeat === null
                      ? `Slide ${slide.number}: ${slideTitle(slide)}`
                      : `Slide ${slide.number} blurred and washed out as seen from row ${localSeat + 1}`
                    : "Slide"
                }
              />
              <div className="marks" aria-hidden="true">
                {seat === null &&
                  report &&
                  [...problems].map((run, i) => (
                    <MarkBox
                      key={i}
                      box={run.box}
                      className={`mark ${[report.tooSmall.includes(run) && "mark-small", lowContrastRuns.has(run) && "mark-contrast"].filter(Boolean).join(" ")}`}
                    />
                  ))}
              </div>
              <div className="fix-layer" hidden={!fixing}>
                <canvas ref={fixedCanvas} role="img" aria-label={slide ? `Preview of slide ${slide.number} with the fix list applied` : ""} />
                <div className="marks" aria-hidden="true" hidden={seat !== null}>
                  {overflow.map((box, i) => (
                    <MarkBox key={i} box={box} className="mark mark-overflow" />
                  ))}
                </div>
              </div>
              <div className="wipe-line" aria-hidden="true">
                <span>Before</span>
                <span>After</span>
              </div>
              <input
                ref={wipeInput}
                type="range"
                className="wipe"
                min={0}
                max={100}
                step={1}
                defaultValue={50}
                hidden={!fixing}
                aria-label="Compare the original slide, on the left, with the fix, on the right"
                onInput={(event) => {
                  gsap.killTweensOf(wiper.current);
                  setWipe((event.target as HTMLInputElement).valueAsNumber);
                }}
              />
            </div>
          </SpotlightCard>
          <div className="walk">
            <span className="field-label" id="seat-label">
              Where you sit
            </span>
            <ElasticSlider
              value={Math.min(goal, room.rows)}
              startingValue={0}
              maxValue={room.rows}
              isStepped
              stepSize={1}
              onChange={(value) => walkTo(value === 0 ? null : value - 1, 0.35)}
              valuePosition="none"
              formatValue={(value) =>
                value === 0 ? "At your laptop, full view" : `Row ${value}, ${metres(rowDistances(room)[value - 1])} from the screen`
              }
              ariaLabel="Where you sit"
              ticks={room.rows <= 24}
              thumb
              thickness={10}
              activeThickness={16}
              maxStretch={30}
              rangeColor="#ffb23f"
              trackColor="rgba(247, 240, 225, 0.2)"
              thumbColor="#f7f0e1"
              className="elastic"
            />
            <p className="walk-ends" aria-hidden="true">
              <span>At your laptop</span>
              <span>
                Row {room.rows}, {metres(back)}
              </span>
            </p>
          </div>
          <p className="caption">{caption}</p>
          {seat === null && (
            <ul className={`key${fixing ? " with-fix" : ""}`}>
              <li>
                <span className="swatch mark-small" />
                Too small for the back row
              </li>
              <li>
                <span className="swatch mark-contrast" />
                Low contrast with room light
              </li>
              {fixing && (
                <li>
                  <span className="swatch mark-overflow" />
                  Enlarged text that no longer fits
                </li>
              )}
            </ul>
          )}
        </section>

        <section className="hall" aria-labelledby="hall-title">
          <div className="hall-head">
            <h3 id="hall-title">Who can read it</h3>
            <div className="toggle" role="radiogroup" aria-label="Seating chart shows">
              {(
                [
                  ["current", "This slide"],
                  ["worst", "Worst slide"],
                ] as const
              ).map(([value, label]) => (
                <label key={value}>
                  <input
                    type="radio"
                    name="mode"
                    value={value}
                    checked={worst === (value === "worst")}
                    onChange={() => setWorst(value === "worst")}
                  />
                  <span>{label}</span>
                </label>
              ))}
            </div>
          </div>

          <div className="finder">
            <div className="finder-input">
              <label className="field-label" htmlFor="acuity">
                Viewer's eyesight
              </label>
              <select id="acuity" value={acuityChoice} onChange={(event) => chooseAcuity(event.target.value)}>
                {ACUITIES.map(([value, label]) => (
                  <option key={value} value={value}>
                    {label}
                  </option>
                ))}
                <option value="custom">Other acuity</option>
              </select>
              {acuityChoice === "custom" && (
                <input
                  type="text"
                  ref={acuityInput}
                  value={acuityText}
                  placeholder="20/60 or 6/18"
                  autoComplete="off"
                  aria-label="Visual acuity as a fraction, such as 20/60 or 6/18"
                  aria-invalid={acuityInvalid}
                  onChange={(event) => {
                    setAcuityText(event.target.value);
                    applyAcuity(event.target.value);
                  }}
                />
              )}
            </div>
            <div className="seat-ticket">
              <div className="seat-ticket-stub" aria-hidden="true">
                <span>Row</span>
                <NumberFlow value={fit.row} className="seat-ticket-number" />
              </div>
              <p className="finder-result" role="status">
                {finderText}
              </p>
            </div>
            <div className="finder-actions">
              {fit.row > 0 && (
                <ClickSpark className="spark" sparkColor={["#ffb23f", "#c22a38"]} sparkCount={10} sparkRadius={26}>
                  <button
                    type="button"
                    className="button primary"
                    onClick={() => {
                      walkTo(fit.row - 1);
                      viewerRef.current?.scrollIntoView({ block: "nearest", behavior: reducedMotion.matches ? "auto" : "smooth" });
                    }}
                  >
                    Sit in row {fit.row}
                  </button>
                </ClickSpark>
              )}
              <button type="button" className="button" onClick={() => printAs("note")}>
                Print seating note
              </button>
              <button type="button" className="button" onClick={() => printAs("handout")}>
                Print large-print copy
              </button>
            </div>
          </div>

          <div className="auditorium">
            <div className="screen" aria-hidden="true" />
            <p className="screen-label" aria-hidden="true">
              Screen
            </p>
            <p className="rows-head" aria-hidden="true">
              <span>Row</span>
              <span>Distance</span>
              <span />
              <span>Readable</span>
            </p>
            <ol className="rows" ref={rowsList} aria-describedby="rows-hint">
              {rowData.map((row) => {
                const kind: IconKind = !row.shares || row.shares.readable === 1 ? "ok" : row.shares.unreadable > 0 ? "bad" : "warn";
                const label = row.shares
                  ? `Row ${row.number}, ${metres(row.distance)}: on ${scope}, ${percent(row.shares.readable)} of text readable, ${percent(row.shares.marginal)} borderline, ${percent(row.shares.unreadable)} unreadable. Show the slide from this row.`
                  : `Row ${row.number}, ${metres(row.distance)}: no text to check.`;
                const cutoffHere = row.number === Math.max(1, fit.row) && fit.row < rowData.length;
                const cutoff = cutoffHere && (
                  <span className="cutoff" aria-hidden="true">
                    {fit.row ? `Every slide readable at ${acuity} up to here` : `No row reads every slide at ${acuity}`}
                  </span>
                );
                return (
                  <li key={row.number}>
                    {cutoffHere && !fit.row && cutoff}
                    <button
                      type="button"
                      className="row"
                      aria-pressed={position === row.number}
                      aria-label={label}
                      onClick={() => walkTo(seat === row.number - 1 ? null : row.number - 1)}
                    >
                      <span className="row-label">Row {row.number}</span>
                      <span className="row-distance">{metres(row.distance)}</span>
                      <span className="bar" style={{ width: `${55 + (45 * (row.number - 1)) / Math.max(1, rowData.length - 1)}%` }}>
                        {row.shares ? (
                          (["readable", "marginal", "unreadable"] as const).map((k) =>
                            row.shares![k] > 0 ? <span key={k} className={`segment ${k}`} style={{ flexGrow: row.shares![k] }} /> : null,
                          )
                        ) : (
                          <span className="segment empty" />
                        )}
                      </span>
                      <span className={`row-value ${kind}`}>
                        <Icon kind={kind} />
                        {row.shares ? percent(row.shares.readable) : "None"}
                      </span>
                    </button>
                    {cutoffHere && fit.row > 0 && cutoff}
                  </li>
                );
              })}
            </ol>
          </div>
          <p className="hint" id="rows-hint">
            Each bar is a row: the share of this slide's text that is readable, borderline or unreadable from there. Select a row to
            see the slide from that seat.
          </p>
          <ul className="key">
            <li>
              <span className="swatch readable" />
              Readable
            </li>
            <li>
              <span className="swatch marginal" />
              Borderline
            </li>
            <li>
              <span className="swatch unreadable" />
              Unreadable
            </li>
          </ul>
        </section>
      </div>

      <section className="fixes" aria-labelledby="fix-title">
        <div className="fixes-head">
          <h3 id="fix-title">Fix list</h3>
          <p>
            {firstReport &&
              `The back row sits ${metres(back)} from a ${metres(room.screenWidth)} wide screen, so text on these slides needs at least ${Math.ceil(firstReport.requiredSize)} pt. ${failingSlides ? `${failingSlides} of ${slides.length} slides need changes.` : "Every slide passes in this room."}`}
          </p>
        </div>
        <ol className="fix-list">
          {slides.map((s) => {
            const r = slideReport(s, room, ambient);
            const required = Math.ceil(r.requiredSize);
            const issues = [];
            if (r.smallest && r.tooSmall.length) {
              issues.push(
                <li key="smallest" className="issue small">
                  Smallest text is "{r.smallest.text}" at {pt(r.smallest.fontSize)}. The back row needs at least {required} pt.
                </li>,
                <li key="count" className="issue small">
                  {r.tooSmall.length} text run{r.tooSmall.length === 1 ? " is" : "s are"} under {required} pt, including{" "}
                  {examples(r.tooSmall)}.
                </li>,
              );
            }
            if (r.lowContrast.length) {
              const lowest = Math.min(...r.lowContrast.map(({ ratio }) => ratio));
              issues.push(
                <li key="contrast" className="issue contrast">
                  {r.lowContrast.length} text run{r.lowContrast.length === 1 ? " drops" : "s drop"} below {MIN_CONTRAST}:1 contrast with
                  the room light on (lowest {lowest.toFixed(1)}:1), including {examples(r.lowContrast.map(({ run }) => run))}.
                </li>,
              );
            }
            return (
              <li key={`${deck?.name}-${s.number}`} className="fix" aria-current={s.number - 1 === current || undefined}>
                <h4>
                  <button
                    type="button"
                    className="link"
                    onClick={() => {
                      selectSlide(s.number - 1);
                      viewerRef.current?.focus();
                    }}
                  >
                    Slide {s.number}
                  </button>
                  <span className="fix-title">{slideTitle(s)}</span>
                </h4>
                <ul>
                  {!s.runs.length ? (
                    <li className="issue none">No text found. Images of text are not checked.</li>
                  ) : issues.length ? (
                    issues
                  ) : (
                    <li className="issue ok">Readable from every row. Smallest text is {pt(r.smallest!.fontSize)}.</li>
                  )}
                </ul>
              </li>
            );
          })}
        </ol>
      </section>

      <Note kind={note} deck={deck} room={room} preset={preset} acuity={acuity} mar={mar} />
      <div className="visually-hidden" aria-live="polite">
        {announcement}
      </div>
    </div>
  );
}
