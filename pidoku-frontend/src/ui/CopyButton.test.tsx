// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { CopyButton } from './CopyButton';

const writeText = vi.fn<(text: string) => Promise<void>>();
// jsdom has no clipboard.
Object.defineProperty(navigator, 'clipboard', { value: { writeText } });

afterEach(() => {
  cleanup();
  vi.resetAllMocks();
});

describe('CopyButton', () => {
  it('copies the text, and says so', async () => {
    writeText.mockResolvedValue();
    const onCopied = vi.fn();
    render(<CopyButton text="https://pidoku.com/f/7KQ4M2XD" label="Copy link" copiedLabel="Link copied" onCopied={onCopied} />);
    fireEvent.click(screen.getByRole('button', { name: 'Copy link' }));
    await screen.findByRole('button', { name: 'Link copied' });
    expect(writeText).toHaveBeenCalledWith('https://pidoku.com/f/7KQ4M2XD');
    expect(onCopied).toHaveBeenCalledOnce();
  });

  it("doesn't say so when the browser won't let it", async () => {
    writeText.mockRejectedValue(new DOMException('Not allowed', 'NotAllowedError'));
    const onCopied = vi.fn();
    render(<CopyButton text="7KQ4M2XD" onCopied={onCopied} />);
    fireEvent.click(screen.getByRole('button', { name: 'Copy' }));
    await vi.waitFor(() => expect(writeText).toHaveBeenCalled());
    expect(screen.getByRole('button').textContent).toBe('Copy');
    expect(onCopied).not.toHaveBeenCalled();
  });

  it('says so when it was copied some other way', () => {
    render(<CopyButton text="7KQ4M2XD" copied />);
    expect(screen.getByRole('button').textContent).toBe('Copied');
  });
});
