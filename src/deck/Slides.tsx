import NumberFlow from "@number-flow/react";
import { gsap } from "gsap";
import { type ReactNode, useEffect, useRef, useState } from "react";
import BlurText from "../components/bits/BlurText";
import CountUp from "../components/bits/CountUp";
import LightRays from "../components/bits/LightRays";
import Noise from "../components/bits/Noise";
import SpotlightCard from "../components/bits/SpotlightCard";
import { CrowdCanvas } from "../components/skiper/CrowdCanvas";
import { DEFAULT_AMBIENT, MIN_CONTRAST, contrastRatio } from "../contrast";
import { fixSize, fixedSlide } from "../fix";
import { parseAcuity, requiredFontSize, rowDistances, screenHeight } from "../geometry";
import { rows, seatFit, sizeFor, slideReport } from "../report";
import { PRESETS } from "../rooms";
import { blurAt, metres, percent, reducedMotion } from "../tool/format";
import type { Samples } from "./samples";
import { SlideCanvas } from "./SlideCanvas";

const HALL = PRESETS[1];
const DISTANCES = rowDistances(HALL);
const BACK = HALL.rows;
const CHART = 3;
const TOOL_URL = import.meta.env.BASE_URL;

export interface SlideProps {
  samples: Samples | null;
}

function Beam({ children }: { children: ReactNode }) {
  return (
    <div className="slide slide-beam">
      <div className="beam-rays" aria-hidden="true">
        <LightRays
          raysOrigin="bottom-center"
          raysColor="#ffd9a0"
          raysSpeed={0.5}
          lightSpread={0.48}
          rayLength={3.2}
          rayDensity={1.3}
          raySharpness={0.55}
          intensity={1.7}
          haze={0.3}
          glow={0.9}
          fadeDistance={1.4}
          saturation={1.25}
          atmosphere={0.12}
          followMouse={false}
          noiseAmount={0.05}
          distortion={0.03}
          maxDevicePixelRatio={1.5}
        />
      </div>
      <Noise opacity={0.08} fps={12} blendMode="overlay" dust={0.2} scratches={0.1} />
      {children}
      <CrowdCanvas src={`${import.meta.env.BASE_URL}peeps.png`} fill="#0b0405" rim="#ffcf87" className="beam-crowd" />
    </div>
  );
}

function Heading({ eyebrow, children }: { eyebrow: string; children: ReactNode }) {
  return (
    <header className="slide-head">
      <p className="eyebrow">{eyebrow}</p>
      <h2 className="slide-title">{children}</h2>
    </header>
  );
}

export function Opening() {
  return (
    <Beam>
      <div className="beam-stage">
        <div className="projected">
          <BlurText
            as="h1"
            text="Can the back row read your slides?"
            className="projected-headline"
            animateBy="words"
            effect="blur"
            trigger="load"
            delay={140}
            stepDuration={0.55}
            blur={16}
          />
        </div>
        <p className="beam-sub">Back Row checks every line of a slide deck against every seat in the room, before the talk.</p>
      </div>
    </Beam>
  );
}

export function Problem({ samples }: SlideProps) {
  const slide = samples?.original.slides[CHART - 1];
  const shares = slide ? rows(slide, HALL) : null;
  const width = 760;
  return (
    <div className="slide">
      <Heading eyebrow="The problem">Slides are made at arm's length and read from row {BACK}.</Heading>
      <div className="pair">
        {[1, BACK].map((row) => (
          <figure key={row}>
            {samples && slide ? (
              <SlideCanvas
                deck={samples.original}
                slide={slide}
                width={width}
                room={HALL}
                blur={blurAt(slide, HALL, 1, width, row)}
                label={`Slide ${CHART} of the sample lecture as seen from row ${row}`}
              />
            ) : (
              <div className="deck-screen placeholder" style={{ width }} />
            )}
            <figcaption>
              <span className="pair-row">
                Row {row}, {metres(DISTANCES[row - 1])}
              </span>
              {shares && <span className="pair-share">{percent(shares[row - 1].shares!.readable)} of the text is readable</span>}
            </figcaption>
          </figure>
        ))}
      </div>
      <p className="slide-note">
        The same chart from the sample lecture, in a 200-seat hall with a {metres(HALL.screenWidth)} screen. The blur is the one the
        tool draws for that row.
      </p>
    </div>
  );
}

