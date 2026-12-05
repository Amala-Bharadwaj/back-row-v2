import { Tool } from "../tool/Tool";
import { Wordmark } from "./Wordmark";

export function App() {
  return (
    <>
      <a className="skip" href="#tool">
        Skip to the tool
      </a>
      <header className="topbar">
        <Wordmark />
        <p className="topbar-tag">See your slides from every seat. Your PDF never leaves this browser.</p>
      </header>
      <main className="house" id="tool" tabIndex={-1}>
        <h1 className="visually-hidden">Back Row</h1>
        <Tool />
      </main>
      <footer className="colophon">
        <p>
          Use the arrow keys to change slide and Esc to leave the seat view. Text counts as readable at 16 arcminutes, the minimum
          character height in ANSI/HFES 100-2007, and contrast is the WCAG 2.2 ratio with room light added.
        </p>
        <p>
          Built with pdf.js. Sliders, cards and sparks are adapted from React Bits.
        </p>
      </footer>
    </>
  );
}
