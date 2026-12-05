import "../styles.css";
import "./deck.css";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { Deck } from "./Deck";

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <Deck />
  </StrictMode>,
);