export function Why() {
  const back = DISTANCES.at(-1)!;
  const needed = Math.ceil(requiredFontSize(back, 540, screenHeight(HALL, 960, 540)));
  const washed = Math.round(contrastRatio(1, 0, DEFAULT_AMBIENT));
  const cards = [
    {
      value: <CountUp to={16} duration={1.4} />,
      unit: "arcminutes",
      text: "The smallest character height ANSI/HFES 100-2007 recommends for reading. Text below it is borderline, and below 10 it is unreadable.",
    },
    {
      value: <CountUp to={needed} duration={1.6} />,
      unit: "point text",
      text: `The smallest text the back row of this hall can read on a 16:9 slide, ${metres(back)} from a ${metres(HALL.screenWidth)} screen.`,
    },
    {
      value: <CountUp from={washed} to={21} direction="down" duration={1.8} suffix=":1" />,
      unit: "contrast, down from 21:1",
      text: `Black on white drops from 21:1 to ${washed}:1 once room light adds 15% white to the screen. Back Row flags any text under ${MIN_CONTRAST}:1.`,
    },
  ];
  return (
    <div className="slide">
      <Heading eyebrow="Why it happens">Three numbers the slide template never mentions.</Heading>
      <div className="cards three">
        {cards.map((card) => (
          <SpotlightCard key={card.unit} className="number-card" spotlightColor="rgba(255, 178, 63, 0.28)" theme="dark" intensity={0.7}>
            <p className="number-value">{card.value}</p>
            <p className="number-unit">{card.unit}</p>
            <p className="number-text">{card.text}</p>
          </SpotlightCard>
        ))}
      </div>
    </div>
  );
}

const FEATURES = [
  ["Sit anywhere", "Pick a row and the slide is redrawn as it looks from there, blurred by distance and washed out by room light."],
  ["Who can read it", "Every row gets a bar showing how much of the slide's text is readable, borderline or unreadable from there."],
  ["Fix list", "For every slide, the smallest text, the size the back row needs, and which text loses contrast with the lights on."],
  ["Find a seat", "Enter a student's eyesight to get the furthest row that reads every slide, a seating note and a large-print copy."],
];

export function Does() {
  return (
    <div className="slide">
      <Heading eyebrow="What Back Row does">Upload a deck, pick the room, see every seat.</Heading>
      <div className="cards four">
        {FEATURES.map(([title, text], i) => (
          <SpotlightCard key={title} className="feature-card" spotlightColor="rgba(194, 42, 56, 0.3)" theme="dark" intensity={0.6}>
            <span className="feature-index" aria-hidden="true">
              {String(i + 1).padStart(2, "0")}
            </span>
            <h3>{title}</h3>
            <p>{text}</p>
          </SpotlightCard>
        ))}
      </div>
      <p className="slide-note">
        It runs entirely in the browser, so the PDF is never uploaded. A link shares the room, and the page keeps working offline.
      </p>
    </div>
  );
}

