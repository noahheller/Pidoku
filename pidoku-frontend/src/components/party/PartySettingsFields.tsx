import { Handshake, NotebookPen, Plus, Swords, Trash2 } from 'lucide-react';
import type { PartyMode } from '../../api/client';
import { DIFFICULTIES, type Difficulty } from '../../game/difficulty';
import { MAX_PARTY_PUZZLES } from '../../game/party';
import { Card } from '../../ui/Card';

const MODES: { mode: PartyMode; icon: typeof Swords; title: string; text: string }[] = [
  { mode: 'race', icon: Swords, title: 'Race', text: 'Everyone gets the same puzzles at the same moment. Fastest to finish wins.' },
  { mode: 'coop', icon: Handshake, title: 'Co-op', text: 'Everyone fills the same boards together, as a team.' },
];

export interface PartySettings {
  mode: PartyMode;
  difficulties: Difficulty[];
  /** Co-op: the team shares one set of notes. */
  sharedNotes: boolean;
}

/**
 * A party's mode, its one to three puzzles' difficulties and, for co-op, whether notes are shared:
 * for hosting one, and for changing a lobby's.
 */
export function PartySettingsFields({ value, onChange }: { value: PartySettings; onChange: (settings: PartySettings) => void }) {
  const { mode, difficulties } = value;
  const setDifficulties = (ds: Difficulty[]) => onChange({ ...value, difficulties: ds });
  const setAt = (i: number, d: Difficulty) => setDifficulties(difficulties.map((x, j) => (j === i ? d : x)));
  return (
    <>
      <Card title="How you'll play">
        <div className="grid gap-2 sm:grid-cols-2" role="radiogroup" aria-label="Mode">
          {MODES.map(({ mode: m, icon: Icon, title, text }) => (
            <label key={m} className={`flex cursor-pointer gap-3 rounded-box border p-3 ${mode === m ? 'border-primary bg-primary/10' : 'border-base-300'}`}>
              <input type="radio" name="mode" className="radio radio-primary radio-sm mt-0.5" checked={mode === m} onChange={() => onChange({ ...value, mode: m })} />
              <span className="grid gap-1">
                <span className="flex items-center gap-1.5 font-semibold">
                  <Icon className="size-4" aria-hidden="true" /> {title}
                </span>
                <span className="text-sm text-base-content/70">{text}</span>
              </span>
            </label>
          ))}
        </div>
        {mode === 'coop' && (
          <label className="flex cursor-pointer items-start gap-3">
            <input type="checkbox" className="toggle toggle-primary toggle-sm mt-0.5" checked={value.sharedNotes} onChange={(e) => onChange({ ...value, sharedNotes: e.target.checked })} />
            <span className="grid gap-0.5">
              <span className="flex items-center gap-1.5 font-semibold">
                <NotebookPen className="size-4" aria-hidden="true" /> Share notes
              </span>
              <span className="text-sm text-base-content/70">Everyone sees and edits the same notes. Off, each player keeps their own.</span>
            </span>
          </label>
        )}
      </Card>
      <Card title="Puzzles">
        <ol className="grid gap-2">
          {difficulties.map((d, i) => (
            <li key={i} className="flex items-center gap-2">
              <label className="flex flex-1 items-center gap-3">
                <span className="w-20 text-sm text-base-content/70">Puzzle {i + 1}</span>
                <select className="select select-sm flex-1" aria-label={`Puzzle ${i + 1} difficulty`} value={d} onChange={(e) => setAt(i, e.target.value as Difficulty)}>
                  {DIFFICULTIES.map((x) => (
                    <option key={x} value={x}>
                      {x[0].toUpperCase() + x.slice(1)}
                    </option>
                  ))}
                </select>
              </label>
              {difficulties.length > 1 && (
                <button type="button" className="btn btn-ghost btn-sm btn-square" aria-label={`Remove puzzle ${i + 1}`} onClick={() => setDifficulties(difficulties.filter((_, j) => j !== i))}>
                  <Trash2 className="size-4" aria-hidden="true" />
                </button>
              )}
            </li>
          ))}
        </ol>
        {difficulties.length < MAX_PARTY_PUZZLES && (
          <button type="button" className="btn btn-plain btn-sm w-fit" onClick={() => setDifficulties([...difficulties, difficulties.at(-1)!])}>
            <Plus className="size-4" aria-hidden="true" /> Add a puzzle
          </button>
        )}
      </Card>
    </>
  );
}
