import { useContext, type ReactNode } from 'react';
import { PI_HATS, PiHatContext, type PiHat } from './pi/hats';
import { GOLD, INK, type PiMood } from './pi/pi';

export type { PiMood } from './pi/pi';

/** Mouths in the same dark ink as the glasses and eyebrows, in light and dark themes alike. */
const MOUTH = INK;

/** Where the pupils look, per mood: ahead, up and away to think, down when it's gone wrong, up when it's right. */
const LOOK: Record<PiMood, [number, number]> = { talk: [0, 0.5], think: [1.2, -1.2], oops: [0, 1.3], happy: [0, -0.5] };

/** The eyes' centres, inside the glasses' lenses. */
const EYES = [23.5, 40.5];
const EYE_Y = 20.5;
const LENS = 5.5;

/**
 * Eyebrows: soft arches, always a little raised, so Pi looks kind in every mood. They sit on the
 * bar, between the hat and the glasses. Each is [start y, peak y, end y] of an arch from
 * x - 3.4 to x + 3.4, per eye: [left, right].
 * - talk: gentle arches
 * - think: one raised higher, curious
 * - oops: inner ends lifted, sympathetic rather than cross
 * - happy: high, relaxed arches
 */
const BROWS: Record<PiMood, [number, number, number][]> = {
  talk: [[13.6, 11.9, 13.6], [13.6, 11.9, 13.6]],
  think: [[13.6, 11.9, 13.6], [12.8, 10.7, 12.6]],
  oops: [[13.8, 12.6, 12.3], [12.3, 12.6, 13.8]],
  happy: [[13.2, 11.2, 13.2], [13.2, 11.2, 13.2]],
};

function Brows({ mood }: { mood: PiMood }) {
  return (
    <g fill="none" stroke={INK} strokeWidth="1.4" strokeLinecap="round">
      {EYES.map((x, i) => {
        const [start, peak, end] = BROWS[mood][i];
        return <path key={x} d={`M${x - 3.4} ${start} Q${x} ${2 * peak - (start + end) / 2} ${x + 3.4} ${end}`} />;
      })}
    </g>
  );
}

/** A four-pointed sparkle centred on (x, y). */
function Sparkle({ x, y, size }: { x: number; y: number; size: number }) {
  return <path d={`M${x} ${y - size} Q${x} ${y} ${x + size} ${y} Q${x} ${y} ${x} ${y + size} Q${x} ${y} ${x - size} ${y} Q${x} ${y} ${x} ${y - size} Z`} fill={GOLD} />;
}

interface PiFaceProps {
  mood?: PiMood;
  /** The hat to wear (see pi/hats.ts). Defaults to the one PiHatContext gives, the mortarboard unless set. */
  hat?: PiHat;
  className?: string;
}

/**
 * Pi: a chunky π in the theme's primary colour, with round glasses and a hat (the professor's
 * mortarboard unless told otherwise). Decoration only (hidden from screen readers): what Pi says
 * is in the bubble beside it. On happy it grins and hops once, motion allowing; the hat may react
 * too, drawn past the top of the box if it likes (the svg overflows).
 */