export function Walk({ samples }: SlideProps) {
  const slide = samples?.original.slides[CHART - 1];
  const width = 1040;
  const [position, setPosition] = useState(reducedMotion.matches ? BACK : 1);
  const tween = useRef<gsap.core.Tween | null>(null);

  useEffect(() => {
    if (reducedMotion.matches || !slide) return;
    const state = { position: 1 };
    tween.current = gsap.to(state, {
      position: BACK,
      duration: 7,
      delay: 0.8,
      ease: "power1.inOut",
      repeat: -1,
      repeatDelay: 2.5,
      onUpdate: () => setPosition(state.position),
    });
    return () => {
      tween.current?.kill();
    };
  }, [slide]);

  const row = Math.round(position);
  const shares = slide ? rows(slide, HALL)[row - 1].shares : null;
  const needed = slide ? Math.ceil(sizeFor(slide, HALL, DISTANCES[row - 1], 1)) : 0;
  const smallest = slide ? Math.min(...slide.runs.map((run) => run.fontSize)) : 0;

  return (
    <div className="slide walk-slide">
      <div className="walk-left">
        <p className="eyebrow">The proof</p>
        <h2 className="slide-title small">Walk back through the hall.</h2>
        <div className="walk-row">
          <span className="walk-row-label">Row</span>
          <NumberFlow value={row} className="walk-row-number" />
        </div>
        <p className="walk-row-distance">{metres(DISTANCES[row - 1])} from the screen</p>
        <div className="walk-read">
          <NumberFlow value={shares ? Math.round(shares.readable * 100) : 100} suffix="%" className="walk-read-number" />
          <span>of the text is readable from here.</span>
        </div>
        {shares && (
          <div className="meter-bar" aria-hidden="true">
            {(["readable", "marginal", "unreadable"] as const).map((kind) => (
              <span key={kind} className={`segment ${kind}`} style={{ flexGrow: shares[kind] }} />
            ))}
          </div>
        )}
        <p className="walk-need">
          Text needs about {needed} pt from this row. The smallest label on the slide is {Number(smallest.toFixed(1))} pt.
        </p>
      </div>
      <div className="walk-right">
        {samples && slide ? (
          <SlideCanvas
            deck={samples.original}
            slide={slide}
            width={width}
            room={HALL}
            blur={blurAt(slide, HALL, 1, width, position)}
            label={`Slide ${CHART} of the sample lecture as seen from row ${row}`}
          />
        ) : (
          <div className="deck-screen placeholder" style={{ width }} />
        )}
        <ol className="walk-seats" aria-hidden="true">
          {DISTANCES.map((_, i) => (
            <li key={i} className={i + 1 === row ? "here" : i + 1 < row ? "passed" : ""} style={{ width: `${46 + (54 * i) / (BACK - 1)}%` }} />
          ))}
        </ol>
      </div>
    </div>
  );
}

const EYES = ["20/20", "20/40", "20/70"];

export function Finder({ samples }: SlideProps) {
  const cases = samples
    ? [
        ["The sample lecture", samples.original],
        ["The same lecture, fixed", samples.fixed],
      ] as const
    : [];
  return (
    <div className="slide">
      <Heading eyebrow="Low vision">The furthest seat that reads every slide.</Heading>
      <div className="finder-grid">
        {cases.map(([title, deck]) => (
          <section key={title} className="finder-deck">
            <h3>{title}</h3>
            <div className="finder-tickets">
              {EYES.map((eyes) => {
                const row = seatFit(deck.slides, HALL, parseAcuity(eyes)!).row;
                return (
                  <div key={eyes} className={`seat-ticket${row ? "" : " none"}`}>
                    <div className="seat-ticket-stub">
                      <span>Row</span>
                      <span className="seat-ticket-number">{row || "None"}</span>
                    </div>
                    <p className="finder-result">
                      {row
                        ? `At ${eyes}, every slide is readable from row ${row} or closer.`
                        : `At ${eyes}, no seat in the hall reads every slide.`}
                    </p>
                  </div>
                );
              })}
            </div>
          </section>
        ))}
      </div>
      <p className="slide-note">
        The 16 arcminute line scales with the viewer's eyesight. For each student, Back Row prints a seating note and a large-print
        copy of the deck's text.
      </p>
    </div>
  );
}

