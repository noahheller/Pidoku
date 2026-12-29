/** π's digits, and the drawing they make (the Lab's π walk). */

/** As far as the walk goes: 31,415 digits, a few hundred solves' worth. */
export const MAX_WALK = 31_415;

let cached = '';

/** The first `count` digits of π, with the 3 and no point: "31415…". Machin's formula, on whole numbers. */
export function piDigits(count: number): string {
  if (count <= cached.length) return cached.slice(0, count);
  const guard = 10;
  const one = 10n ** BigInt(count - 1 + guard);
  const arctanOfOneOver = (x: bigint) => {
    let term = one / x;
    let sum = term;
    const square = x * x;
    for (let k = 3n, sign = -1n; term > 0n; k += 2n, sign = -sign) {
      term /= square;
      sum += (sign * term) / k;
    }
    return sum;
  };
  const pi = 4n * (4n * arctanOfOneOver(5n) - arctanOfOneOver(239n));
  cached = (pi / 10n ** BigInt(guard)).toString();
  return cached;
}

export interface Walk {
  /** x, y after each step; the first is where it starts. */
  points: [number, number][];
  box: { x: number; y: number; width: number; height: number };
}

/** A step for each digit, in one of ten directions around the compass: 36° times the digit, from due east. */
export function piWalk(digits: string): Walk {
  const points: [number, number][] = [[0, 0]];
  let [x, y] = [0, 0];
  let [left, right, top, bottom] = [0, 0, 0, 0];
  for (const d of digits) {
    const angle = (Number(d) * Math.PI) / 5;
    x += Math.cos(angle);
    // Up the screen is minus.
    y -= Math.sin(angle);
    points.push([x, y]);
    left = Math.min(left, x);
    right = Math.max(right, x);
    top = Math.min(top, y);
    bottom = Math.max(bottom, y);
  }
  return { points, box: { x: left, y: top, width: right - left, height: bottom - top } };
}
