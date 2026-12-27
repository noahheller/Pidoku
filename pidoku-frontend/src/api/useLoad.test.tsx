// @vitest-environment jsdom
import { act, cleanup, renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from './client';
import { useLoad } from './useLoad';

afterEach(cleanup);

/** Loads that answer when the test says so, by key. */
function server() {
  const waiting = new Map<string, { answer: (value: string) => void; refuse: (error: unknown) => void; signal: AbortSignal }>();
  const load = vi.fn((key: string, signal: AbortSignal) => new Promise<string>((answer, refuse) => waiting.set(key, { answer, refuse, signal })));
  return { load, at: (key: string) => waiting.get(key)! };
}

function render(load: (key: string, signal: AbortSignal) => Promise<string>, initial: string | null) {
  return renderHook(({ id }) => useLoad(id, (signal) => load(id!, signal)), { initialProps: { id: initial } });
}

describe('useLoad', () => {
  it('loads when the page opens, and only once however often it renders', async () => {
    const { load, at } = server();
    const { result, rerender } = render(load, 'a');
    expect(result.current.state).toEqual({ status: 'loading' });
    await act(async () => at('a').answer('Ada'));
    rerender({ id: 'a' });
    expect(result.current.state).toEqual({ status: 'loaded', value: 'Ada' });
    expect(load).toHaveBeenCalledOnce();
  });

  it('drops the old answer for a new key, even one that comes late', async () => {
    const { load, at } = server();
    const { result, rerender } = render(load, 'a');
    rerender({ id: 'b' });
    expect(at('a').signal.aborted).toBe(true);
    await act(async () => at('a').answer('Ada'));
    expect(result.current.state).toEqual({ status: 'loading' });
    await act(async () => at('b').answer('Bob'));
    expect(result.current.state).toEqual({ status: 'loaded', value: 'Bob' });
  });

  it('says what went wrong, and loads again when asked', async () => {
    const { load, at } = server();
    const { result } = render(load, 'a');
    const error = new ApiError('The server is busy.', 503);
    await act(async () => at('a').refuse(error));
    expect(result.current.state).toEqual({ status: 'failed', message: 'The server is busy.', error });
    act(() => result.current.reload());
    expect(result.current.state).toEqual({ status: 'loading' });
    await act(async () => at('a').answer('Ada'));
    expect(result.current.state).toEqual({ status: 'loaded', value: 'Ada' });
  });

  it('asks for nothing without a key', () => {
    const { load } = server();
    const { result } = render(load, null);
    expect(result.current.state).toEqual({ status: 'loading' });
    expect(load).not.toHaveBeenCalled();
  });

  it('changes what was loaded, but not before it is there', async () => {
    const { load, at } = server();
    const { result } = render(load, 'a');
    act(() => result.current.update((value) => `${value}!`));
    expect(result.current.state).toEqual({ status: 'loading' });
    await act(async () => at('a').answer('Ada'));
    act(() => result.current.update((value) => `${value}!`));
    expect(result.current.state).toEqual({ status: 'loaded', value: 'Ada!' });
  });
});
