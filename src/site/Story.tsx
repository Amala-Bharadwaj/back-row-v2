import NumberFlow from "@number-flow/react";
import { gsap } from "gsap";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import CountUp from "../components/bits/CountUp";
import SpotlightCard from "../components/bits/SpotlightCard";
import { contrastRatio } from "../contrast";
import type { Slide } from "../deck";
import { requiredFontSize, rowDistances, screenHeight } from "../geometry";
import { rows, sizeFor } from "../report";
import { PRESETS } from "../rooms";
import { type Deck, fetchSample, openDeck, renderPage } from "../pdf";
import { blurAt, metres, reducedMotion } from "../tool/format";

const HALL = PRESETS[1];
const DISTANCES = rowDistances(HALL);
const STORY_SLIDE = 3;

export function Walk() {
  const section = useRef<HTMLElement>(null);
  const frame = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const progress = useRef(reducedMotion.matches ? HALL.rows : 1);
  const [deck, setDeck] = useState<Deck | null>(null);
  const [width, setWidth] = useState(0);
  const [row, setRow] = useState(progress.current);

  const slide: Slide | undefined = deck?.slides[STORY_SLIDE - 1];
  const slideRef = useRef(slide);
  slideRef.current = slide;

  useEffect(() => {
    let alive = true;
    void fetchSample("lecture.pdf")
      .then((data) => openDeck(data, "lecture.pdf"))
      .then((opened) => alive && setDeck(opened));
    return () => {
      alive = false;
    };
  }, []);

  useEffect(() => {
    const element = frame.current!;
    const observer = new ResizeObserver(() => setWidth(element.clientWidth));
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    if (!deck || !width) return;
    let alive = true;
    void renderPage(deck.doc, STORY_SLIDE, width).then((page) => {
      const target = canvas.current;
      if (!alive || !target) return;
      target.width = page.width;
      target.height = page.height;
      target.getContext("2d")!.drawImage(page, 0, 0);
    });
    return () => {
      alive = false;
    };
  }, [deck, width]);

  useEffect(() => {
    if (!slide || !canvas.current) return;
    const sigma = blurAt(slide, HALL, 1, width, progress.current);
    canvas.current.style.filter = sigma > 0 ? `blur(${sigma.toFixed(2)}px)` : "";
  });

  useLayoutEffect(() => {
    if (reducedMotion.matches) return;
    const context = gsap.context(() => {
      gsap.timeline({
        scrollTrigger: {
          trigger: section.current,
          start: "top top",
          end: "+=220%",
          pin: true,
          scrub: 0.3,
          onUpdate: (self) => {
            progress.current = 1 + self.progress * (HALL.rows - 1);
            setRow(Math.round(progress.current));
            const target = canvas.current;
            const current = target && slideRef.current;
            if (current) {
              const sigma = blurAt(current, HALL, 1, target.clientWidth, progress.current);
              target.style.filter = sigma > 0 ? `blur(${sigma.toFixed(2)}px)` : "";
            }
          },
        },
      });
    }, section);
    return () => context.revert();
  }, []);

  const shares = slide ? rows(slide, HALL)[row - 1].shares : null;
  const needed = slide ? Math.ceil(sizeFor(slide, HALL, DISTANCES[row - 1], 1)) : 0;
  const smallest = slide ? Math.min(...slide.runs.map((run) => run.fontSize)) : 0;
  const readable = shares ? Math.round(shares.readable * 100) : 100;

  return (
    <section className="walk-story" id="walk" ref={section} aria-labelledby="walk-title">
      <div className="walk-grid">
        <div className="walk-text">
          <p className="eyebrow">The problem</p>
          <h2 id="walk-title" className="display">
            Slides are made at arm's length and read from row sixteen.
          </h2>
          <p className="lede">
            This is a real slide from the sample lecture in a 200-seat hall with a 3.6 m screen. Keep scrolling and you walk back
            through the rows. The blur and the numbers come from the same geometry the tool uses.
          </p>
          <div className="walk-meter">
            <div className="walk-row">
              <span className="walk-row-label">Row</span>
              <NumberFlow value={row} className="walk-row-number" />
              <span className="walk-row-distance">{metres(DISTANCES[row - 1])} from the screen</span>
            </div>
            <div className="walk-read">
              <NumberFlow value={readable} suffix="%" className="walk-read-number" />
              <span>of the text on this slide is readable from here.</span>
            </div>
            {shares && (
              <div className="meter-bar" aria-hidden="true">
                {(["readable", "marginal", "unreadable"] as const).map((kind) => (
                  <span key={kind} className={`segment ${kind}`} style={{ flexGrow: shares[kind] }} />
                ))}
              </div>
            )}
            <p className="walk-need">
              From this row, text needs about {needed} pt. The smallest label on the slide is {Number(smallest.toFixed(1))} pt.
            </p>
          </div>
        </div>
        <div className="walk-visual">
          <div className="walk-screen" ref={frame}>
            <canvas ref={canvas} role="img" aria-label="Sample lecture slide 3, a chart of running times, as seen from the current row" />
          </div>
          <ol className="walk-seats" aria-hidden="true">
            {DISTANCES.map((_, i) => (
              <li key={i} className={i + 1 === row ? "here" : i + 1 < row ? "passed" : ""} style={{ width: `${46 + (54 * i) / (HALL.rows - 1)}%` }} />
            ))}
          </ol>
        </div>
      </div>
    </section>
  );
}

