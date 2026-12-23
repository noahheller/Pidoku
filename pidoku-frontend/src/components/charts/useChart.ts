import { useCallback, useState, type KeyboardEvent } from 'react';

/** The width a chart has to draw in, followed as it changes: charts are drawn at their real size, so their text is never scaled. */
export function useWidth(): [(element: HTMLElement | null) => (() => void) | undefined, number] {
  // Until it's measured, a phone's.
  const [width, setWidth] = useState(300);
  const ref = useCallback((element: HTMLElement | null) => {
    if (!element) return undefined;
    const measure = () => setWidth(Math.max(200, Math.floor(element.clientWidth)));
    measure();
    if (typeof ResizeObserver === 'undefined') return undefined;
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => observer.disconnect();
  }, []);
  return [ref, width];
}

/**
 * Which mark of a chart is picked out, by pointer or by the arrow keys once the chart has focus.
 * What it says goes in a line under the chart (Readout) rather than a floating tooltip, which on a
 * phone would be under the player's finger.
 */
export function usePick(count: number) {
  const [picked, setPicked] = useState<number | null>(null);
  // The marks can change under it (another difficulty, another filter).
  const at = picked !== null && picked < count ? picked : null;
  const onKeyDown = (e: KeyboardEvent) => {
    const by = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key];
    if (e.key === 'Escape') setPicked(null);
    if (by === undefined || count === 0) return;
    e.preventDefault();
    setPicked(at === null ? (by > 0 ? 0 : count - 1) : Math.min(count - 1, Math.max(0, at + by)));
  };
  return { at, pick: setPicked, onKeyDown };
}

/** Where on the drawing a pointer is. */
export function pointIn(e: { currentTarget: Element; clientX: number; clientY: number }): [number, number] {
  const box = e.currentTarget.getBoundingClientRect();
  return [e.clientX - box.left, e.clientY - box.top];
}

/** The index of the nearest to `target`. */
export function nearest(values: readonly number[], target: number): number {
  let best = 0;
  for (let i = 1; i < values.length; i++) if (Math.abs(values[i] - target) < Math.abs(values[best] - target)) best = i;
  return best;
}

/** A tint of the theme's main colour, `strength` from 0 (the card) to 1 (the colour itself). */
export function tint(strength: number): string {
  return `color-mix(in oklab, var(--color-primary) ${Math.round(strength * 100)}%, var(--color-base-100))`;
}

/** An SVG path through points, broken where there's a null. */
export function linePath(points: readonly ([number, number] | null)[]): string {
  let path = '';
  let drawing = false;
  for (const p of points) {
    if (p) path += `${drawing ? 'L' : 'M'}${p[0].toFixed(1)} ${p[1].toFixed(1)}`;
    drawing = p !== null;
  }
  return path;
}
