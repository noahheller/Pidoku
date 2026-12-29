import { useEffect } from 'react';
import { hasLockedChoice } from '../game/cosmetics';
import { fetchPlayer } from '../player/api';
import { currentCosmetics, setSupporter } from '../player/cosmetics';
import { hasAccount } from '../storage/account';

/**
 * Supporter-only looks (game/cosmetics.ts) show from what this browser last heard, so they're
 * there right away and offline. When some are chosen, asks the API once a visit whether the
 * badge is still there (it isn't for another player signed in here, say). Nobody else is asked:
 * a supporter picks their looks on /me/look, which says so itself.
 */
export function useSupporterCheck() {
  useEffect(() => {
    if (!hasLockedChoice(currentCosmetics().chosen) || !hasAccount()) return;
    const controller = new AbortController();
    fetchPlayer(controller.signal)
      .then((player) => setSupporter(player.supporterSince !== null))
      .catch(() => {
        // Offline or the API's down: keep what was known.
      });
    return () => controller.abort();
  }, []);
}
