import { Check, Copy } from 'lucide-react';
import { useState, type Ref } from 'react';

interface CopyButtonProps {
  text: string;
  label?: string;
  copiedLabel?: string;
  /** It was copied some other way too, e.g. selected by hand, so the button says so. */
  copied?: boolean;
  onCopied?: () => void;
  className?: string;
  ref?: Ref<HTMLButtonElement>;
}

/**
 * Copies `text`, and says it did. Without access to the clipboard (an old browser, or not allowed)
 * it does nothing, so put the text on screen to be copied by hand.
 */
export function CopyButton({ text, label = 'Copy', copiedLabel = 'Copied', copied = false, onCopied, className = 'btn btn-plain btn-sm', ref }: CopyButtonProps) {
  const [pressed, setPressed] = useState(false);
  const done = copied || pressed;
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      setPressed(false);
      return;
    }
    setPressed(true);
    onCopied?.();
  };
  const Icon = done ? Check : Copy;
  return (
    <button ref={ref} type="button" className={className} onClick={copy}>
      <Icon className="size-4 shrink-0" aria-hidden="true" />
      {done ? copiedLabel : label}
    </button>
  );
}
