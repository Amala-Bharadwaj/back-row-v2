import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { useSamples } from "./samples";
import { Does, Finder, Fix, How, Opening, Problem, Try, Walk, Why } from "./Slides";

const SLIDES = [Opening, Problem, Why, Does, Walk, Finder, Fix, How, Try];
const WIDTH = 1920;
const HEIGHT = 1080;

function fromHash(): number {
  const n = Number(location.hash.slice(1));
  return Number.isInteger(n) && n >= 1 && n <= SLIDES.length ? n - 1 : 0;
}

export function Deck() {
  const samples = useSamples();
  const [index, setIndex] = useState(fromHash);
  const [scale, setScale] = useState(1);
  const root = useRef<HTMLDivElement>(null);

  const go = useCallback((next: number) => setIndex(Math.max(0, Math.min(SLIDES.length - 1, next))), []);

  useLayoutEffect(() => {
    const fit = () => setScale(Math.min(innerWidth / WIDTH, innerHeight / HEIGHT));
    fit();
    addEventListener("resize", fit);
    return () => removeEventListener("resize", fit);
  }, []);

  useEffect(() => {
    history.replaceState(null, "", `#${index + 1}`);
  }, [index]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.metaKey || event.ctrlKey || event.altKey) return;
      if (["ArrowRight", "ArrowDown", "PageDown", " ", "Enter"].includes(event.key)) go(index + 1);
      else if (["ArrowLeft", "ArrowUp", "PageUp", "Backspace"].includes(event.key)) go(index - 1);
      else if (event.key === "Home") go(0);
      else if (event.key === "End") go(SLIDES.length - 1);
      else if (event.key === "f" || event.key === "F") {
        if (document.fullscreenElement) void document.exitFullscreen();
        else void root.current?.requestFullscreen();
      } else return;
      event.preventDefault();
    };
    const onHash = () => setIndex(fromHash());
    addEventListener("keydown", onKey);
    addEventListener("hashchange", onHash);
    return () => {
      removeEventListener("keydown", onKey);
      removeEventListener("hashchange", onHash);
    };
  }, [index, go]);

  const Current = SLIDES[index];
  return (
    <div
      className="deck"
      ref={root}
      onClick={(event) => {
        if ((event.target as HTMLElement).closest("a, button")) return;
        go(event.clientX < innerWidth * 0.25 ? index - 1 : index + 1);
      }}
    >
      <div
        className="deck-stage"
        style={{ width: WIDTH, height: HEIGHT, transform: `translate(-50%, -50%) scale(${scale})` }}
        aria-roledescription="slide"
        aria-label={`Slide ${index + 1} of ${SLIDES.length}`}
      >
        <div className="deck-slide" key={index}>
          <Current samples={samples} />
        </div>
        <div className="deck-progress" aria-hidden="true">
          <span style={{ width: `${((index + 1) / SLIDES.length) * 100}%` }} />
        </div>
        <p className="deck-counter">
          {index + 1} / {SLIDES.length}
        </p>
        <p className="deck-brand" aria-hidden="true">
          Back Row
        </p>
      </div>
      <p className="visually-hidden" aria-live="polite">
        Slide {index + 1} of {SLIDES.length}
      </p>
    </div>
  );
}
