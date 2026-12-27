import { Share2 } from 'lucide-react';

/** The phone's share sheet, where there is one, to send something into a group chat. Put a CopyButton next to it. */
export function ShareButton({ data, tone = 'btn-primary', onShared }: { data: ShareData; tone?: 'btn-primary' | 'btn-plain'; onShared?: () => void }) {
  if (typeof navigator.share !== 'function') return null;
  const share = () => {
    navigator.share(data).then(onShared, () => {
      // Closed the share sheet, or sharing isn't allowed: Copy is right next to it.
    });
  };
  return (
    <button type="button" className={`btn btn-sm ${tone}`} onClick={share}>
      <Share2 className="size-4 shrink-0" aria-hidden="true" /> Share
    </button>
  );
}
