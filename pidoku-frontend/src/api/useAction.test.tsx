// @vitest-environment jsdom
import { act, cleanup, renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from './client';
import { useAction } from './useAction';

afterEach(cleanup);

/** Something the player asked for that finishes when the test says so. */
function pending() {
  let finish = () => {};
  let fail: (error: unknown) => void = () => {};
  const promise = new Promise<void>((resolve, reject) => {
    finish = resolve;
    fail = reject;
  });
  return { action: () => promise, finish, fail };
}

describe('useAction', () => {
  it('is busy until the action is done', async () => {
    const { result } = renderHook(() => useAction());
    const save = pending();
    expect(result.current.busy).toBe(false);
    act(() => result.current.run(save.action));
    expect(result.current.busy).toBe(true);
    await act(async () => save.finish());
    expect(result.current).toMatchObject({ busy: false, error: null });
  });

  it('says what the running action is on', async () => {
    const { result } = renderHook(() => useAction<number>());
    const accept = pending();
    expect(result.current.busyWith).toBeNull();
    act(() => result.current.run(accept.action, 7));
    expect(result.current.busyWith).toBe(7);
    await act(async () => accept.finish());
    expect(result.current.busyWith).toBeNull();
  });

  it('shows why it failed, until it is tried again or cleared', async () => {
    const { result } = renderHook(() => useAction());
    const refused = () => Promise.reject(new ApiError("That name isn't allowed.", 400));
    await act(async () => result.current.run(refused));
    expect(result.current).toMatchObject({ busy: false, error: "That name isn't allowed." });

    const again = pending();
    act(() => result.current.run(again.action));
    expect(result.current.error).toBeNull();
    await act(async () => again.finish());

    await act(async () => result.current.run(refused));
    act(() => result.current.clearError());
    expect(result.current.error).toBeNull();
  });

  it('counts what the page does with the answer as part of the action', async () => {
    const { result } = renderHook(() => useAction());
    await act(async () =>
      result.current.run(() =>
        Promise.resolve().then(() => {
          throw new Error('The answer made no sense.');
        }),
      ),
    );
    expect(result.current.error).toBe('The answer made no sense.');
  });

  it('stays busy with the newest action when an older one ends first', async () => {
    const { result } = renderHook(() => useAction<string>());
    const [ada, bob] = [pending(), pending()];
    act(() => result.current.run(ada.action, 'Ada'));
    act(() => result.current.run(bob.action, 'Bob'));
    await act(async () => ada.fail(new Error('Ada took it back.')));
    expect(result.current).toMatchObject({ busy: true, busyWith: 'Bob', error: 'Ada took it back.' });
    await act(async () => bob.finish());
    expect(result.current).toMatchObject({ busy: false, error: 'Ada took it back.' });
  });

  it('starts the action at once, as a browser only opens a window straight after a click', () => {
    const { result } = renderHook(() => useAction());
    const open = vi.fn(() => Promise.resolve());
    act(() => {
      result.current.run(open);
      expect(open).toHaveBeenCalledOnce();
    });
  });
});
