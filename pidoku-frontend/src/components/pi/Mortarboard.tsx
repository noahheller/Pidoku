import { INK, type HatProps } from './pi';

const CAP = { board: '#26243a', rim: '#6b6890', band: INK, tassel: '#f2b632' };

/**
 * The professor's mortarboard, Pi's first hat. The tassel hangs down the side; when Pi's happy the
 * cap is tossed in the air, as at a graduation, and the tassel flies out behind.
 */
export function Mortarboard({ mood }: HatProps) {
  const tossed = mood === 'happy';
  return (
    <g transform={tossed ? 'translate(1 -8) rotate(-13 32 4.5)' : undefined}>
      {/* A slim band, so it sits above the eyebrows rather than reading as one heavy brow. Off the head, there's none to see. */}
      {!tossed && <path d="M18 8.6 H46 V10.2 Q32 11.6 18 10.2 Z" fill={CAP.band} />}
      <path d="M32 -3 L57 4.5 L32 12 L7 4.5 Z" fill={CAP.board} stroke={CAP.rim} strokeWidth="1" strokeLinejoin="round" />
      <circle cx="32" cy="4.5" r="1.4" fill={CAP.tassel} />
      {tossed ? (
        <>
          <path d="M32 4.5 L50 6.5 Q55 9 58 6" fill="none" stroke={CAP.tassel} strokeWidth="1.2" strokeLinecap="round" />
          <path d="M57 4 L60.5 5.2 L59.4 9 L56 7.8 Z" fill={CAP.tassel} />
        </>
      ) : (
        <>
          <path d="M32 4.5 L50 7 L51 16" fill="none" stroke={CAP.tassel} strokeWidth="1.2" strokeLinecap="round" />
          <path d="M49.6 15 L52.4 15 L52.8 20 L49.2 20 Z" fill={CAP.tassel} />
        </>
      )}
    </g>
  );
}
