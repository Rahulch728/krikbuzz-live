# Krikbuzz Live

A real-time cricket match centre with AI. Fans follow a live match ball by ball, predict overs, chat with other fans, and ask questions about the match.

India AI Open, Round 2, Full Stack Developer track (Build level).

## Live links

- App: https://krikbuzz-live-blush.vercel.app
- API: https://krikbuzz-live-djxd.onrender.com
- Health check: https://krikbuzz-live-djxd.onrender.com/api/health

The live match is `demo` (India vs Pakistan). A simulator plays one ball every 3 seconds, 5 overs per innings, 2 innings, and starts a new match as soon as one finishes. It never stops.

## Test logins

| Role  | Email                | Password                       |
|-------|----------------------|--------------------------------|
| Admin | rahch728@gmail.com   | Rahul@2027  |
| Fan   | test@example.com     | 123456                         |

The role is decided on the server. An account whose email equals the server's `ADMIN_EMAIL` becomes admin. The role is never read from the request body.

## Features

- **Auth and roles**: signup and login with hashed passwords (bcrypt) and JWT Bearer tokens. Admin-only endpoints are checked on the server.
- **Live feed**: every ball has a sequence number (`seq`). The scoreboard shows runs, wickets, overs (only legal balls count) and run rate, plus target and required runs in the second innings.
- **Realtime**: WebSocket `/ws?matchId=<id>&since=<seq>`. On reconnect with the last `seq`, the server replays the missed balls in order before sending new ones.
- **Predictions**: predict the runs in an upcoming over (`0-5`, `6-10`, `11+`). Predictions lock once that over has started, one per fan per over. Exact bucket gives 10 points, a neighbouring bucket gives 3. The leaderboard is live.
- **Fan chat**: realtime over WebSocket, rate limit of 5 messages per 10 seconds per user, 200 characters max.
- **AI moderation**: a word filter runs first, then an AI check. Blocked messages return HTTP 422.
- **AI commentary**: one line for every ball, generated from that ball's data only. It never blocks the live feed. If the AI is slow, busy or over budget, a template line is used instead.
- **Ask the match**: answers questions from stored match data only. It does not invent numbers and refuses what the data cannot answer.

- **Ask the match fallback**: if the AI is busy or out of quota, the answer is built directly from the stored match data (top scorer, wickets, run rate, target, score), and anything the data cannot answer is refused.
- **Voice "Ask the match"**: tap the mic to ask by voice (browser speech recognition). Answers asked by voice are read aloud.
- **Wicket alerts**: turn on alerts to get a browser notification when a wicket falls. Where notifications are not available (for example iPhone Safari), a banner is shown on the page instead.

## Tech stack

- Backend: Node.js 22, Express 5, `ws`, PostgreSQL (Neon), `bcryptjs`, `jsonwebtoken`
- Frontend: React + Vite
- AI: Groq (OpenAI-compatible API)
- Hosting: Render (API), Vercel (web), Neon (database), UptimeRobot (keeps the free API awake)

## API

| Method | Path | Notes |
|--------|------|-------|
| GET | `/api/health` | `{"status":"ok"}` |
| POST | `/api/auth/signup` | `{email, password, name}` returns `{token, user}` |
| POST | `/api/auth/login` | `{email, password}` returns `{token, user}` |
| GET | `/api/matches` | list of matches with score |
| GET | `/api/matches/:id/balls?since=<seq>` | `{"balls":[...]}` |
| POST | `/api/matches/:id/predictions` | `{innings, over, bucket}` |
| GET | `/api/matches/:id/leaderboard` | ranked fans |
| POST | `/api/matches/:id/chat` | `{text}`, rate limited, moderated |
| POST | `/api/matches/:id/ask` | `{question}` returns `{answer}` |
| POST | `/api/matches/:id/simulate` | admin only |
| WS | `/ws?matchId=<id>&since=<seq>` | every ball is `{"type":"ball","seq":N,...}` |

Authenticated routes need the header `Authorization: Bearer <token>`.

## Run locally

You need Node.js 20 or newer and a PostgreSQL database (for example a free Neon database).

```bash
git clone https://github.com/Rahulch728/krikbuzz-live.git
cd krikbuzz-live
```

