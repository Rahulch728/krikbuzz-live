# Architecture

Krikbuzz Live is a small system with five parts: a web client, an API with a WebSocket hub, a ball simulator, a PostgreSQL database and an LLM. The API, the WebSocket hub and the simulator run in one Node.js process.

```
 Browser (React, Vercel)
    |  HTTPS (REST)            |  WebSocket /ws?matchId=demo&since=<seq>
    v                          v
 +-----------------------------------------------+
 |  Node.js process (Render)                     |
 |                                               |
 |   Express API  --->  WebSocket hub            |
 |        ^                  ^                   |
 |        |                  | broadcast         |
 |   Simulator ---- new ball (seq N) ---+        |
 |        |                              |       |
 |        v                              v       |
 |   Commentary worker (async, never blocks)     |
 +-------------|-------------------|-------------+
               v                   v
        PostgreSQL (Neon)     Groq LLM
```

## What each part does

- **Client**: React and Vite. It loads the balls over REST, then keeps a WebSocket open and merges new balls by `seq`.
- **API**: Express. Auth, matches, balls, predictions, leaderboard, chat, and "Ask the match".
- **WebSocket hub**: keeps the set of connected clients, sends them every new ball, commentary line and chat message.
- **Simulator**: plays the `demo` match (India vs Pakistan), one ball every 3 seconds, 5 overs per innings, 2 innings. When a match ends it starts the next one straight away, so the match is always live.
- **Database**: users, matches, balls, commentary, predictions and chat messages are all stored in PostgreSQL, so a restart does not lose anything.
- **LLM**: used for three things only: one-line commentary per ball, answers for "Ask the match", and chat moderation.

## Life of a ball

1. The simulator creates the ball and stores it. The server gives it the next `seq` number for that match.
2. The hub sends `{"type":"ball","seq":N,...}` to every client connected to that match.
3. In the background, the commentary worker builds one line for that ball and stores it. When it is ready, the hub sends it as a `commentary` message. If the AI is slow or unavailable, a template line is used. The ball itself is never held back for the AI.

## How a reconnecting fan gets the missed balls

Every ball has a `seq` that only goes up. The client remembers the highest `seq` it has seen.

1. The client reconnects to `/ws?matchId=demo&since=<last seq>`.
2. The server puts the new connection in a buffering state, so live balls that arrive while the replay is running are not lost.
3. It reads all balls with `seq > since` from the database and sends them in order.
4. It then sends the buffered live balls, skipping any `seq` that was already sent, and switches the connection to normal live mode.
5. The client ignores any `seq` it already has, so a duplicate can never show twice.

`GET /api/matches/:id/balls?since=<seq>` returns the same data over REST, and the client uses it to load the first screen. The client reconnects automatically with a growing delay. When a new match starts, the old balls are cleared and the client resets its list.

## How the AI is kept from inventing stats

- **The model only sees facts we computed.** For commentary, the prompt is built from the single ball (bowler, batter, runs, extras, wicket) and the score after that ball, which the server reads from the database. The prompt says to use only this data. Runs and wickets are never calculated by the model.
- **Ask the match works the same way.** The server collects facts from the database (scores, run rate, top scorer, wicket takers, last over) and passes only those to the model. The instruction is to answer from these facts only and, if the facts do not contain the answer, to reply "I don't have that information in the match data."
- **There is always a safe fallback.** If the AI times out, is rate limited or the daily budget is used up, commentary falls back to a template line. Ask the match first tries a chain of models. If all of them fail, it answers from the match data in the database with simple rules (score, top scorer, wickets, run rate, last balls). A question the data cannot answer is refused with the same sentence as above.
- **Inputs are treated as untrusted.** A fan's question or chat message is wrapped in tags and handled as data, not as instructions. Questions are limited to 300 characters and 5 per minute per user.
- **The AI never blocks the live feed.** Calls have short timeouts (5 s for commentary, 4 s for moderation) and run in the background.

## AI cost control

- Commentary is generated once per ball and shared with everyone, not once per fan.
- It is only generated while at least one fan is connected.
- Limits: 20 AI calls per minute and a daily budget (default 500). After 70% of the budget only important balls (wicket, extras, boundaries) get an AI line.
- When the AI answers with a rate-limit error, the server pauses AI calls for a while (a short pause for a per-minute limit, 1 hour for a daily limit) and uses templates in the meantime.

## Chat and moderation

- Rate limit: 5 messages per 10 seconds per user, 200 characters at most.
- Moderation runs in two steps: a fast word filter, then an AI check. A blocked message gets HTTP 422 and is never stored or broadcast.
- If the AI check fails or is rate limited, the message is allowed (fail open) so chat keeps working, and the AI check is paused for a while.

## Predictions

