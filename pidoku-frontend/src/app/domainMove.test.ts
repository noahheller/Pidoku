import { describe, expect, it } from 'vitest';
import { isOldHost, isSkipConfirmed, moveDecision, movedUrl, readMoved } from './domainMove';

describe('isOldHost', () => {
  it('knows the Firebase addresses', () => {
    expect(isOldHost('pidoku.web.app')).toBe(true);
    expect(isOldHost('pidoku.firebaseapp.com')).toBe(true);
    expect(isOldHost('PIDOKU.WEB.APP')).toBe(true);
  });

  it('leaves the new address and local development alone', () => {
    expect(isOldHost('pidoku.com')).toBe(false);
    expect(isOldHost('localhost')).toBe(false);
    expect(isOldHost('127.0.0.1')).toBe(false);
  });
});

describe('movedUrl', () => {
  it('keeps the page, its query and hash', () => {
    expect(movedUrl({ pathname: '/p/89TU533C', search: '?ref=share', hash: '#x' }, 'moved')).toBe('https://pidoku.com/p/89TU533C?ref=share&moved=1#x');
  });

  it('marks a skip', () => {
    expect(movedUrl({ pathname: '/', search: '', hash: '' }, 'skip')).toBe('https://pidoku.com/?moved=skip');
  });
});

describe('readMoved', () => {
  it('reads and removes the marker', () => {
    expect(readMoved('?ref=share&moved=1')).toEqual({ moved: 'moved', search: '?ref=share' });
    expect(readMoved('?moved=skip')).toEqual({ moved: 'skip', search: '' });
  });

  it('leaves other addresses as they are', () => {
    expect(readMoved('?ref=share')).toEqual({ moved: null, search: '?ref=share' });
    expect(readMoved('')).toEqual({ moved: null, search: '' });
  });
});

describe('moveDecision', () => {
  it('sends on a browser with nothing to lose', () => {
    expect(moveDecision(null)).toBe('redirect');
    expect(moveDecision({ isAnonymous: false })).toBe('redirect');
  });

  it('holds an anonymous player until they sign in', () => {
    expect(moveDecision({ isAnonymous: true })).toBe('ask');
  });
});

describe('isSkipConfirmed', () => {
  it('needs the phrase typed out', () => {
    expect(isSkipConfirmed('start over')).toBe(true);
    expect(isSkipConfirmed('  Start   Over ')).toBe(true);
    expect(isSkipConfirmed('')).toBe(false);
    expect(isSkipConfirmed('start')).toBe(false);
    expect(isSkipConfirmed('yes')).toBe(false);
  });
});
