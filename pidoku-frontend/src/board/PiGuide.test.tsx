import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { PiFace, PiSays } from './PiGuide';
import { DEFAULT_HAT, PI_HATS, PiHatContext, type PiHat } from './pi/hats';
import { PI_MOODS } from './pi/pi';

const HATS = Object.keys(PI_HATS) as PiHat[];

describe('Pi', () => {
  it.each(HATS.flatMap((hat) => PI_MOODS.map((mood) => [hat, mood] as const)))('wears the %s in the %s mood', (hat, mood) => {
    const svg = renderToStaticMarkup(<PiFace hat={hat} mood={mood} />);
    expect(svg).toContain(`data-hat="${hat}"`);
    expect(svg).toContain(`data-mood="${mood}"`);
  });

  it('wears the default hat unless told otherwise', () => {
    expect(renderToStaticMarkup(<PiFace />)).toContain(`data-hat="${DEFAULT_HAT}"`);
  });

  // Needs a second hat to tell the context's from the default.
  it.skipIf(HATS.length < 2)('takes its hat from PiHatContext, and a hat prop wins over it', () => {
    const hat = HATS.find((h) => h !== DEFAULT_HAT)!;
    const inContext = renderToStaticMarkup(
      <PiHatContext value={hat}>
        <PiSays>Hello</PiSays>
      </PiHatContext>,
    );
    expect(inContext).toContain(`data-hat="${hat}"`);
    const overridden = renderToStaticMarkup(
      <PiHatContext value={hat}>
        <PiSays hat={DEFAULT_HAT}>Hello</PiSays>
      </PiHatContext>,
    );
    expect(overridden).toContain(`data-hat="${DEFAULT_HAT}"`);
  });

  it('keeps what Pi says readable and the drawing hidden from screen readers', () => {
    const html = renderToStaticMarkup(<PiSays mood="oops">That 2 can’t go there.</PiSays>);
    expect(html).toContain('aria-hidden="true"');
    expect(html).toContain('That 2 can’t go there.');
  });
});
