import { nameOrAnonymous } from '../game/format';

/** Another player's name in a list, set apart when they haven't picked one. */
export function PlayerName({ name }: { name: string | null }) {
  return name === null ? <span className="text-base-content/60 italic">{nameOrAnonymous(name)}</span> : <>{name}</>;
}
