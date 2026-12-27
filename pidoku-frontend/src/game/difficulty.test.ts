import { describe, expect, it } from 'vitest';
import applicationProperties from '../../../pidoku-api/src/main/resources/application.properties?raw';
import difficultySource from '../../../pidoku-api/src/main/java/dev/noahheller/pidoku/pidokuapi/puzzle/Difficulty.java?raw';
import { DAILY_DIFFICULTIES, DIFFICULTIES } from './difficulty';

describe('the difficulties mirror the API', () => {
  it('has every one, in order', () => {
    const constants = [...difficultySource.matchAll(/^    ([A-Z]+)[,;]/gm)].map((m) => m[1].toLowerCase());
    expect(DIFFICULTIES).toEqual(constants);
  });

  it('has the ones with a daily, in order', () => {
    expect(applicationProperties).toContain(`pidoku.daily.difficulties=${DAILY_DIFFICULTIES.join(',')}\n`);
  });
});
