import { useLayoutEffect, useRef } from "react";
import {
  Accidental,
  Renderer,
  Stave,
  StaveConnector,
  StaveNote,
  Beam,
  Dot,
  Formatter,
  Voice,
  Barline,
} from "vexflow/bravura";
import { accidentalLedger, pitchName, type Chart } from "./lead";
import { nameOf, type Piece, type Step, type Part, type Note } from "./music";
import type { Session } from "./practice";

function glyph(note: Note) {
  const clef = note.hand === "Right" ? "treble" : "bass";
  const keys = note.pitches.map((p) =>
    nameOf(p).toLowerCase().replace(/(\d)$/, "/$1"),
  );
  const duration =
    note.length >= 2
      ? note.length === 4
        ? "w"
        : "h"
      : note.length === 0.5
        ? "8"
        : "q";
  const dotted = note.length === 3 || note.length === 1.5;
  const mark = new StaveNote({
    clef,
    keys: keys.length ? keys : [clef === "treble" ? "b/4" : "d/3"],
    auto_stem: true,
    duration: duration + (dotted ? "d" : "") + (keys.length ? "" : "r"),
  });
  if (dotted) Dot.buildAndAttach([mark], { all: true });
  return mark;
}

type Props = {
  chart?: Chart;
  piece: Piece;
  part: Part;
  fingers: boolean;
  steps: Step[];
  state: Session;
  first: number;
  columns: number;
  rows: number;
  width: number;
  height: number;
  onSeek: (bar: number) => void;
};

function engrave(container: HTMLDivElement, p: Props) {
  const { piece, part, fingers, steps, first, columns, rows, height, width } =
    p;
  container.replaceChildren();
  const renderer = new Renderer(container, Renderer.Backends.SVG);
  const ctx = renderer.getContext();
  // Keep stave geometry in music units. Reflow measures when the available width changes.
  const chart = p.chart;
  const unitHeight = chart ? 164 : 201;
  const viewHeight = unitHeight * rows;
  const viewWidth = Math.max(
    columns * (chart ? 160 : 184) + 100,
    (width * viewHeight) / height,
  );
  renderer.resize(width, height);
  const svg = container.querySelector("svg")!;
  svg.setAttribute("viewBox", "0 0 " + viewWidth + " " + viewHeight);
  svg.setAttribute("aria-hidden", "true");
  function tag(
    name: string,
    attrs: Record<string, string | number>,
    behind = false,
  ) {
    const el = document.createElementNS("http://www.w3.org/2000/svg", name);
    for (const [key, value] of Object.entries(attrs))
      el.setAttribute(key, String(value));
    if (behind && attrs.class === "beam")
      svg.querySelector(".measure")!.after(el);
    else if (behind) svg.prepend(el);
    else svg.append(el);
    return el;
  }
  ctx.setFillStyle("#1c2c29").setStrokeStyle("#1c2c29");
  const indices = new Map<number, number>(
    steps.map((step, i) => [step.beat, i]),
  );
  for (let r = 0; r < rows; r++) {
    const y = r * unitHeight;
    const begin = first + r * columns;
    if (begin >= piece.bars.length) break;
    const count = Math.min(columns, piece.bars.length - begin);
    const intro = chart ? 98 : begin === 0 ? 78 : 57;
    const w = (viewWidth - intro - (chart ? 24 : 43)) / columns;
    let x = chart ? 12 : 28;
    for (let col = 0; col < count; col++) {
      const bar = begin + col;
      const span = w + (col === 0 ? intro : 0);
      const end = x + span;
      const staves = chart
        ? [new Stave(x, y + 22, span)]
        : [new Stave(x, y + 1, span), new Stave(x, y + 83, span)];
      staves.forEach((staff, i) => {
        if (col === 0) {
          staff.addClef(i === 0 ? "treble" : "bass");
          if (chart) staff.addKeySignature(chart.key);
          if (begin === 0) staff.addTimeSignature(piece.meter + "/4");
        }
        if (bar === piece.bars.length - 1)
          staff.setEndBarType(Barline.type.END);
        staff.setContext(ctx).draw();
      });
      if (!chart && col === 0)
        for (const type of ["brace", "singleLeft"] as const)
          new StaveConnector(staves[0], staves[1])
            .setType(type)
            .setContext(ctx)
            .draw();
      if (!chart)
        new StaveConnector(staves[0], staves[1])
          .setType("singleRight")
          .setContext(ctx)
          .draw();
      const left = Math.max(...staves.map((s) => s.getNoteStartX())) + 10;
      const area = tag(
        "rect",
        {
          x: x + 1,
          y: y + (chart ? 4 : 18),
          width: span - 2,
          height: chart ? 156 : 166,
          rx: 6,
          class: "measure",
          "data-bar": bar,
        },
        true,
      );
      area.setAttribute("pointer-events", "none");
      tag("text", {
        x: x + 6,
        y: y + 32,
        class: "number",
        "data-bar": bar,
      }).textContent = String(bar + 1);
      if (chart) {
        const c = chart.chords[bar];
        const tx = Math.max(left, x + 30);
        tag("text", {
          x: tx,
          y: y + 33,
          class: "chord",
          "data-bar": bar,
          "data-index": bar,
        }).textContent = c.symbol;
        if (fingers)
          tag("text", {
            x: tx,
            y: y + 146,
            class: "shape",
            "data-bar": bar,
          }).textContent = c.shape
            .map((n) => pitchName(n, chart.key))
            .join("  ·  ");
      }
      const formatter = new Formatter();
      const beams: Beam[] = [];
      const notes = staves.map((stave, i) => {
        stave.setNoteStartX(left);
        const events = piece.bars[bar].filter(
          (n) => n.hand === (i === 0 ? "Right" : "Left"),
        );
        const ledger = chart && accidentalLedger(chart.key);
        const marks = events.map((event, j) => {
          if (!chart || !ledger) return glyph(event);
          const pitch = chart.melody[bar][j].pitch;
          const sign = ledger(pitch);
          const mark = new StaveNote({
            keys: [
              pitch.letter.toLowerCase() +
                pitch.accidental +
                "/" +
                pitch.octave,
            ],
            duration: event.length === 4 ? "w" : event.length === 2 ? "h" : "q",
            auto_stem: true,
          });
          if (sign) mark.addModifier(new Accidental(sign), 0);
          return mark;
        });
        beams.push(...Beam.generateBeams(marks));
        const voice = new Voice({
          num_beats: piece.meter,
          beat_value: 4,
        }).addTickables(marks);
        formatter.joinVoices([voice]);
        return { marks, events, voice, stave };
      });
      formatter.format(
        notes.map((n) => n.voice),
        end - left - (bar === piece.bars.length - 1 ? 22 : 13),
      );
      const drawn = new Set<number>();
      for (const { voice, events, marks, stave } of notes) {
        voice.draw(ctx, stave);
        marks.forEach((m, j) => {
          const event = events[j];
          const idx = indices.get(piece.meter * bar + event.beat);
          const center = m.getAbsoluteX() + 6;
          const group = m.getSVGElement();
          if (chart) {
            group?.setAttribute("data-pitch", String(event.pitches[0]));
            return;
          }
          if (part !== "Both" && part !== event.hand) {
            group?.setAttribute("opacity", ".3");
            return;
          }
          if (idx === undefined || !event.pitches.length) return;
          group?.setAttribute("data-index", String(idx));
          group
            ?.querySelectorAll(".vf-notehead")
            .forEach((g, k) =>
              g.setAttribute("data-pitch", String(event.pitches[k])),
            );
          if (!drawn.has(idx)) {
            drawn.add(idx);
            tag(
              "rect",
              {
                x: center - 11,
                y: y + 29,
                width: 22,
                height: 145,
                rx: 5,
                class: "beam",
                "data-index": idx,
              },
              true,
            );
            tag("path", {
              d: "M " + (center - 5) + " " + (y + 19) + " h10 l-5 6 Z",
              class: "pointer",
              "data-index": idx,
            });
          }
          if (fingers && event.finger) {
            tag("text", {
              x: center,
              y: y + (event.hand === "Right" ? 14 : 196),
              class: "finger",
              "data-index": idx,
            }).textContent = String(event.finger);
          }
        });
      }
      beams.forEach((b) => b.setContext(ctx).draw());
      tag("rect", {
        x,
        y,
        width: span,
        height: unitHeight,
        class: "seek",
        "data-seek": bar,
      });
      x = end;
    }
  }
}

