#!/usr/bin/env bash
# Exports one player's kept solves, digit by digit, to try the Lab's digit cards on real logs.
# Meant for your own: these are the most personal thing kept about a supporter.
#
#   analysis/export-my-digits.sh <player id>
#
# The id is the number in the address of You > Your profile (/players/<id>). It asks for the prod
# connection string, without showing or saving it (or set PIDOKU_DB). Read-only. Writes
# analysis/data/my-digits.csv (gitignored): the solves the Lab would use, so the latest 100, each
# puzzle's first solve, no races.
set -euo pipefail

id="${1:-}"
if [[ ! "$id" =~ ^[0-9]+$ ]]; then
  echo "Usage: $0 <player id>   (the number in /players/<id>, from You > Your profile)" >&2
  exit 1
fi
command -v psql >/dev/null || { echo "psql isn't installed." >&2; exit 1; }

db="${PIDOKU_DB:-}"
if [[ -z "$db" ]]; then
  read -rsp "Prod connection string (hidden): " db
  echo
fi

cd "$(dirname "$0")"
mkdir -p data
out=data/my-digits.csv

# One line: \copy doesn't take more.
query="SELECT z.difficulty, z.size, z.givens, z.solution, a.completed_at, p.placements, p.hints, p.notes_passes FROM attempt_placements p JOIN attempts a ON a.id = p.attempt_id JOIN puzzles z ON z.id = a.puzzle_id WHERE a.player_id = $id AND a.party_id IS NULL AND NOT EXISTS (SELECT 1 FROM attempts e WHERE e.player_id = a.player_id AND e.puzzle_id = a.puzzle_id AND e.completed_at < a.completed_at) ORDER BY a.completed_at DESC LIMIT 100"

psql "$db" -X -q -v ON_ERROR_STOP=1 <<SQL
SET default_transaction_read_only = on;
\copy ($query) TO '$out' WITH (FORMAT csv, HEADER)
\echo
\echo Kept solves exported, and how many of them know when you filled in notes (digit speeds need those):
SELECT count(*) AS solves, count(notes_passes) AS notes_known FROM ($query) mine;
SQL
echo "Saved to analysis/$out"
