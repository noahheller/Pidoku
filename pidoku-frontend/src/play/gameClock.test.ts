import { describe, expect, it } from 'vitest';
import { gameClock } from './gameClock';

describe('gameClock', () => {
  /** A clock, and the time it is told. */
  const at = (start: number) => {
    const time = { now: start };
    return { time, clock: gameClock(() => time.now) };
  };

  it('gives the time since it was last asked, and none of it twice', () => {
    const { time, clock } = at(1_000);
    clock.start();
    time.now = 1_250.5;
    expect(clock.take()).toBe(250.5);
    expect(clock.take()).toBe(0);
    time.now = 2_000;
    expect(clock.take()).toBe(749.5);
  });

  it('gives what was left when it stops, and nothing until it starts again', () => {
    const { time, clock } = at(0);
    expect(clock.take()).toBe(0);
    clock.start();
    time.now = 400;
    expect(clock.stop()).toBe(400);
    time.now = 60_000;
    expect([clock.take(), clock.stop()]).toEqual([0, 0]);
    clock.start();
    time.now = 60_100;
    expect(clock.take()).toBe(100);
  });

  it('never runs backward', () => {
    const { time, clock } = at(500);
    clock.start();
    time.now = 400;
    expect(clock.take()).toBe(0);
  });
});
