// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from '../api/http';
import { fetchPlayer, updateDisplayName, type Player } from '../player/api';
import { YouPage } from './YouPage';

vi.mock('../api/auth', async (original) => ({ ...(await original<typeof import('../api/auth')>()), currentAccount: vi.fn(async () => ({ isAnonymous: true, email: null })) }));
vi.mock('../player/api', async (original) => ({ ...(await original<typeof import('../player/api')>()), fetchPlayer: vi.fn(), updateDisplayName: vi.fn() }));

const player: Player = {
  id: 1,
  displayName: 'Ada',
  friendCode: '7KQ4M2XD',
  profileVisibility: 'friends',
  historyVisibility: 'friends',
  createdAt: '2026-10-01T00:00:00Z',
  supporterSince: null,
  google: true,
};

beforeEach(() => vi.mocked(fetchPlayer).mockResolvedValue(player));
afterEach(() => {
  cleanup();
  localStorage.clear();
  vi.clearAllMocks();
});

const rename = async (to: string) => {
  render(
    <MemoryRouter>
      <YouPage />
    </MemoryRouter>,
  );
  const field = await screen.findByRole<HTMLInputElement>('textbox');
  expect(field.value).toBe('Ada');
  fireEvent.change(field, { target: { value: to } });
  fireEvent.click(screen.getByRole('button', { name: 'Save' }));
  return field;
};

describe('the name on /me', () => {
  it('says it was saved, and shows it as the server has it', async () => {
    vi.mocked(updateDisplayName).mockResolvedValue({ ...player, displayName: 'Ada L' });
    const field = await rename('  Ada L ');
    expect((await screen.findByRole('status')).textContent).toBe('Saved. Friends and leaderboards show this name.');
    expect(field.value).toBe('Ada L');
    expect(screen.getByRole<HTMLButtonElement>('button', { name: 'Save' }).disabled).toBe(true);
  });

  it("says why it wasn't, and keeps what was typed", async () => {
    vi.mocked(updateDisplayName).mockRejectedValue(new ApiError("That name isn't allowed.", 400));
    const field = await rename('Nope');
    expect((await screen.findByRole('alert')).textContent).toBe("That name isn't allowed.");
    expect(field.value).toBe('Nope');
  });
});
