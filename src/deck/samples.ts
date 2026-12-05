import { useEffect, useState } from "react";
import { type Deck, fetchSample, openDeck } from "../pdf";

export interface Samples {
  original: Deck;
  fixed: Deck;
}

export function useSamples(): Samples | null {
  const [samples, setSamples] = useState<Samples | null>(null);
  useEffect(() => {
    let alive = true;
    void Promise.all(["lecture.pdf", "lecture-fixed.pdf"].map(async (file) => openDeck(await fetchSample(file), file))).then(
      ([original, fixed]) => alive && setSamples({ original, fixed }),
    );
    return () => {
      alive = false;
    };
  }, []);
  return samples;
}
