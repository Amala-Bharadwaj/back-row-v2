import { useRef } from "react";
import BlurText from "../components/bits/BlurText";
import { Tool, type ToolHandle } from "../tool/Tool";
import { reducedMotion } from "../tool/format";
import { Hero } from "./Hero";
import { Features, Numbers, Walk } from "./Story";

export function App() {
  const tool = useRef<ToolHandle>(null);
  const goToTool = () =>
    document.getElementById("tool")?.scrollIntoView({ behavior: reducedMotion.matches ? "auto" : "smooth", block: "start" });

  return (
    <>
      <a className="skip" href="#tool">
        Skip to the tool
      </a>
      <Hero
        onSample={() => {
          tool.current?.openSample();
          goToTool();
        }}
        onFile={(file) => {
          tool.current?.openFile(file);
          goToTool();
        }}
      />
      <main id="main">
        <div className="night">
          <Walk />
          <Numbers />
          <Features />
        </div>
        <div className="dawn" aria-hidden="true" />
        <section className="house" id="tool" aria-labelledby="tool-title" tabIndex={-1}>
          <div className="house-head">
            <p className="eyebrow">House lights up</p>
            <BlurText
              as="h2"
              text="Now check your own deck."
              className="display tool-title"
              animateBy="words"
              effect="blur"
              trigger="view"
              stepDuration={0.4}
            />
            <p className="lede">
              The sample lecture is loaded. Drop in your own PDF, set the room, and walk to the back row. Use the arrow keys to change
              slide and Esc to leave the seat view.
            </p>
          </div>
          <Tool ref={tool} />
        </section>
      </main>
      <footer className="colophon" id="how">
        <div className="colophon-grid">
          <div>
            <h2 className="display small">How it works</h2>
            <p>
              Each text run's font size is read from the PDF and scaled to the projected screen: height on screen = font size ÷ page
              height × screen height. From a row <var>d</var> metres away that height <var>h</var> covers an angle θ = 2·atan(
              <var>h</var> ÷ 2<var>d</var>). Text is readable at 16 arcminutes or more, the minimum character height in ANSI/HFES
              100-2007, borderline from 10 to 16, and unreadable below 10. Font size is the full em height, so this slightly flatters
              small text.
            </p>
            <p>
              Contrast is the WCAG ratio between the text colour and the background sampled from the rendered slide, with room light
              added to both luminances: (L<sub>1</sub> + A + 0.05) ÷ (L<sub>2</sub> + A + 0.05). Text under 4.5:1 is flagged. The seat
              view adds the same light and a blur sized so that 16-arcminute text stays just legible. It is an illustration, not a
              simulation of anyone's eyes.
            </p>
          </div>
          <div className="credits">
            <h2 className="display small">Credits</h2>
            <p>pdf.js by Mozilla reads and draws the PDFs, entirely in this browser.</p>
            <p>
              The crowd is adapted from the Crowd Canvas component by Skiper UI, drawn with Open Peeps by Pablo Stanley. Light rays,
              text effects, cards and sliders are adapted from React Bits.
            </p>
            <p>Thresholds come from ANSI/HFES 100-2007, and the contrast formula from WCAG 2.2.</p>
          </div>
        </div>
      </footer>
    </>
  );
}
