import { clearPlayerCaches } from '../storage/storage';
import { reloadCosmetics } from './cosmetics';

/**
 * Another player is signed in here now, so what this browser kept about the old one (their streak,
 * their supporter badge and the looks it unlocks) no longer applies. GoogleButton calls it when
 * signing in switches accounts, so the pages showing the button only have to load themselves again.
 */
export function forgetPlayer(): void {
  clearPlayerCaches();
  reloadCosmetics();
}
