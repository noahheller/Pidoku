import { read, write } from '../storage/local';

const LEADERBOARD_SCOPE_KEY = 'pidoku:leaderboard-scope';
const LEADERBOARD_RANKING_KEY = 'pidoku:leaderboard-ranking';
const LEADERBOARD_AUTO_NOTES_KEY = 'pidoku:leaderboard-auto-notes';

/** Which leaderboard the player last looked at: everyone's times or just friends'. */
export type LeaderboardScope = 'everyone' | 'friends';

export function loadLeaderboardScope(): LeaderboardScope {
  return read<LeaderboardScope>(LEADERBOARD_SCOPE_KEY) === 'friends' ? 'friends' : 'everyone';
}

export function saveLeaderboardScope(scope: LeaderboardScope): void {
  write(LEADERBOARD_SCOPE_KEY, scope);
}

/** How the leaderboard was last ranked: fastest overall, or fastest with no mistakes. */
export type LeaderboardRanking = 'fastest' | 'clean';

export function loadLeaderboardRanking(): LeaderboardRanking {
  return read<LeaderboardRanking>(LEADERBOARD_RANKING_KEY) === 'clean' ? 'clean' : 'fastest';
}

export function saveLeaderboardRanking(ranking: LeaderboardRanking): void {
  write(LEADERBOARD_RANKING_KEY, ranking);
}

/** Whether the leaderboard last showed solves that used Auto notes; hidden until the player shows them. */
export function loadLeaderboardShowAutoNotes(): boolean {
  return read<boolean>(LEADERBOARD_AUTO_NOTES_KEY) === true;
}

export function saveLeaderboardShowAutoNotes(show: boolean): void {
  write(LEADERBOARD_AUTO_NOTES_KEY, show);
}
