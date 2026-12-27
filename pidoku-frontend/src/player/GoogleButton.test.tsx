// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { signInWithGoogle, SignInError } from '../api/auth';
import { ApiError, sendFriendRequest } from '../api/client';
import { AddFriendPage } from '../friends/FriendsPage';
import { loadStreak, loadSupporterFlag, saveStreak } from '../storage/storage';
import { currentCosmetics, reloadCosmetics, setSupporter } from './cosmetics';
import { GoogleButton } from './GoogleButton';

// No test opens Google's window or calls the API: each says what they answer.
vi.mock('../api/auth', async (original) => ({ ...(await original<typeof import('../api/auth')>()), signInWithGoogle: vi.fn() }));
vi.mock('../api/client', async (original) => ({ ...(await original<typeof import('../api/client')>()), sendFriendRequest: vi.fn() }));

const googleAnswers = (result: 'linked' | 'switched' | 'canceled') => vi.mocked(signInWithGoogle).mockResolvedValue(result);

/** What this browser keeps about its player: a streak, and a supporter badge. */
const rememberPlayer = () => {
  saveStreak({ current: 12, best: 20, solvedToday: true, asOf: '2026-12-26' });
  setSupporter(true);
};

beforeEach(rememberPlayer);
afterEach(() => {
  cleanup();
  localStorage.clear();
  reloadCosmetics();
  vi.resetAllMocks();
});

describe('GoogleButton', () => {
  const signIn = () => {
    // What was kept by the time the page hears about it, since that's when it loads the new player.
    const onDone = vi.fn(() => ({ streak: loadStreak(), supporter: loadSupporterFlag(), shown: currentCosmetics().supporter }));
    render(<GoogleButton onDone={onDone} />);
    fireEvent.click(screen.getByRole('button', { name: 'Sign in with Google' }));
    return onDone;
  };

  it("forgets the old player's streak and badge before saying it switched accounts", async () => {
    googleAnswers('switched');
    const onDone = signIn();
    await waitFor(() => expect(onDone).toHaveBeenCalledWith('switched'));
    expect(onDone).toHaveReturnedWith({ streak: null, supporter: false, shown: false });
  });

  it('keeps them when the same player now has a Google account', async () => {
    googleAnswers('linked');
    const onDone = signIn();
    await waitFor(() => expect(onDone).toHaveBeenCalledWith('linked'));
    expect(onDone).toHaveReturnedWith({ streak: expect.objectContaining({ current: 12 }), supporter: true, shown: true });
  });

  it('does nothing when the player closes the Google window', async () => {
    googleAnswers('canceled');
    const onDone = signIn();
    await waitFor(() => expect(screen.getByRole<HTMLButtonElement>('button').disabled).toBe(false));
    expect(onDone).not.toHaveBeenCalled();
    expect(loadStreak()?.current).toBe(12);
  });

  it('says what went wrong, and can be tried again', async () => {
    vi.mocked(signInWithGoogle).mockRejectedValue(new SignInError("Couldn't reach Google."));
    const onDone = signIn();
    expect((await screen.findByRole('alert')).textContent).toBe("Couldn't reach Google.");
    expect(screen.getByRole<HTMLButtonElement>('button').disabled).toBe(false);
    expect(onDone).not.toHaveBeenCalled();
  });
});

describe('AddFriendPage', () => {
  it("doesn't keep the old player's streak when sending the request needed another account", async () => {
    googleAnswers('switched');
    vi.mocked(sendFriendRequest)
      .mockRejectedValueOnce(new ApiError('Sign in with Google to add friends.', 403))
      .mockResolvedValueOnce({ status: 'sent', friend: { id: 7, displayName: 'Ada', currentStreak: null } });
    render(
      <MemoryRouter initialEntries={['/f/ABCD2345']}>
        <Routes>
          <Route path="/f/:code" element={<AddFriendPage />} />
        </Routes>
      </MemoryRouter>,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Send friend request' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Sign in with Google' }));
    await screen.findByText('Request sent');
    expect(sendFriendRequest).toHaveBeenCalledTimes(2);
    expect(loadStreak()).toBeNull();
    expect(loadSupporterFlag()).toBe(false);
  });
});