export function PiFace({ mood = 'talk', hat, className = '' }: PiFaceProps) {
  const happy = mood === 'happy';
  const fromContext = useContext(PiHatContext);
  const worn = hat ?? fromContext;
  const Hat = PI_HATS[worn];
  return (
    <svg
      // Keyed by mood so the hop plays again each time Pi turns happy.
      key={mood}
      viewBox="0 -6 64 70"
      aria-hidden="true"
      data-mood={mood}
      data-hat={worn}
      className={`overflow-visible text-primary ${happy ? 'motion-safe:animate-pi-hop' : ''} ${className}`}
    >
      {/* Legs: the left one kicks out into a foot, the right one curls. */}
      <path d="M20 28 C20 41 18 49 11 55" fill="none" stroke="currentColor" strokeWidth="9" strokeLinecap="round" />
      <path d="M44 28 C44 41 44 49 52 54" fill="none" stroke="currentColor" strokeWidth="9" strokeLinecap="round" />
      <rect x="5" y="9" width="54" height="21" rx="10.5" fill="currentColor" />

      {/* Eyes, open in every mood. Happy: bigger pupils glancing up, each with a second sparkle. */}
      {EYES.map((x) => {
        const [dx, dy] = LOOK[mood];
        return (
          <g key={x}>
            <circle cx={x} cy={EYE_Y} r="3.9" fill="white" />
            <circle cx={x + dx} cy={EYE_Y + dy} r={happy ? 2.3 : 2} fill={INK} />
            <circle cx={x + dx + 0.8} cy={EYE_Y + dy - 0.9} r={happy ? 0.75 : 0.6} fill="white" />
            {happy && <circle cx={x + dx - 0.8} cy={EYE_Y + dy + 0.8} r="0.4" fill="white" />}
          </g>
        );
      })}
      {mood === 'talk' && <path d="M29.4 26.8 Q32 29.2 34.6 26.8" fill="none" stroke={MOUTH} strokeWidth="1.1" strokeLinecap="round" />}
      {mood === 'think' && <path d="M30.6 27.5 L33.4 27" stroke={MOUTH} strokeWidth="1.1" strokeLinecap="round" />}
      {mood === 'oops' && <path d="M29.4 27.6 q1.3 -1.2 2.6 0 q1.3 1.2 2.6 0" fill="none" stroke={MOUTH} strokeWidth="1.05" strokeLinecap="round" />}
      {happy && (
        <>
          {/* A grin. */}
          <path d="M27.9 25.2 Q32 26.4 36.1 25.2 Q35.4 29.3 32 29.3 Q28.6 29.3 27.9 25.2 Z" fill={INK} />
          <path d="M30.3 28.1 Q32 27.1 33.7 28.1 Q33.2 29.2 32 29.2 Q30.8 29.2 30.3 28.1 Z" fill="#ff7a9a" />
        </>
      )}

      {/* Round glasses, in every mood, and friendly eyebrows above them. */}
      <g fill="none" stroke={INK} strokeWidth="1.6">
        <circle cx={EYES[0]} cy={EYE_Y} r={LENS} />
        <circle cx={EYES[1]} cy={EYE_Y} r={LENS} />
        <path d={`M${EYES[0] + LENS} ${EYE_Y - 0.5} Q32 ${EYE_Y - 2} ${EYES[1] - LENS} ${EYE_Y - 0.5}`} />
      </g>
      <Brows mood={mood} />

      <Hat mood={mood} />

      {mood === 'think' && (
        <text x="58" y="2" fontSize="11" fontWeight="800" fill="currentColor">
          ?
        </text>
      )}
      {/* A bead of sweat off the end of the bar. */}
      {mood === 'oops' && <path d="M1.5 14 q3 5 0 6.5 q-3 -1.5 0 -6.5 z" fill="#7cc4f8" />}
      {happy && (
        <>
          <Sparkle x={5} y={-4} size={3.2} />
          <Sparkle x={60.5} y={-9} size={2.4} />
          <Sparkle x={62} y={17} size={2} />
        </>
      )}
    </svg>
  );
}

/**
 * Pi saying something: Pi on the left, a speech bubble on the right. Pi's words are the lesson's
 * own instructions and feedback, in a friendly voice, rather than extra text alongside them, so
 * the character helps rather than distracts.
 */
export function PiSays({ mood = 'talk', hat, children, className = '' }: { mood?: PiMood; hat?: PiHat; children: ReactNode; className?: string }) {
  return (
    <div className={`flex items-start gap-2.5 ${className}`}>
      {/* Bigger on a wider screen, where there's room beside the bubble. */}
      <PiFace mood={mood} hat={hat} className="mt-1 size-14 shrink-0 sm:size-25" />
      <div className="relative min-w-0 flex-1 rounded-box border border-base-300 bg-base-100 p-3">
        {/* The bubble's tail, level with Pi's face at either size. */}
        <span aria-hidden="true" className="absolute top-4 -left-[7px] size-3 rotate-45 border-b border-l border-base-300 bg-base-100 sm:top-8.5" />
        <div className="relative">{children}</div>
      </div>
    </div>
  );
}
