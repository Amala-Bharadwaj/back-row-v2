import type { CSSProperties } from "react";
import { createPortal } from "react-dom";
import type { TextRun } from "../deck";
import { lines } from "../fix";
import { type Room, rowDistances } from "../geometry";
import { handoutSize, seatFit, sizeFor } from "../report";
import { PRESETS } from "../rooms";
import type { Deck } from "../pdf";
import { backDistance, metres, pt, slideTitle } from "./format";

interface NoteProps {
  kind: "note" | "handout" | null;
  deck: Deck | null;
  room: Room;
  preset: string;
  acuity: string;
  mar: number;
}

function SeatingNote({ deck, room, preset, acuity, mar }: Omit<NoteProps, "kind"> & { deck: Deck }) {
  const fit = seatFit(deck.slides, room, mar);
  const named = PRESETS.find((p) => p.id === preset);
  const seatRow = Math.max(1, fit.row);
  const seatDistance = rowDistances(room)[seatRow - 1];
  return (
    <>
      <h1>Seating note</h1>
      <p>
        Prepared with Back Row on {new Date().toLocaleDateString(undefined, { dateStyle: "long" })} for {deck.name}.
      </p>
      <p>Student's visual acuity: {acuity}.</p>
      <p>
        Room: {named ? named.label : "custom room"}. The screen is {metres(room.screenWidth)} wide and the rows run from{" "}
        {metres(room.firstRow)} to {metres(backDistance(room))} from it.
      </p>
      <p className="recommendation">
        {fit.row
          ? `Recommended seat: row ${fit.row} or closer, ${metres(seatDistance)} from the screen. From there the student can read all of the text on every slide.`
          : "No seat in this room lets the student read every slide. The slides marked below need larger text, or a large-print copy."}
      </p>
      <table>
        <thead>
          <tr>
            <th>Slide</th>
            <th>Readable up to</th>
            <th>Smallest text</th>
            <th>Needed from row {seatRow}</th>
          </tr>
        </thead>
        <tbody>
          {fit.reach.map(({ slide, lastRow }) => {
            const smallest = Math.min(...slide.runs.map((run) => run.fontSize));
            const needed = sizeFor(slide, room, seatDistance, mar);
            return (
              <tr key={slide.number}>
                <td>
                  {slide.number}. {slideTitle(slide)}
                </td>
                <td>{lastRow === room.rows ? "Every row" : lastRow ? `Row ${lastRow}` : "No row"}</td>
                <td>{pt(smallest)}</td>
                <td>{smallest >= needed ? "Readable" : `${Math.ceil(needed)} pt`}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
      <p className="small">
        Back Row counts text as readable when it covers at least 16 arcminutes for a viewer with 20/20 vision, and scales that by
        the student's acuity, so {Number((16 * mar).toFixed(1))} arcminutes at {acuity}. This is a model of the room, not a
        vision assessment.
      </p>
    </>
  );
}

function Handout({ deck, acuity, mar }: { deck: Deck; acuity: string; mar: number }) {
  const size = handoutSize(mar);
  return (
    <>
      <h1>Large-print copy of {deck.name}</h1>
      <p className="small">
        Set in {size} pt for a reader with {acuity} vision at a normal reading distance of 40 cm. The text is taken from the PDF,
        so pictures, charts drawn as images and diagrams are not included, and the line order may differ from the slide.
      </p>
      {deck.slides.map((slide) => {
        const bands: string[][] = [];
        let previous: TextRun | null = null;
        for (const group of lines(slide)) {
          const first = group[0];
          const sameBand = previous && Math.abs(first.origin.y - previous.origin.y) * slide.height < 0.3 * first.fontSize;
          const text = group.map((run) => run.text).join(" ");
          if (sameBand) bands.at(-1)!.push(text);
          else bands.push([text]);
          previous = first;
        }
        return (
          <section key={slide.number}>
            <h2>Slide {slide.number}</h2>
            {bands.length ? (
              bands.map((cells, i) => (
                <p className="line" key={i}>
                  {cells.map((cell, j) => (
                    <span key={j}>{cell}</span>
                  ))}
                </p>
              ))
            ) : (
              <p className="line">This slide has no text. Pictures of text are not included.</p>
            )}
          </section>
        );
      })}
    </>
  );
}

export function Note({ kind, deck, ...rest }: NoteProps) {
  const size = handoutSize(rest.mar);
  return createPortal(
    <section
      className={kind === "handout" ? "note handout" : "note"}
      style={{ "--print-size": `${size}pt` } as CSSProperties}
      aria-hidden="true"
    >
      {deck && kind === "note" && <SeatingNote deck={deck} {...rest} />}
      {deck && kind === "handout" && <Handout deck={deck} acuity={rest.acuity} mar={rest.mar} />}
    </section>,
    document.body,
  );
}
