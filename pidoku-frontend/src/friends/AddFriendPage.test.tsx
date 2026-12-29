// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { signInWithGoogle } from '../api/auth';
import { ApiError } from '../api/http';
import { reloadCosmetics, setSupporter } from '../player/cosmetics';
import { loadStreak, loadSupporterFlag, saveStreak } from '../player/storage';
import { sendFriendRequest } from './api';
import { AddFriendPage } from './AddFriendPage';

// No test opens Google's window or calls the API: each says what they answer.
vi.mock('../api/auth', async (original) => ({ ...(await original<typeof import('../api/auth')>()), signInWithGoogle: vi.fn() }));
vi.mock('./api', async (original) => ({ ...(await original<typeof import('./api')>()), sendFriendRequest: vi.fn() }));

afterEach(() => {
  cleanup();
  localStorage.clear();
  reloadCosmetics();
  vi.resetAllMocks();
});

describe('AddFriendPage', () => {
  it("doesn't keep the old player's streak when sending the request needed another account", async () => {
    saveStreak({ current: 12, best: 20, solvedToday: true, asOf: '2026-12-26' });
    setSupporter(true);
    vi.mocked(signInWithGoogle).mockResolvedValue('switched');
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
