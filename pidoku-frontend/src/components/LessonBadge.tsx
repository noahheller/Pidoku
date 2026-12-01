import { useId, type ReactNode } from 'react';

/**
 * The badge for finishing a technique's lesson: a hexagon in the tier's colour with a drawing that
 * puns on the technique's name. Naked techniques get a bashful streaker for each cell, hidden ones a
 * ghost for each digit. Drawn on a 64-unit square in `currentColor`. Like an enamel pin, a badge
 * looks the same in light and dark themes: its colours are its own, the light theme's tier colours,
 * so the drawings keep dark ink on a pale face. Decoration only: whatever holds it carries the label.
 */

/** A badge's ink by the technique's tier, easiest to hardest: the light theme's success, info, primary, secondary and warning. */
const TIER_INK: Record<string, string> = {
  BEGINNER: '#2f9e44',
  EASY: '#00599e',
  MEDIUM: '#3b5bdb',
  HARD: '#7c3aed',
  EXPERT: '#c26a05',
};
const NOT_YET_INK = '#868e96';

const PAPER = '#ffffff';
const BLUSH = '#f06595';
const VEST = '#fd7e14';
const STOP = '#e03131';
const CENSOR = '#212529';
const BANANA = '#ffd43b';

/** A pointy-topped hexagon filling the square. */
const HEXAGON = 'M32 3 L57.1 17.5 L57.1 46.5 L32 61 L6.9 46.5 L6.9 17.5 Z';

export function LessonBadge({ strategy, tier, earned, className = 'size-12' }: { strategy: string; tier: string; earned: boolean; className?: string }) {
  const clip = useId();
  const Art = ART[strategy];
  const ink = earned ? (TIER_INK[tier] ?? TIER_INK.MEDIUM) : NOT_YET_INK;
  return (
    <svg
      viewBox="0 0 64 64"
      className={`${className} shrink-0 ${earned ? '' : 'opacity-50 grayscale'}`}
      style={{ color: ink }}
      aria-hidden="true"
      data-badge={Art ? strategy : 'none'}
    >
      <clipPath id={clip}>
        <path d={HEXAGON} />
      </clipPath>
      <path d={HEXAGON} fill={PAPER} />
      <path d={HEXAGON} fill="currentColor" fillOpacity={0.16} />
      <g clipPath={`url(#${clip})`} fill="none" stroke="currentColor" strokeWidth={2.5} strokeLinecap="round" strokeLinejoin="round">
        {Art && <Art />}
      </g>
      <path d={HEXAGON} fill="none" stroke="currentColor" strokeWidth={3} strokeLinejoin="round" />
    </svg>
  );
}

/** Places a drawing made in its own units at (x, y), scaled. */
function At({ x, y, scale = 1, rotate = 0, children }: { x: number; y: number; scale?: number; rotate?: number; children: ReactNode }) {
  return <g transform={`translate(${x} ${y}) scale(${scale}) rotate(${rotate} 10 32)`}>{children}</g>;
}

/**
 * A stick figure with nothing on, 20 wide and 32 tall, arms flung up in a "ta-da" with an
 * embarrassed >< face, and a censor bar marked π over the middle. Nothing touches but at the
 * shoulders, so it stays readable small.
 */
function Streaker() {
  return (
    <>
      <circle cx={10} cy={6} r={5.2} fill={PAPER} strokeWidth={1.7} />
      <path d="M6.8 4.4 L8.6 5.6 L6.8 6.8 M13.2 4.4 L11.4 5.6 L13.2 6.8" strokeWidth={1.2} />
      <ellipse cx={6.3} cy={8.6} rx={1.4} ry={0.9} fill={BLUSH} stroke="none" />
      <ellipse cx={13.7} cy={8.6} rx={1.4} ry={0.9} fill={BLUSH} stroke="none" />
      <path d="M10 12.4 V19.5" />
      <path d="M10 14.5 L2.6 7.8 M10 14.5 L17.4 7.8" strokeWidth={2.1} />
      <circle cx={2.2} cy={7.4} r={1.3} fill="currentColor" stroke="none" />
      <circle cx={17.8} cy={7.4} r={1.3} fill="currentColor" stroke="none" />
      <path d="M8.4 25 L5.6 31 H3.6 M11.6 25 L14.4 31 H16.4" />
      <rect x={3.5} y={19.5} width={13} height={5.5} rx={1} fill={CENSOR} stroke="none" />
      <path d="M7.4 20.9 H12.6 M8.9 20.9 V23.8 M11.1 20.9 V23.4 Q11.2 24 12 23.8" stroke={PAPER} strokeWidth={1} />
    </>
  );
}

/** A sheet ghost, 20 wide and about 25 tall, with a scalloped hem. `look` shifts its eyes sideways. */
function Ghost({ look = 0 }: { look?: number }) {
  return (
    <>
      <path d="M2 22 V10 A8 8 0 0 1 18 10 V22 A2.67 2.67 0 0 1 12.67 22 A2.67 2.67 0 0 1 7.33 22 A2.67 2.67 0 0 1 2 22 Z" fill={PAPER} />
      <GhostFace look={look} />
    </>
  );
}