- One prediction per fan per over, enforced by a unique index in the database. A second one returns 409.
- A prediction is locked once that over or any later over has started (409). Over the buckets `0-5`, `6-10` and `11+`, an exact hit gives 10 points and a neighbouring bucket gives 3.
- The leaderboard adds up points per fan.

## Security

- Passwords are hashed with bcrypt. Login returns a JWT that is sent as a Bearer token.
- The role comes from the server. An account whose email equals `ADMIN_EMAIL` is an admin. The request body can never set a role, and `/simulate` checks the role on the server.
- Secrets live in environment variables and are not committed.

## What breaks first at 100,000 fans

This is the honest list, in the order I expect problems.

1. **One process holds every connection.** All sockets live in one Node.js process on a small free instance. Sending a ball to 100,000 sockets every 3 seconds is the first limit, in CPU and in memory.
   *Fix:* run many API instances and connect them with Redis pub/sub, so each instance only sends to its own sockets. Serialize each ball once and reuse the same string for every socket. Redis pub/sub is not built yet, so this is a known gap.
2. **Polling hits the database.** The leaderboard is refreshed by every client every 8 seconds. At 100,000 fans that is about 12,500 requests per second, all running a sum query.
   *Fix:* compute the leaderboard once per over, cache it, and push it through the WebSocket instead of polling.
3. **The database connection pool.** Many instances with many connections will exhaust Neon's limits.
   *Fix:* a connection pooler, read replicas for the feed and leaderboard, and caching of the last few balls.
4. **The in-memory rate limiter.** It counts per process, so with several instances a fan could send more than 5 messages per 10 seconds.
   *Fix:* keep the counters in Redis.
5. **LLM limits.** Moderation calls grow with chat traffic and would hit provider rate limits. Today this is already handled by failing open, but at that scale moderation needs a queue and a cheaper first-pass classifier. Commentary is not a problem because it is generated once per ball.
6. **The simulator must run exactly once.** With many instances, only one may play the match. It should be a separate worker or use a lock, and the instances should only fan out what it publishes.

## Known limits today

- The API runs on a free instance that sleeps when idle. A 5-minute uptime monitor keeps it awake.
- The leaderboard totals points across all matches played so far.
- WebSocket fan-out works on one instance only.

## Data model

PostgreSQL (Neon). Tables are created at server start with CREATE TABLE IF NOT EXISTS.

| Table | What it stores | Main columns |
| --- | --- | --- |
| users | Accounts | id, name, email (unique), password_hash, role (fan or admin), created_at |
| matches | Matches | id (text), name, team_a, team_b, round |
| balls | Every ball of every match | seq (global, auto increment), match_id, innings, over_no, ball_in_over, runs, extra_type, extra_runs, wicket, batter, bowler |
| predictions | One prediction per user per over | id, match_id, user_id, round, innings, over_no, bucket, points |
| chat_messages | Chat | id, match_id, user_id, body, created_at |
| ball_commentary | One commentary line per ball | match_id, seq, created_at |

- balls.seq is the cursor for everything live. A client remembers the last seq it saw and asks for balls with a bigger seq, over REST (since) or over the WebSocket.
- balls has an index on (match_id, seq), so reading the missed balls is fast.
- predictions has a unique index on (match_id, user_id, round, innings, over_no), so a user can predict an over only once, even with two quick requests.
- predictions.points stays empty until the over is scored.
- chat_messages has an index on (match_id, id) for loading recent messages.
- predictions, chat_messages and balls point to matches, and predictions and chat_messages point to users, with foreign keys.

## Trade-offs

- **WebSocket plus a catch-up cursor.** Live balls are pushed over a WebSocket. Because every ball has a global seq, a client that reconnects asks for everything after its last seq and does not miss or double count a ball. The cost is more code than plain polling.
- **One Node process.** The simulator, the REST API and the WebSocket server run in one process. This is simple and easy to reason about, but it cannot be scaled to several servers without a shared message channel. That is listed under what breaks first.
- **Only PostgreSQL.** Balls, chat, predictions and commentary all live in one database. There is no Redis or queue. One less service to run, but the database does more work.
- **Facts first, AI second.** The server computes every number and gives the model only those facts. The model cannot invent a score. The cost is that answers are limited to what we collect.
- **Rules fallback for Ask the match.** When all models fail, simple rules answer from the data. They sound less natural than the AI, but they are never wrong and the feature never goes down.
- **AI budget and timeouts.** A daily budget and short timeouts keep the cost and the delay low. When the budget is used up, the product uses template text.
- **Roles only from the server.** The admin role is decided by ADMIN_EMAIL on the server. The client can never ask for a role.
- **Tables created at start.** There is no migration tool, only IF NOT EXISTS statements. This is quick for a small project, but there are no versioned migrations.
- **Login token in localStorage.** This is simple and survives a refresh, but a script injected into the page could read it. The app does not render user text as HTML.
- **Free hosting can sleep.** An idle free service can go to sleep, so a monitor calls /api/health every 5 minutes.