const SLIDE_WIDTH = 960;
const SLIDE_HEIGHT = 540;

export function Numbers() {
  const back = DISTANCES.at(-1)!;
  const needed = Math.ceil(requiredFontSize(back, SLIDE_HEIGHT, screenHeight(HALL, SLIDE_WIDTH, SLIDE_HEIGHT)));
  const washed = Math.round(contrastRatio(1, 0, 0.15));
  const cards = [
    {
      value: <CountUp to={16} duration={1.4} />,
      unit: "arcminutes",
      text: "The smallest character height ANSI/HFES 100-2007 recommends for reading. Back Row checks every line of text against it from every row.",
    },
    {
      value: <CountUp to={needed} duration={1.6} />,
      unit: "point text",
      text: `The smallest text the back row of a 200-seat lecture hall can read on a 3.6 m screen, ${metres(back)} away, on a 16:9 slide.`,
    },
    {
      value: <CountUp from={washed} to={21} direction="down" duration={1.8} suffix=":1" />,
      unit: "contrast, down from 21:1",
      text: `Black on white drops from 21:1 to ${washed}:1 once room light adds 15% white to the screen, the level of a lit lecture hall.`,
    },
  ];
  return (
    <section className="numbers" aria-labelledby="numbers-title">
      <p className="eyebrow">Why it happens</p>
      <h2 id="numbers-title" className="display">
        Three numbers the slide template never mentions.
      </h2>
      <div className="numbers-grid">
        {cards.map((card) => (
          <SpotlightCard key={card.unit} className="number-card" spotlightColor="rgba(255, 178, 63, 0.28)" theme="dark" intensity={0.7}>
            <p className="number-value">{card.value}</p>
            <p className="number-unit">{card.unit}</p>
            <p className="number-text">{card.text}</p>
          </SpotlightCard>
        ))}
      </div>
    </section>
  );
}

const FEATURES = [
  {
    title: "Sit anywhere",
    text: "Pick a row and the slide is redrawn as it looks from there, blurred by distance and washed out by room light.",
  },
  {
    title: "See the fix",
    text: "Drag a line across the slide to compare it with every small run enlarged and every faint run darkened.",
  },
  {
    title: "Find a seat",
    text: "Enter a student's eyesight, such as 20/70, and get the furthest row that reads every slide, plus a printable seating note.",
  },
  {
    title: "Print it large",
    text: "Make a large-print copy of the deck's text, sized for that student's eyesight at reading distance.",
  },
];

export function Features() {
  return (
    <section className="features" aria-labelledby="features-title">
      <p className="eyebrow">What you get</p>
      <h2 id="features-title" className="display">
        One page, before the talk, with no upload.
      </h2>
      <div className="features-grid">
        {FEATURES.map((feature, i) => (
          <SpotlightCard key={feature.title} className="feature-card" spotlightColor="rgba(194, 42, 56, 0.3)" theme="dark" intensity={0.6}>
            <span className="feature-index" aria-hidden="true">
              {String(i + 1).padStart(2, "0")}
            </span>
            <h3>{feature.title}</h3>
            <p>{feature.text}</p>
          </SpotlightCard>
        ))}
      </div>
      <p className="features-foot">
        Share the room with a link, and keep using it offline once the page has loaded.
      </p>
    </section>
  );
}