function GhostFace({ look = 0, x = 0, y = 0, scale = 1 }: { look?: number; x?: number; y?: number; scale?: number }) {
  return (
    <g transform={`translate(${x} ${y}) scale(${scale})`}>
      <ellipse cx={7.3 + look} cy={10.5} rx={1.3} ry={1.9} fill="currentColor" stroke="none" />
      <ellipse cx={12.7 + look} cy={10.5} rx={1.3} ry={1.9} fill="currentColor" stroke="none" />
      <circle cx={10 + look * 0.6} cy={15.2} r={1.2} strokeWidth={1.6} />
    </g>
  );
}

/** Hidden single (box): a ghost peeking over the edge of an open cardboard box. */
function GhostInBox() {
  return (
    <>
      <path d="M19 35 L13 28 L25 30 Z M45 35 L51 28 L39 30 Z" fill="currentColor" fillOpacity={0.3} />
      <path d="M21.5 37 V27 A10.5 10.5 0 0 1 42.5 27 V37" fill={PAPER} />
      <GhostFace x={20} y={12.4} scale={1.2} look={1} />
      <rect x={19} y={34} width={26} height={14} rx={1} fill={PAPER} />
      <rect x={19} y={34} width={26} height={14} rx={1} fill="currentColor" fillOpacity={0.3} />
      <ellipse cx={24.5} cy={34} rx={2.6} ry={2} fill={PAPER} />
      <ellipse cx={39.5} cy={34} rx={2.6} ry={2} fill={PAPER} />
    </>
  );
}

/** Hidden single (line): a ghost peeking out from behind a post, waving. */
function GhostBehindPost() {
  return (
    <>
      <At x={14} y={20} scale={1.25}>
        <Ghost look={-1.5} />
      </At>
      <path d="M17.5 39 Q12 38 12.5 32.5" />
      <circle cx={12.5} cy={31} r={2.2} fill={PAPER} />
      <path d="M10 27 Q10.5 24.5 13 23.6 M14.5 26.2 Q15.2 24.8 16.8 24.6" strokeWidth={1.6} />
      <rect x={34} y={15} width={9} height={37} rx={2} fill={PAPER} />
      <rect x={34} y={15} width={9} height={37} rx={2} fill="currentColor" fillOpacity={0.3} />
      <path d="M34 24 H43 M34 42 H43" strokeWidth={1.6} />
    </>
  );
}

function NakedSingle() {
  return (
    <At x={20} y={12.5} scale={1.2}>
      <Streaker />
    </At>
  );
}

function NakedPair() {
  return (
    <>
      <At x={12} y={17} scale={0.9}>
        <Streaker />
      </At>
      <At x={34} y={17} scale={0.9}>
        <Streaker />
      </At>
    </>
  );
}

/** Three in a row, the middle one taller. */
function NakedTriple() {
  return (
    <>
      <At x={9} y={25} scale={0.7}>
        <Streaker />
      </At>
      <At x={41} y={25} scale={0.7}>
        <Streaker />
      </At>
      <At x={24} y={19} scale={0.8}>
        <Streaker />
      </At>
    </>
  );
}

function HiddenPair() {
  return (
    <>
      <At x={12} y={15} scale={1}>
        <Ghost look={1} />
      </At>
      <At x={29} y={22} scale={1.05}>
        <Ghost look={-1} />
      </At>
    </>
  );
}

/** Two ghosts with a third on their shoulders. */
function HiddenTriple() {
  return (
    <>
      <At x={23.5} y={12} scale={0.85}>
        <Ghost />
      </At>
      <At x={12} y={28} scale={0.85}>
        <Ghost look={1} />
      </At>
      <At x={35} y={28} scale={0.85}>
        <Ghost look={-1} />
      </At>
    </>
  );
}

/** Intersection removal: a crossing guard at a crossroads, holding up a stop sign. */
function CrossingGuard() {
  return (
    <>
      <path d="M0 41 H64 V49 H0 Z M38 0 H46 V64 H38 Z" fill="currentColor" fillOpacity={0.2} stroke="none" />
      <path d="M0 45 H64 M42 0 V64" strokeWidth={1.4} strokeDasharray="3 3" />
      <circle cx={21} cy={24} r={3.8} fill={PAPER} />
      <path d="M21 27.8 V35 M21 35 L18 41 M21 35 L24 41 M21 29.5 L17 34 M21 29.5 L30 27.5" />
      <path d="M18.3 29 H23.7 L23.2 34.5 H18.8 Z" fill={VEST} strokeWidth={1.4} />
      <path d="M31 41 V22" />
      <path d="M28.7 11.5 H33.3 L36.5 14.7 V19.3 L33.3 22.5 H28.7 L25.5 19.3 V14.7 Z" fill={STOP} />
      <path d="M28 17 H34" stroke={PAPER} strokeWidth={2.2} />
    </>
  );
}