export function Score(p: Props) {
  const ref = useRef<HTMLDivElement>(null);
  const {
    piece,
    first,
    columns,
    rows,
    width,
    height,
    fingers,
    steps,
    part,
    state,
  } = p;
  useLayoutEffect(() => {
    if (width && height) engrave(ref.current!, p);
  }, [piece, first, columns, rows, width, height, fingers, steps, part]);
  useLayoutEffect(() => {
    const el = ref.current!;
    const bar = steps[state.index].bar;
    el.querySelectorAll<SVGElement>("[data-bar]").forEach((node) =>
      node.classList.toggle("current", +node.dataset.bar! === bar),
    );
    el.querySelectorAll<SVGElement>("[data-index]").forEach((node) => {
      const index = +node.dataset.index!;
      const active = index === state.index && state.status !== "done";
      node.setAttribute(
        "data-result",
        active ? "active" : state.results[index] || "",
      );
      node
        .querySelectorAll<SVGElement>("[data-pitch]")
        .forEach((head) =>
          head.classList.toggle(
            "hit",
            active && state.matched.includes(+head.dataset.pitch!),
          ),
        );
    });
  });
  return (
    <div
      ref={ref}
      className="engraving"
      aria-label={
        piece.title +
        ", measures " +
        (first + 1) +
        " to " +
        Math.min(first + columns * rows, piece.bars.length)
      }
      onClick={(e) => {
        const bar = (e.target as SVGElement).dataset.seek;
        if (bar !== undefined) p.onSeek(+bar);
      }}
    />
  );
}
