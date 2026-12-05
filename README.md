# Back Row

See your slides from every seat. Upload a slide deck as a PDF, pick the room, and Back Row shows which rows can read each slide, what the slide looks like from any seat, and exactly which text to make bigger or darker.

**Live demo:** https://amala-bharadwaj.github.io/back-row/

![Seating chart and fix outlines for a sample lecture deck](docs/landing.png)

## Why

Slides are designed on a laptop half a metre from your eyes, then projected in a room where the back row is fifteen or twenty metres away. Chart labels that look fine on the laptop are a grey smear from row 12, and grey text that reads well on a laptop screen washes out once the room lights hit the projector screen. You cannot check any of this without standing in the room, and the usual advice is a single rule of thumb ("use 24 pt"), which ignores how big the screen is and how deep the room is.

Back Row turns the room's geometry into a per-row answer, so a student presenter or TA can fix the deck before the talk instead of discovering the problem during it.

## What it shows

1. **Seating chart.** Each row is a bar split into the share of the slide's text (by character count) that is readable, borderline or unreadable from that row. Switch between the current slide and the worst slide in the deck. Colours are blue, amber and rust, each segment also has its own hatch pattern, and every row has a percentage and a ✓, ! or ✕ mark, so nothing relies on colour alone.
2. **Seat view.** Select a row and the slide is redrawn as seen from there: blurred in proportion to distance and washed out by room light.
3. **Fix list.** For every slide: the smallest text run, the minimum font size the back row of this room needs, how many runs fall short, and which text drops below 4.5:1 contrast once room light is added. The problem text is outlined on the slide.

![Slide 3 seen from the back row of the lecture hall](docs/seat-view.png)

The sample deck (`public/samples/lecture.pdf`) opens automatically. It includes a chart with 8 pt tick labels, light grey takeaways on white, and dark grey text on a black slide. `lecture-fixed.pdf` is the same lecture after applying the fix list; every slide passes in the lecture hall.

![The fixed deck in the lecture hall](docs/fixed-deck.png)

## Run locally

```sh
npm install
npm run dev        # http://localhost:5173/back-row/, pitch slides at /back-row/deck.html
npm test           # geometry, contrast and sample-deck tests
npm run build      # static site in dist/
```

The sample decks are generated with matplotlib: `python scripts/make_sample_deck.py`.

Everything runs in the browser. The PDF is never uploaded anywhere.

`deck.html` is the slide deck used in the demo video and the live pitch. It runs on the same sample lecture and the same code as the tool. Use the arrow keys, space or a click to advance, and F for fullscreen.

## How it works

**Text height.** pdf.js reads every text run on the page with its transform matrix. The font size is the length of the transform's vertical axis, in PDF points. The size used is the full em height of the font, not the cap height or x-height, so this is a proxy for character height that slightly flatters small text.

**Size on the screen.** The projected image has the room's screen width and the page's aspect ratio, so

```
screen height = screen width × page height ÷ page width
h = font size ÷ page height × screen height
```

**Visual angle.** For a row at distance `d` from the screen,

```
θ = 2 · atan(h ÷ 2d)        (converted to arcminutes)
```

Row distances are `first row + i × row spacing`.

**Thresholds.** ANSI/HFES 100-2007, *Human Factors Engineering of Computer Workstations*, recommends character heights of 16 to 24 arcminutes for reading tasks, with 16 as the minimum. Back Row uses:

| θ | Label |
|---|---|
| ≥ 16′ | readable |
| 10′ to 16′ | borderline |
| < 10′ | unreadable |

**Required font size.** Inverting the formula for θ = 16′ at the back row gives the minimum height on screen, which is converted back to points for this deck's page size:

```
h_min = 2d · tan(16′ ÷ 2)
size_min = h_min ÷ screen height × page height
```

For the lecture hall preset (3.6 m wide screen, back row at 18.5 m) and a 16:9 slide of 960 × 540 pt, that is 22.96 pt, reported as 23 pt.

**Contrast.** The slide is rendered to a canvas. For each text run, the background is the most common luminance inside its bounding box and the text colour is the pixel that contrasts most with that background. Contrast is the WCAG 2 ratio with room light `A` (a fraction of white luminance, default 0.15) added to both luminances:

```
ratio = (L_light + A + 0.05) ÷ (L_dark + A + 0.05)
```

With `A = 0` this is exactly the WCAG ratio. Text below 4.5:1 is flagged. Black on white, for example, drops from 21:1 to 6:1 at `A = 0.15`.

**Seat view.** Room light is applied to the rendered slide in linear light, `(c + A) ÷ (1 + A)` per channel, which keeps white at white and lifts black to grey. The slide is then blurred with a Gaussian whose standard deviation is 0.15 times the on-screen height of a 16-arcminute character at that row, so it grows linearly with distance: text at the threshold stays just legible and smaller text smears. This is a visual aid, not a model of anyone's eyesight.

**Room presets.**

| Preset | Screen width | First row | Row spacing | Rows |
|---|---|---|---|---|
| Classroom, 30 seats | 2.0 m | 2.0 m | 0.9 m | 6 |
| Lecture hall, 200 seats | 3.6 m | 3.5 m | 1.0 m | 16 |

Custom rooms take the same four numbers.

## Limitations

- Font size is a proxy for character height. Fonts with small x-heights read worse than the model says, and bold or condensed fonts differ again.
- Real rooms vary: raked seating, off-axis seats, screens mounted high, and keystone distortion are not modelled. Every seat in a row is treated as being straight in front of the screen.
- 16 arcminutes is a workstation reading standard for people with normal or corrected vision. It is a reasonable floor for slides, not a guarantee for every viewer.
- The blur and wash-out in the seat view are illustrative. No real projector, screen gain or room light was measured, and the ambient level is a slider, not a measurement.
- Contrast comes from pixel sampling, so text over photos, gradients or busy charts can be mis-measured. Text inside images is not seen at all, because only real PDF text is checked.

## Credits

- [pdf.js](https://mozilla.github.io/pdf.js/) (Mozilla, Apache 2.0) parses and renders the PDFs.
- The audience on the pitch slides is adapted from the Crowd Canvas component by [Skiper UI](https://skiper-ui.com), drawn with [Open Peeps](https://www.openpeeps.com/) by Pablo Stanley (CC0).
- Light rays, text effects, cards, sliders and film grain are adapted from [React Bits](https://reactbits.dev) (MIT).
- Thresholds from ANSI/HFES 100-2007, Human Factors and Ergonomics Society.
- Contrast formula from WCAG 2.2, W3C.

## Built during the hackathon

All code in this repository was written during LaunchPad Hacks (October 16 to December 4, 2026).

Built with help from Claude Code (Anthropic) for code generation; design decisions and testing reviewed by the author.

## License

MIT
