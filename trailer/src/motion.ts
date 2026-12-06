import type { CSSProperties } from "react";
import { Easing, interpolate } from "remotion";

const EASE = Easing.bezier(0.16, 1, 0.3, 1);

/** Eased 0 → 1 progress starting at `start` and lasting `dur` frames. */
export const prog = (frame: number, start: number, dur = 18) =>
  interpolate(frame, [start, start + dur], [0, 1], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
    easing: EASE,
  });

/** Fade + slide-up entrance. */
export const rise = (
  frame: number,
  start: number,
  distance = 44,
  dur = 20,
): CSSProperties => {
  const v = prog(frame, start, dur);
  return { opacity: v, translate: `0px ${(1 - v) * distance}px` };
};

/** Fade + slide-in from the side. */
export const slide = (
  frame: number,
  start: number,
  distance = 60,
  dur = 22,
): CSSProperties => {
  const v = prog(frame, start, dur);
  return { opacity: v, translate: `${(1 - v) * distance}px 0px` };
};
