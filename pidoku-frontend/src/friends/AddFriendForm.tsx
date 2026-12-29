import { UserPlus } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { useAction } from '../api/useAction';
import { nameOrAnonymous } from '../game/format';
import { ErrorText } from '../ui/ErrorText';
import { Spinner } from '../ui/Spinner';
import { sendFriendRequest, type SentRequest } from './api';

/** Sends a friend request to whoever has the code typed in. */
export function AddFriendForm({ onSent }: { onSent: (sent: SentRequest) => void }) {
  const [code, setCode] = useState('');
  const [done, setDone] = useState<string | null>(null);
  const { busy, error, run } = useAction();

  const add = (e: FormEvent) => {
    e.preventDefault();
    setDone(null);
    run(async () => {
      const sent = await sendFriendRequest({ friendCode: code });
      onSent(sent);
      setCode('');
      const name = nameOrAnonymous(sent.friend.displayName);
      setDone(sent.status === 'friends' ? `${name} is now your friend.` : `Request sent. You'll be friends once ${name} accepts.`);
    });
  };

  return (
    <form className="grid gap-2" onSubmit={add}>
      <label htmlFor="friend-code" className="text-sm font-semibold">
        Add a friend by code
      </label>
      <div className="flex gap-2">
        {/* text-base (16px) so iOS doesn't zoom in when the field is focused. */}
        <input
          id="friend-code"
          className="input min-w-0 flex-1 font-mono text-base uppercase placeholder:font-sans placeholder:normal-case"
          value={code}
          onChange={(e) => setCode(e.target.value)}
          maxLength={12}
          autoComplete="off"
          autoCapitalize="characters"
          spellCheck={false}
          placeholder="e.g. 7KQ4M2XD"
        />
        <button type="submit" className="btn btn-plain" disabled={busy || !code.trim()}>
          {busy ? <Spinner /> : <UserPlus className="size-4" aria-hidden="true" />} Send request
        </button>
      </div>
      <ErrorText>{error}</ErrorText>
      {done && (
        <p className="text-sm text-success wrap-anywhere" role="status">
          {done}
        </p>
      )}
    </form>
  );
}
