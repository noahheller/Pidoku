import { beforeEach, describe, expect, it } from 'vitest';
import { DEFAULT_COSMETICS, parseCosmetics, resolveCosmetics, type Cosmetics } from '../game/cosmetics';
import { stubLocalStorage } from '../storage/testStorage';
import { clearPlayerCaches, loadCosmetics, loadSupporterFlag, saveCosmetics, saveSupporterFlag } from './storage';

const fancy: Cosmetics = { theme: 'chalkboard', ink: 'teal', digitStyle: 'mono', celebration: 'pi-cascade' };

beforeEach(() => void stubLocalStorage());

describe('cosmetics', () => {
  it('saves the choices and the supporter flag', () => {
    expect(loadSupporterFlag()).toBe(false);
    saveCosmetics(fancy);
    saveSupporterFlag(true);
    expect(parseCosmetics(loadCosmetics())).toEqual(fancy);
    expect(loadSupporterFlag()).toBe(true);
  });

  it('forgets the supporter flag for another player, but keeps the choices', () => {
    saveCosmetics(fancy);
    saveSupporterFlag(true);
    clearPlayerCaches();
    expect(loadSupporterFlag()).toBe(false);
    expect(resolveCosmetics(parseCosmetics(loadCosmetics()), loadSupporterFlag())).toEqual(DEFAULT_COSMETICS);
  });
});