Server:

```bash
cd server
npm install
```

Create `server/.env`:

```
DATABASE_URL=postgres connection string
JWT_SECRET=a long random string
ADMIN_EMAIL=your admin email
GROQ_API_KEY=your Groq key
GROQ_MODEL=openai/gpt-oss-20b
```

Then run:

```bash
node index.js
```

The server listens on port 4000 and creates its tables on first start.

Client (in a second terminal):

```bash
cd client
npm install
```

Create `client/.env`:

```
VITE_API_URL=http://localhost:4000
```

Then run:

```bash
npm run dev
```

Open http://localhost:5173.

## Environment variables

| Name | Where | Purpose |
|------|-------|---------|
| `DATABASE_URL` | server | PostgreSQL connection string |
| `JWT_SECRET` | server | signs login tokens |
| `ADMIN_EMAIL` | server | this email becomes admin |
| `GROQ_API_KEY` | server | AI features |
| `GROQ_MODEL` | server | model for commentary and Q&A |
| `MODERATION_MODEL` | server | optional, model for moderation |
| `AI_DAILY_BUDGET` | server | max AI calls per day (default 500) |
| `VITE_API_URL` | client | base URL of the API |

Secrets are never committed. `.env` files are in `.gitignore`.

## Tests

Run these from the `server` folder.

Unit tests (no server or database needed):

```bash
npm test
```

They cover prediction scoring, the chat word filter, and the auth and admin-role checks.

Contract tests call a running server over HTTP and WebSocket. They check the API contract: health, signup and login, balls and `since` replay, predictions (one per over, locked overs), leaderboard, chat (422 for abuse, 429 for rate limit), "Ask the match", admin-only `/simulate`, and WebSocket replay after reconnect.

Against the live API (Windows cmd):

```bash
set "BASE_URL=https://krikbuzz-live-djxd.onrender.com" && npm run test:contract
```

Against a local server (start it first with `node index.js`):

```bash
npm run test:contract
```

Each run creates fresh fan accounts, so it can be repeated.

## More

See [ARCHITECTURE.md](./ARCHITECTURE.md) for the design, how reconnects work, how the AI is kept honest, and what breaks first at 100,000 fans.

## Environment files

Copy the example files and fill in your own values. The real .env files are never committed.

- server/.env.example -> server/.env (DATABASE_URL, JWT_SECRET, ADMIN_EMAIL, GROQ_API_KEY, GROQ_MODEL)
- client/.env.example -> client/.env (VITE_API_URL)

## Feature status

| Feature | Status | Notes |
| --- | --- | --- |
| Auth (signup, login, Bearer token) | Done | Role comes from the server only (ADMIN_EMAIL) |
| Live match feed | Done | GET /api/matches and GET /api/matches/:id/balls?since= |
| Realtime over WebSocket | Done | /ws?matchId=&since= replays missed balls by seq |
| Predictions and leaderboard | Done | 10 points exact, 3 points adjacent range |
| Live chat | Done | 5 messages per 10 seconds, AI moderation returns 422 |
| AI commentary | Done | Falls back safely when the AI is unavailable |
| Ask the match | Done | Model chain, then answers from match data, refuses unknowns |
| Voice Ask (bonus) | Done | Browser speech recognition |
| Wicket alerts (bonus) | Done | Notification plus on-page banner |
| Admin simulate | Done | Admin only |
| Tests | Done | 12 unit tests and 29 contract tests |

## AI usage log

### AI inside the product

- Live commentary, Ask the match and chat moderation use Groq models through an OpenAI compatible API.
- A daily budget (AI_DAILY_BUDGET) limits AI calls.
- When a model fails or is rate limited, Ask the match tries the next model and then answers from the match data in the database. Nothing is invented.

### AI used while building

- I used Claude (Anthropic) as an assistant while building: to explain concepts step by step, to help debug errors from logs and terminal output, and to help write this README and ARCHITECTURE.md.
- Code suggested by Claude was run, tested and checked by me (unit tests and contract tests against the live server) before I committed it.
- Secrets stay in .env files that are git ignored. I checked the git history and it has no secrets.
