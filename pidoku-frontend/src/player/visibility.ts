import { Globe, Lock, Users, type LucideIcon } from 'lucide-react';
import type { ProfileVisibility } from './api';

/** How each profile visibility is named and explained, in the order the setting lists them. */
export const VISIBILITY: Record<ProfileVisibility, { label: string; description: string; Icon: LucideIcon }> = {
  public: { label: 'Public', description: 'Any player signed in with Google can see it, e.g. from a leaderboard.', Icon: Globe },
  friends: { label: 'Friends only', description: 'Only your friends signed in with Google can see it.', Icon: Users },
  private: { label: 'Private', description: 'Only you can see it.', Icon: Lock },
};

const OPENNESS: readonly ProfileVisibility[] = ['private', 'friends', 'public'];

/**
 * Who actually sees the history: it's only shown on the profile, so it's never seen more widely
 * than the profile is.
 */
export function historyShownTo(profile: ProfileVisibility, history: ProfileVisibility): ProfileVisibility {
  return OPENNESS[Math.min(OPENNESS.indexOf(profile), OPENNESS.indexOf(history))];
}