/** X-Wing: a chunky X with feathered wings and aviator goggles. */
function WingedX() {
  return (
    <>
      <path d="M38 28 C41 20 46 17 50 19 Q51 23 48 24 Q49 28 45 28.5 Q45 32 40 32 Z" fill={PAPER} />
      <path d="M26 28 C23 20 18 17 14 19 Q13 23 16 24 Q15 28 19 28.5 Q19 32 24 32 Z" fill={PAPER} />
      <path d="M45 22.5 L40.5 27 M19 22.5 L23.5 27" strokeWidth={1.4} />
      <path d="M24 21 L40 43 M40 21 L24 43" strokeWidth={7} />
      <path d="M26.5 31 H37.5" strokeWidth={1.6} />
      <circle cx={28.5} cy={31} r={3.2} fill={PAPER} strokeWidth={2} />
      <circle cx={35.5} cy={31} r={3.2} fill={PAPER} strokeWidth={2} />
      <circle cx={29.3} cy={31.4} r={1} fill="currentColor" stroke="none" />
      <circle cx={36.3} cy={31.4} r={1} fill="currentColor" stroke="none" />
      <path d="M13 39 H20 M15 44 H21" strokeWidth={1.8} />
    </>
  );
}

/** W-Wing: the X-Wing's look on a W: chunky, feathered wings, aviator goggles. */
function WingedW() {
  return (
    <>
      <path d="M43 27 C45 21 48.5 18.5 52 20 Q52.5 23.5 50 24.5 Q51 28 47.5 28.5 Q47.5 32 43.5 32 Z" fill={PAPER} />
      <path d="M21 27 C19 21 15.5 18.5 12 20 Q11.5 23.5 14 24.5 Q13 28 16.5 28.5 Q16.5 32 20.5 32 Z" fill={PAPER} />
      <path d="M49 23 L45 27 M15 23 L19 27" strokeWidth={1.4} />
      <path d="M22.5 22 L26.5 42 L32 31 L37.5 42 L41.5 22" strokeWidth={6} />
      <path d="M24 27 H40" strokeWidth={1.6} />
      <circle cx={28.2} cy={27} r={3} fill={PAPER} strokeWidth={2} />
      <circle cx={35.8} cy={27} r={3} fill={PAPER} strokeWidth={2} />
      <circle cx={29} cy={27.4} r={1} fill="currentColor" stroke="none" />
      <circle cx={36.6} cy={27.4} r={1} fill="currentColor" stroke="none" />
      <path d="M13 38 H21 M15 43 H22" strokeWidth={1.8} />
    </>
  );
}

/** A banana split with twin scoops, the same smile on each, and a pair of cherries on one stem. */
function BananaSplit() {
  return (
    <>
      <path d="M7 24 Q8 36 20 37 L20 32.5 Q13 32 12.5 23.5 Z M57 24 Q56 36 44 37 L44 32.5 Q51 32 51.5 23.5 Z" fill={BANANA} strokeWidth={1.6} />
      <circle cx={23} cy={32} r={8.5} fill={PAPER} />
      <circle cx={41} cy={32} r={8.5} fill={PAPER} />
      <circle cx={20.5} cy={31} r={1} fill="currentColor" stroke="none" />
      <circle cx={25.5} cy={31} r={1} fill="currentColor" stroke="none" />
      <circle cx={38.5} cy={31} r={1} fill="currentColor" stroke="none" />
      <circle cx={43.5} cy={31} r={1} fill="currentColor" stroke="none" />
      <path d="M21 34 Q23 35.6 25 34 M39 34 Q41 35.6 43 34" strokeWidth={1.4} />
      <path d="M29 19 Q31 13 33 11 M35 19 Q34 14 33 11" strokeWidth={1.4} />
      <circle cx={29} cy={21} r={2.6} fill={STOP} strokeWidth={1.4} />
      <circle cx={35} cy={21} r={2.6} fill={STOP} strokeWidth={1.4} />
      <path d="M8 37 H56 Q54 49 32 50 Q10 49 8 37 Z" fill={PAPER} />
      <path d="M27 50 L25 55 H39 L37 50" fill={PAPER} />
    </>
  );
}

/** Each lesson's drawing, by technique. A test checks every lesson has one. */
const ART: Partial<Record<string, () => ReactNode>> = {
  HIDDEN_SINGLE_BOX: GhostInBox,
  HIDDEN_SINGLE_LINE: GhostBehindPost,
  NAKED_SINGLE: NakedSingle,
  NAKED_PAIR: NakedPair,
  TWIN_SPLIT: BananaSplit,
  INTERSECTION_REMOVAL: CrossingGuard,
  HIDDEN_PAIR: HiddenPair,
  NAKED_TRIPLE: NakedTriple,
  HIDDEN_TRIPLE: HiddenTriple,
  X_WING: WingedX,
  W_WING: WingedW,
};
