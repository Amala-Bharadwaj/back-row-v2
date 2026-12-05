import { gsap } from "gsap";
import { useLayoutEffect, useRef, useState } from "react";
import BlurText from "../components/bits/BlurText";
import ClickSpark from "../components/bits/ClickSpark";
import GradualBlur from "../components/bits/GradualBlur";
import LightRays from "../components/bits/LightRays";
import Noise from "../components/bits/Noise";
import { CrowdCanvas } from "../components/skiper/CrowdCanvas";
import { rowDistances } from "../geometry";
import { PRESETS } from "../rooms";
import { metres, reducedMotion } from "../tool/format";

const HALL = PRESETS[1];
const DISTANCES = rowDistances(HALL);

export function Hero({ onSample, onFile }: { onSample: () => void; onFile: (file: File) => void }) {
  const root = useRef<HTMLElement>(null);
  const [row, setRow] = useState(1);
  const small = typeof window !== "undefined" && window.matchMedia("(max-width: 700px)").matches;

  useLayoutEffect(() => {
    if (reducedMotion.matches) return;
    const context = gsap.context(() => {
      gsap
        .timeline({
          scrollTrigger: {
            trigger: root.current,
            start: "top top",
            end: "bottom top",
            scrub: 0.4,
            onUpdate: (self) => setRow(1 + Math.round(self.progress * (HALL.rows - 1))),
          },
        })
        .to(".hero-screen", { scale: 0.62, yPercent: 8, ease: "none" }, 0)
        .to(".hero-headline", { filter: "blur(10px)", ease: "none" }, 0)
        .to(".hero-copy", { opacity: 0, y: -40, ease: "none" }, 0)
        .to(".hero-crowd", { yPercent: -18, scale: 1.15, ease: "none" }, 0);
    }, root);
    return () => context.revert();
  }, []);

  return (
    <header className="hero" ref={root}>
      <div className="hero-rays" aria-hidden="true">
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
          followMouse
          mouseInfluence={0.06}
          noiseAmount={0.05}
          distortion={0.03}
          maxDevicePixelRatio={small ? 1 : 1.5}
        />
      </div>
      <Noise opacity={0.09} fps={small ? 0 : 12} blendMode="overlay" dust={0.2} scratches={0.1} className="hero-noise" />

      <nav className="topbar" aria-label="Site">
        <a className="wordmark" href="#top" aria-label="Back Row, top of page">
          <svg viewBox="0 0 40 28" aria-hidden="true">
            <rect x="9" y="1" width="22" height="12" rx="1.5" fill="currentColor" />
            <rect x="6" y="17" width="28" height="3.5" rx="1.75" fill="var(--color-tungsten)" />
            <rect x="2" y="23.5" width="36" height="3.5" rx="1.75" fill="var(--color-velvet-bright)" />
          </svg>
          Back Row
        </a>
        <div className="topbar-links">
          <a href="#walk">The problem</a>
          <a href="#how">How it works</a>
          <a href="#tool" className="topbar-cta">
            Open the tool
          </a>
        </div>
      </nav>

      <div className="hero-stage" id="top">
        <div className="hero-screen">
          <BlurText
            as="h1"
            text="Can the back row read your slides?"
            className="hero-headline"
            animateBy="words"
            effect="blur"
            trigger="load"
            delay={120}
            stepDuration={0.5}
            blur={14}
          />
          <p className="hero-row" aria-hidden="true">
            Seen from row {row}, {metres(DISTANCES[row - 1])} away
          </p>
        </div>

        <div className="hero-copy">
          <p className="hero-sub">
            Upload a slide deck, pick the room, and see every slide from every seat. Back Row tells you which text to make bigger or
            darker before the talk, and your PDF never leaves this browser.
          </p>
          <div className="hero-actions">
            <ClickSpark className="spark" sparkColor={["#ffb23f", "#ffe7bd", "#c22a38"]} sparkCount={12} sparkRadius={34} glow={0.6}>
              <button type="button" className="button primary big" onClick={onSample}>
                Try the sample lecture
              </button>
            </ClickSpark>
            <label className="button ghost big" htmlFor="hero-file">
              Check your own slides
            </label>
            <input
              id="hero-file"
              type="file"
              accept="application/pdf,.pdf"
              className="visually-hidden"
              onChange={(event) => {
                const file = event.target.files?.[0];
                if (file) onFile(file);
              }}
            />
          </div>
        </div>
      </div>

      <CrowdCanvas src={`${import.meta.env.BASE_URL}peeps.png`} fill="#0b0405" rim="#ffcf87" className="hero-crowd" />
      <GradualBlur position="bottom" target="parent" height="6rem" strength={1.5} layers={5} zIndex={3} />
      <p className="scroll-cue" aria-hidden="true">
        Scroll to walk back through the rows
      </p>
    </header>
  );
}