export function Fix({ samples }: SlideProps) {
  const slide = samples?.original.slides[CHART - 1];
  const report = slide ? slideReport(slide, HALL, DEFAULT_AMBIENT) : null;
  const before = slide ? rows(slide, HALL).at(-1)!.shares!.readable : 0;
  const after = slide && report ? rows(fixedSlide(slide, report), HALL).at(-1)!.shares!.readable : 0;
  const width = 1080;
  return (
    <div className="slide fix-slide">
      <Heading eyebrow="Show the fix">See the repaired slide before you edit it.</Heading>
      <div className="fix-body">
        {samples && slide ? (
          <SlideCanvas deck={samples.original} slide={slide} width={width} room={HALL} fix label="The chart slide before and after the fix list" />
        ) : (
          <div className="deck-screen placeholder" style={{ width }} />
        )}
        {report && (
          <ul className="fix-facts">
            <li>
              <strong>{report.tooSmall.length}</strong> text runs enlarged to {fixSize(report)} pt.
            </li>
            <li>
              <strong>{report.lowContrast.length}</strong> runs recoloured to pass {MIN_CONTRAST}:1 with the lights on.
            </li>
            <li>
              From row {BACK}, <strong>{percent(before)}</strong> readable before and <strong>{percent(after)}</strong> after.
            </li>
            <li>Lines that no longer fit are outlined, so you know where to rearrange.</li>
          </ul>
        )}
      </div>
    </div>
  );
}

export function How() {
  return (
    <div className="slide">
      <Heading eyebrow="How it works">Geometry, not guesswork.</Heading>
      <div className="how-grid">
        <svg className="how-diagram" viewBox="0 0 760 360" aria-label="A viewer at distance d sees text of height h on the screen under the angle theta">
          <defs>
            <linearGradient id="cone" x1="0" x2="1">
              <stop offset="0" stopColor="#ffb23f" stopOpacity="0.05" />
              <stop offset="1" stopColor="#ffb23f" stopOpacity="0.35" />
            </linearGradient>
          </defs>
          <path d="M90 190 L660 120 L660 260 Z" fill="url(#cone)" />
          <line x1="90" y1="190" x2="660" y2="120" stroke="#ffb23f" strokeWidth="3" />
          <line x1="90" y1="190" x2="660" y2="260" stroke="#ffb23f" strokeWidth="3" />
          <rect x="660" y="40" width="22" height="300" rx="4" fill="#f7f0e1" />
          <line x1="700" y1="120" x2="700" y2="260" stroke="#c22a38" strokeWidth="4" />
          <text x="714" y="198" fill="#f7f0e1" fontSize="30" fontWeight="700">h</text>
          <circle cx="90" cy="190" r="16" fill="#f7f0e1" />
          <path d="M190 177.7 A 100 100 0 0 1 190 202.3" stroke="#f7f0e1" strokeWidth="3" fill="none" />
          <text x="204" y="201" fill="#f7f0e1" fontSize="30" fontWeight="700">θ</text>
          <line x1="90" y1="320" x2="660" y2="320" stroke="#d9cbb6" strokeWidth="2" strokeDasharray="8 8" />
          <text x="360" y="350" fill="#d9cbb6" fontSize="26" textAnchor="middle">d, the row's distance</text>
        </svg>
        <ol className="how-steps">
          <li>
            <span>Size on the screen</span>h = font size ÷ page height × screen height
          </li>
          <li>
            <span>Angle at the seat</span>θ = 2 · atan(h ÷ 2d)
          </li>
          <li>
            <span>Readable</span>16′ or more, borderline from 10′ to 16′, unreadable below 10′
          </li>
          <li>
            <span>Contrast with room light</span>(L₁ + A + 0.05) ÷ (L₂ + A + 0.05), flagged under {MIN_CONTRAST}:1
          </li>
        </ol>
      </div>
      <p className="slide-note">pdf.js reads each text run's size and colour in the browser. The seat view blur is an illustration, not a model of anyone's eyes.</p>
    </div>
  );
}

export function Try() {
  return (
    <Beam>
      <div className="beam-stage">
        <div className="projected">
          <h2 className="projected-headline">Now check your own deck.</h2>
        </div>
        <p className="beam-sub">Open Back Row, drop in a PDF, pick the room and walk to the back row.</p>
        <a className="button primary big" href={TOOL_URL}>
          Open Back Row
        </a>
      </div>
    </Beam>
  );
}
