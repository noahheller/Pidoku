# Development guide

How to run, test, build and deploy Pidoku. For an overview of the project, see the
[README](../README.md); for the REST endpoints, see [API.md](API.md).

## Running locally

Requirements: JDK 25, Node 26 (`.nvmrc`), and Docker (for API tests and the container image).

The quickest way to play locally, once `pidoku-api/.env` points at the Neon `dev` branch (see
[Neon dev branch](#neon-dev-branch)):

```bash
scripts/dev.sh              # API on :8080 + frontend on http://localhost:5173; Ctrl+C stops both
scripts/dev.sh --generate   # first fills the dev database with puzzles, then the same
```

Or run the pieces yourself:

```bash
./gradlew build                 # builds and tests the engine and API (API tests use Testcontainers)
./gradlew :pidoku-api:bootRun   # runs the API
cd pidoku-frontend && npm install && npm run dev
cd pidoku-frontend && npm test  # frontend game-logic tests (Vitest)
cd pidoku-frontend && npm run e2e  # end-to-end tests (Playwright; see pidoku-frontend/e2e/README.md)
```

The frontend gets its puzzles from the API (the Vite dev server proxies `/api` to `:8080`). When
the API can't be reached, it offers the puzzles bundled in `pidoku-frontend/src/puzzles/*.json`
instead: the `*-stats.json` files the engine's `Main` writes to `output/`. Copy a new one in as
`NN-difficulty.json` to try it. Game progress is saved in localStorage.

The API reads its database settings from environment variables, or from a gitignored
`pidoku-api/.env` file in `.properties` format:

```properties
DATABASE_URL=jdbc:postgresql://<neon-pooled-host>/pidoku?sslmode=require
DATABASE_DIRECT_URL=jdbc:postgresql://<neon-direct-host>/pidoku?sslmode=require
DATABASE_USER=...
DATABASE_PASSWORD=...
```

The app's queries use the pooled connection (`DATABASE_URL`, host ending in `-pooler`). Flyway
migrations use the direct one (`DATABASE_DIRECT_URL`, the same host without `-pooler`): the
migration lock needs one connection for the whole migration, and the pooler only lends a
connection for a single transaction. If `DATABASE_DIRECT_URL` isn't set, Flyway falls back to
`DATABASE_URL`.

### Generator job

Puzzles are generated ahead of time and stored, not generated per request. The generator job
fills the daily puzzles for the next `pidoku.generator.daily-days-ahead` days with newly generated
puzzles, then tops up the random pool (`pidoku.generator.pool-size-per-difficulty` puzzles of
each difficulty that even its most active player hasn't started, so the pool grows as people play).
Dailies never come from the pool, so no one can have played one already. It's the same
application run with the `generator` profile: no web server, it does its work and exits.

```bash
./gradlew :pidoku-api:bootRun --args='--spring.profiles.active=generator'
```

Settings live in `pidoku-api/src/main/resources/application.properties`, including the
difficulties of each day's daily puzzles (`pidoku.daily.difficulties`, easy to fiendish).

### Database migrations

Flyway owns the schema. Migrations live in `pidoku-api/src/main/resources/db/migration` and run
when the application starts. Hibernate only checks that the entities match the schema
(`ddl-auto=validate`), so a schema change always needs a migration.

- **Never edit a migration that has run on a shared database.** Flyway stores a checksum of each
  migration it applies, and refuses to start if a file changed afterward. To change the schema,
  add the next version instead, e.g. `V3__create_players.sql`, even for a one-line fix.
- Don't use `flyway repair` to get past a checksum mismatch. It only updates the stored checksum,
  so the database keeps the old schema while Flyway believes it has the new one.
- The tests run every migration against a fresh Postgres in Docker, so `./gradlew build` catches a
  migration that doesn't apply or doesn't match the entities.

### Neon dev branch

A Neon branch is a cheap, copy-on-write copy of a database. Develop against a `dev` branch, and
keep the `main` branch for the deployed app, so trying out migrations locally can't break
production.

1. In the Neon console, open the project, go to **Branches → New branch**, name it `dev`, and
   choose `main` as its parent.
2. Open **Connect** on the `dev` branch and copy the **pooled** connection string. It looks like
   `postgresql://<user>:<password>@<host>-pooler.<region>.aws.neon.tech/<db>?sslmode=require`.
3. Put it in `pidoku-api/.env`, split into a JDBC URL (no credentials) plus the user and password:

   ```properties
   DATABASE_URL=jdbc:postgresql://<host>-pooler.<region>.aws.neon.tech/<db>?sslmode=require
   DATABASE_DIRECT_URL=jdbc:postgresql://<host>.<region>.aws.neon.tech/<db>?sslmode=require
   DATABASE_USER=<user>
   DATABASE_PASSWORD=<password>
   ```

To start over on `dev`, for example after a migration you were still editing has run there, use
**Reset from parent** on the branch. It goes back to a copy of `main`, and the next startup
re-applies your migrations. Run the generator job afterward if you need puzzles in it.

### Container image

The API and the generator job ship as one image, built with Jib. The job is the same image run
with `SPRING_PROFILES_ACTIVE=generator`.

```bash
scripts/build-image.sh            # builds pidoku-api:latest into the local Docker daemon
scripts/build-image.sh IMAGE      # also pushes it, e.g. <region>-docker.pkg.dev/<project>/<repo>/pidoku-api:<sha>
```

The image includes a JVM AOT cache (JDK 25), which stores the classes the JVM loaded and linked
during a training run, so cold starts on Cloud Run skip most of that work. The script builds the
image, runs it against a throwaway Postgres (seeded with a few generated puzzles) while it serves a
round of typical requests, records the cache when it stops, rebuilds the image with the cache, then
checks the result with `-XX:AOTMode=on`, which fails rather than silently ignoring a cache that
doesn't match.

The Cloud Run service also runs Spring AOT code (`processAot`, built with the `api` profile) and
touches no database while starting: it doesn't migrate or check the schema, and it opens its first
connection on a background thread. It gets this by setting
`JAVA_TOOL_OPTIONS=-Dspring.aot.enabled=true`; the generator job, tests and `scripts/dev.sh` run
without it. Measured locally on one CPU against a local Postgres: ready in about 3.5 s instead of
5 s, and the first request answered after about 4 s instead of 6 s.

Things that keep the cache valid (see `pidoku-api/build.gradle`):
- The base image is pinned by digest. A cache only works with the exact JDK build that made it.
- Jib's `packaged` mode puts the app on the classpath as a JAR. The cache can't use class directories.
- The JVM flags (Serial GC, compact object headers) are fixed in the image, so the training run and
  production always match. Changing them means rebuilding with the script.

`./gradlew :pidoku-api:jibDockerBuild` still builds an image without a cache, which is quicker for
trying out changes.

## Sign-in

Every visitor is signed in anonymously with Firebase Authentication: no sign-up, just a uid that
stays with the browser. The frontend sends the account's ID token to the API, which checks it
against Google's public keys and creates the `players` row on first use. Opening a puzzle from the
API starts an attempt (for a daily, pressing Start does) and solving it completes it, so solve
times are measured by the server.

The Firebase project is set up for this (to repeat it in another project):

1. Enable the **Anonymous** provider: Firebase console → Authentication → Sign-in method.
2. Register a web app and print its config:

   ```bash
   firebase apps:create WEB pidoku-web --project pidoku
   firebase apps:sdkconfig WEB --project pidoku
   ```

3. Put that config in `pidoku-frontend/src/api/firebaseConfig.ts`. It isn't secret. Set to
   `null`, the game plays signed out and nothing is recorded.

The API needs no credentials for this. It accepts tokens issued for the Firebase project in
`pidoku.firebase.project-id` (`application.properties`).

## Ko-fi supporters

A tip on Ko-fi gives the player a supporter badge on leaderboards. The player asks the app for a
single-use code (You → Support Pidoku, `/me/support`) and pastes it into the tip's message; Ko-fi's webhook
calls the API, which matches the code (`supporter/SupporterService`). Nothing Ko-fi knows about the
payer is stored: `kofi_payments` holds the transaction id and, once linked, the player.

Setting it up (once):

1. Set `KOFI_URL` in `pidoku-frontend/src/player/support.ts` to the Ko-fi page. While it's `null` the
   Support card stays hidden.
2. Ko-fi → Settings → API → Webhooks: set the URL to `https://<site>/api/kofi/webhook` (Firebase
   Hosting passes `/api/**` to Cloud Run) and copy the verification token.
3. Store the token and attach it to the service (CI leaves service secrets as they are):

   ```bash
   printf '%s' '<token>' | gcloud secrets create kofi-verification-token --project pidoku --data-file=-
   gcloud secrets add-iam-policy-binding kofi-verification-token --project pidoku \
       --member="serviceAccount:<the service's account>" --role=roles/secretmanager.secretAccessor
   gcloud run services update pidoku-api-service --project pidoku --region us-east4 \
       --update-secrets KOFI_VERIFICATION_TOKEN=kofi-verification-token:latest
   ```

   Until the variable is set the webhook answers 404, so this can come after the deploy.
4. Use **Send Test** in Ko-fi's webhook settings and check the service's logs for
   `Ko-fi payment ...: UNMATCHED` (the test has no code).

5. To require a minimum tip for the badge, set it on Ko-fi. The webhook accepts any amount that
   arrives and never reads or stores it.

Locally, `bootTestRun` accepts the token `test-kofi-token`:

```bash
curl -X POST localhost:8181/api/kofi/webhook --data-urlencode \
  'data={"verification_token":"test-kofi-token","kofi_transaction_id":"tx-local-1","message":"PI-XXXXXXXX"}'
```

A tip without a valid code (none in the message, or expired) is kept with `player_id` null. To link
it by hand, take the transaction id from the Ko-fi dashboard and the player's id from their profile
link (`/players/{id}`), then on the database:

```sql
BEGIN;
UPDATE kofi_payments SET player_id = <id> WHERE transaction_id = '<transaction id>' AND player_id IS NULL;
UPDATE players SET supporter_since = COALESCE(supporter_since, now()), supporter_until = NULL WHERE id = <id>;
COMMIT;
```

If the token ever leaks (in a log, a screenshot), regenerate it in Ko-fi and add a new secret
version; the next revision picks it up. A leaked token can only hand out badges, which never
affect the ranking: unwanted ones can be cleared with `supporter_since = NULL`.

## Banning a cheater

A shadow ban (`players.banned_at`, V20) hides a player from everyone but themselves: they're
left out of every leaderboard and daily summary, their profile and history look private, and
friends' puzzle histories leave out their times. To the banned player nothing changes, so
they have no reason to start over with a new account. They stay in friends' lists, and they can
still be added by friend code.

Find the player by the name on the leaderboard, or by the id in their profile link
(`/players/{id}`). Then, on the database:

```sql
SELECT id, firebase_uid, display_name, created_at FROM players WHERE display_name = '<name>';
UPDATE players SET banned_at = now() WHERE id = <id>;   -- ban
UPDATE players SET banned_at = NULL WHERE id = <id>;    -- lift the ban
```

It takes effect on the next request: leaderboards and summaries aren't cached. If a banned
anonymous player signs in with Google, the ban moves to the Google account along with their
solves.

## Marking Google players (V21 backfill)

Leaderboards rank only players with `players.google_at` (V21). The API sets it the first time it
sees a Google token for a player, so players who signed in with Google before V21 are hidden from
everyone else until their next visit. To mark them all at once, after V21 is deployed:

```bash
scripts/backfill-google-at.sh > backfill.sql   # needs `firebase login`; exports Firebase Auth users
```

Then run `backfill.sql` on the database. It only fills in `google_at` where it's null, so it's
safe to run again. The Auth export holds email addresses, so the script keeps it in a temporary
directory and deletes it on exit; the SQL holds only uids.

## Deploying by hand

CI/CD normally does this: GitHub Actions (`.github/workflows/ci.yml`) tests every pull request
and deploys every merge to main. To deploy by hand anyway, run this from the repository root with
`gcloud` and `firebase` signed in:

```bash
./gradlew build && (cd pidoku-frontend && npm run lint && npm test)

IMAGE=us-east4-docker.pkg.dev/pidoku/pidoku-repository/pidoku-api:$(git rev-parse --short HEAD)
scripts/build-image.sh "$IMAGE"
gcloud run jobs update pidoku-api --project pidoku --region us-east4 --image "$IMAGE"
gcloud run jobs execute pidoku-api --project pidoku --region us-east4 \
    --update-env-vars SPRING_PROFILES_ACTIVE=migrate --wait   # database migrations
gcloud run deploy pidoku-api-service --project pidoku --region us-east4 --image "$IMAGE" \
    --execution-environment gen2 --update-env-vars JAVA_TOOL_OPTIONS=-Dspring.aot.enabled=true \
    --startup-probe=httpGet.path=/actuator/health/readiness,httpGet.port=8080,periodSeconds=1,timeoutSeconds=1,failureThreshold=120 \
    --readiness-probe=""   # the same settings as CI; see the comments in ci.yml
firebase deploy --only hosting --project pidoku   # builds the frontend first
```

Migrations go first, because the service doesn't run them on startup. Then the API, because the
frontend may call endpoints the old API doesn't have.
