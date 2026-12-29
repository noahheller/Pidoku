/**
 * Checks the Lab's odds machine against real solves: for each solve of each player, what chance did
 * it give, going only by the solves before it? If it's honest, about 10% of solves come in under its
 * 10% time, half under its 50% time, and so on.
 *
 *   psql "<prod connection string>" -v ON_ERROR_STOP=1 -f analysis/export.sql   (from the repo root)
 *   node scripts/odds-check.mjs                                                 (from pidoku-frontend)
 *
 * Prints totals only. Run it after changing fitLearning or outlook in src/stats/lab/lab.ts.
 */
import { existsSync, readFileSync } from 'node:fs';
import { runnerImport } from 'vite';

const DATA = new URL('../../analysis/data/', import.meta.url);
if (!existsSync(new URL('attempts.csv', DATA))) {
  console.error('No analysis/data/attempts.csv: run analysis/export.sql first.');
  process.exit(1);
}

/** Rows of a CSV as psql writes it: quoted fields may hold commas, line breaks and doubled quotes. */
function rows(file) {
  const table = [[]];
  let field = '';
  let quoted = false;
  const text = readFileSync(new URL(file, DATA), 'utf8');
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c !== '"') field += c;
      else if (text[i + 1] === '"') field += text[++i];
      else quoted = false;
    } else if (c === '"') quoted = true;
    else if (c === ',' || c === '\n') {
      table[table.length - 1].push(field);
      field = '';
      if (c === '\n') table.push([]);
    } else field += c;
  }
  const [head, ...body] = table.filter((r) => r.length > 1);
  return body.map((r) => Object.fromEntries(head.map((name, i) => [name, r[i]])));
}

const { module: lab } = await runnerImport('./src/stats/lab/lab.ts');
const difficulty = new Map(rows('puzzles.csv').map((p) => [p.id, p.difficulty.toLowerCase()]));
const players = new Map();
const seen = new Set();
for (const a of rows('attempts.csv').filter((r) => r.completed_at).sort((x, y) => (x.completed_at < y.completed_at ? -1 : 1))) {
  const key = `${a.player_id}/${a.puzzle_id}`;
  const solve = { difficulty: difficulty.get(a.puzzle_id), gameMs: Number(a.active_ms || a.elapsed_ms), hintsUsed: Number(a.hints_used), autoNotes: a.auto_notes_used === 't', race: Boolean(a.party_id), counts: !seen.has(key) };
  seen.add(key);
  players.set(a.player_id, [...(players.get(a.player_id) ?? []), solve]);
}

const chances = [];
const perPlayer = [];
for (const solves of players.values()) {
  const own = lab.learningSolves(solves);
  const before = chances.length;
  for (let i = 0; i < own.length; i++) {
    const fit = lab.fitLearning(own.slice(0, i));
    const o = fit && lab.outlook(fit, own[i].difficulty);
    if (o) chances.push(lab.chanceUnder(o, own[i].gameMs));
  }
  if (chances.length > before) perPlayer.push(chances.length - before);
}
console.log(`${chances.length} solves predicted, from ${perPlayer.length} players (${perPlayer.sort((a, b) => b - a).join(', ')})`);
for (const p of [0.1, 0.25, 0.5, 0.75, 0.9]) {
  const under = chances.filter((c) => c <= p).length / chances.length;
  // Two standard errors, as if the solves were independent (they aren't quite).
  const give = 2 * Math.sqrt((p * (1 - p)) / chances.length);
  console.log(`under its ${String(p * 100).padStart(2)}% time: ${(under * 100).toFixed(0).padStart(3)}%  (expect ${((p - give) * 100).toFixed(0)}–${((p + give) * 100).toFixed(0)})`);
}
