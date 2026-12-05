import { useEffect, useRef } from "react";
import { DEFAULT_AMBIENT } from "../contrast";
import type { Slide } from "../deck";
import { drawFix } from "../fix";
import type { Room } from "../geometry";
import { slideReport } from "../report";
import { type Deck, renderPage } from "../pdf";

interface SlideCanvasProps {
  deck: Deck;
  slide: Slide;
  width: number;
  room: Room;
  blur?: number;
  fix?: boolean;
  label: string;
}

const RESOLUTION = 2;

export function SlideCanvas({ deck, slide, width, room, blur = 0, fix = false, label }: SlideCanvasProps) {
  const before = useRef<HTMLCanvasElement>(null);
  const after = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    let alive = true;
    void renderPage(deck.doc, slide.number, (width * RESOLUTION) / window.devicePixelRatio).then((page) => {
      if (!alive) return;
      const targets = fix ? [before.current, after.current] : [before.current];
      for (const target of targets) {
        if (!target) continue;
        target.width = page.width;
        target.height = page.height;
        target.getContext("2d")!.drawImage(page, 0, 0);
      }
      if (fix && after.current) drawFix(after.current, slide, slideReport(slide, room, DEFAULT_AMBIENT), DEFAULT_AMBIENT);
    });
    return () => {
      alive = false;
    };
  }, [deck, slide, width, room, fix]);

  const filter = blur > 0 ? `blur(${blur.toFixed(2)}px)` : undefined;
  return (
    <div className={`deck-screen${fix ? " split" : ""}`} style={{ width }} role="img" aria-label={label}>
      <canvas ref={before} style={{ filter }} />
      {fix && (
        <>
          <canvas ref={after} className="after" />
          <div className="split-line" aria-hidden="true">
            <span>Before</span>
            <span>After</span>
          </div>
        </>
      )}
    </div>
  );
}
