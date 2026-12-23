// Contract tests: they call a running server over HTTP and WebSocket.
//
// Run against the live API (Windows cmd):
//   set "BASE_URL=https://krikbuzz-live-djxd.onrender.com" && npm run test:contract
// Run against a local server (start it first with: node index.js):
//   npm run test:contract
//
// Each run creates fresh fan accounts, so it is safe to run again and again.

const test = require("node:test");
const assert = require("node:assert/strict");
const WebSocket = require("ws");

const BASE = (process.env.BASE_URL || "http://localhost:4000").replace(/\/+$/, "");
const WS_BASE = BASE.replace(/^http/, "ws");
const MATCH = "demo";

async function call(method, path, { token, body } = {}) {
  const headers = {};
  if (body !== undefined) headers["Content-Type"] = "application/json";
  if (token) headers.Authorization = "Bearer " + token;
  const res = await fetch(BASE + path, {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(90000), // a sleeping free server can take a while to wake up
  });
  let data = null;
  try {
    data = await res.json();
  } catch {
    data = null;
  }
  return { status: res.status, data };
}

async function newFan(label) {
  const email = "contract-" + label + "-" + Date.now() + "@example.com";
  const r = await call("POST", "/api/auth/signup", {
    body: { email, password: "secret123", name: "Contract " + label },
  });
  assert.equal(r.status, 201);
  return { email, token: r.data.token, user: r.data.user };
}

const state = {};

// A new match starts every few minutes and clears the old balls,
// so wait a little if there are not enough balls yet.
async function waitForBalls(min) {
  for (let i = 0; i < 10; i++) {
    const r = await call("GET", "/api/matches/" + MATCH + "/balls?since=0");
    if (r.data.balls.length >= min) return r.data.balls;
    await new Promise((resolve) => setTimeout(resolve, 3500));
  }
  return [];
}

// ---------- health ----------

test("GET /api/health returns status ok", { timeout: 120000 }, async () => {
  const r = await call("GET", "/api/health");
  assert.equal(r.status, 200);
  assert.deepEqual(r.data, { status: "ok" });
});

// ---------- auth ----------

test("signup needs email, password and name", async () => {
  const r = await call("POST", "/api/auth/signup", { body: { email: "x@example.com" } });
  assert.equal(r.status, 400);
});

test("signup creates a fan and returns token and user", async () => {
  state.fan = await newFan("main");
  assert.equal(typeof state.fan.token, "string");
  assert.equal(state.fan.user.role, "fan");
  assert.equal(state.fan.user.email, state.fan.email);
});

test("signup cannot make a user admin through the request body", async () => {
  const email = "contract-admin-try-" + Date.now() + "@example.com";
  const r = await call("POST", "/api/auth/signup", {
    body: { email, password: "secret123", name: "Sneaky", role: "admin" },
  });
  assert.equal(r.status, 201);
  assert.equal(r.data.user.role, "fan");
});

test("signup with an email that already exists returns 409", async () => {
  const r = await call("POST", "/api/auth/signup", {
    body: { email: state.fan.email, password: "secret123", name: "Again" },
  });
  assert.equal(r.status, 409);
});

test("login works with the right password", async () => {
  const r = await call("POST", "/api/auth/login", {
    body: { email: state.fan.email, password: "secret123" },
  });
  assert.equal(r.status, 200);
  assert.equal(typeof r.data.token, "string");
  assert.equal(r.data.user.email, state.fan.email);
});

test("login with a wrong password returns 401", async () => {
  const r = await call("POST", "/api/auth/login", {
    body: { email: state.fan.email, password: "wrong-password" },
  });
  assert.equal(r.status, 401);
});

// ---------- matches and balls ----------

test("GET /api/matches lists the always-live demo match", async () => {
  const r = await call("GET", "/api/matches");
  assert.equal(r.status, 200);
  const demo = r.data.matches.find((m) => m.id === MATCH);
  assert.ok(demo, "demo match is missing");
  assert.ok(Array.isArray(demo.innings));
});

test("GET /balls?since=0 returns balls with increasing integer seq", async () => {
  const r = await call("GET", "/api/matches/" + MATCH + "/balls?since=0");
  assert.equal(r.status, 200);
  assert.ok(Array.isArray(r.data.balls));
  state.balls = r.data.balls;
  let last = 0;
  for (const b of state.balls) {
    assert.ok(Number.isInteger(b.seq));
    assert.ok(b.seq > last, "seq must go up");
    last = b.seq;
  }
});

test("GET /balls?since=<seq> returns only newer balls", { timeout: 60000 }, async () => {
  const balls = await waitForBalls(2);
  assert.ok(balls.length >= 2, "need at least 2 balls to run this test");
  const mid = balls[balls.length - 2].seq;
  const r = await call("GET", "/api/matches/" + MATCH + "/balls?since=" + mid);
  assert.equal(r.status, 200);
  assert.ok(r.data.balls.length >= 1);
  for (const b of r.data.balls) assert.ok(b.seq > mid);
});

test("GET /balls for an unknown match returns 404", async () => {
  const r = await call("GET", "/api/matches/no-such-match/balls?since=0");
  assert.equal(r.status, 404);
});

// ---------- predictions and leaderboard ----------

test("predictions need a token", async () => {
  const r = await call("POST", "/api/matches/" + MATCH + "/predictions", {
    body: { innings: 2, over: 5, bucket: "0-5" },
  });
  assert.equal(r.status, 401);
});

test("predictions reject a wrong bucket", async () => {
  const r = await call("POST", "/api/matches/" + MATCH + "/predictions", {
    token: state.fan.token,
    body: { innings: 2, over: 5, bucket: "50-60" },
  });
  assert.equal(r.status, 400);
});

test("one prediction per fan per over (second one returns 409)", async (t) => {
  const path = "/api/matches/" + MATCH + "/predictions";
  let used = null;
  // find an over that is still open (not started yet)
  for (const over of [5, 4, 3, 2, 1]) {
    const r = await call("POST", path, {
      token: state.fan.token,
      body: { innings: 2, over, bucket: "6-10" },
    });
    if (r.status === 201) {
      used = over;
      break;
    }
    assert.equal(r.status, 409, "expected 201 or 409 (locked)");
  }
  if (used === null) return t.skip("no open over right now");

  const again = await call("POST", path, {
    token: state.fan.token,
    body: { innings: 2, over: used, bucket: "0-5" },
  });
  assert.equal(again.status, 409);
});

test("an over that has already started is locked (409)", async (t) => {
  if (state.balls.length === 0) return t.skip("no balls yet");
  const first = state.balls[0];
  const r = await call("POST", "/api/matches/" + MATCH + "/predictions", {
    token: state.fan.token,
    body: { innings: first.innings, over: first.over_no, bucket: "0-5" },
  });
  assert.equal(r.status, 409);
});

test("GET leaderboard returns a ranked list", async () => {
  const r = await call("GET", "/api/matches/" + MATCH + "/leaderboard");
  assert.equal(r.status, 200);
  assert.ok(Array.isArray(r.data.leaderboard));
  r.data.leaderboard.forEach((row, i) => {
    assert.equal(row.rank, i + 1);
    assert.equal(typeof row.points, "number");
  });
});

test("leaderboard of an unknown match returns 404", async () => {
  const r = await call("GET", "/api/matches/no-such-match/leaderboard");
  assert.equal(r.status, 404);
});

// ---------- chat ----------

test("chat needs a token", async () => {
  const r = await call("POST", "/api/matches/" + MATCH + "/chat", { body: { text: "hello" } });
  assert.equal(r.status, 401);
});

test("chat rejects an empty message", async () => {
  const r = await call("POST", "/api/matches/" + MATCH + "/chat", {
    token: state.fan.token,
    body: { text: "   " },
  });
  assert.equal(r.status, 400);
});

test("chat blocks abusive messages with 422", async () => {
  const r = await call("POST", "/api/matches/" + MATCH + "/chat", {
    token: state.fan.token,
    body: { text: "you stupid idiot" },
  });
  assert.equal(r.status, 422);
  assert.match(r.data.error, /blocked/);
});

test("chat accepts a normal message", async () => {
  const r = await call("POST", "/api/matches/" + MATCH + "/chat", {
    token: state.fan.token,
    body: { text: "Great shot by Rohit" },
  });
  assert.equal(r.status, 201);
  assert.equal(r.data.message.body, "Great shot by Rohit");
});

test("chat rate limit: the 6th message in 10 seconds returns 429", async () => {
  const fan = await newFan("rate");
  const statuses = [];
  for (let i = 0; i < 6; i++) {
    const r = await call("POST", "/api/matches/" + MATCH + "/chat", {
      token: fan.token,
      body: { text: String(i + 1) }, // digits only, so no AI call is used
    });
    statuses.push(r.status);
  }
  assert.deepEqual(statuses.slice(0, 5), [201, 201, 201, 201, 201]);
  assert.equal(statuses[5], 429);
});

// ---------- ask the match ----------

test("ask the match needs a token", async () => {
  const r = await call("POST", "/api/matches/" + MATCH + "/ask", {
    body: { question: "What is the score?" },
  });
  assert.equal(r.status, 401);
});

test("ask the match rejects an empty question", async () => {
  const r = await call("POST", "/api/matches/" + MATCH + "/ask", {
    token: state.fan.token,
    body: { question: "" },
  });
  assert.equal(r.status, 400);
});

test("ask the match returns an answer", { timeout: 60000 }, async () => {
  const r = await call("POST", "/api/matches/" + MATCH + "/ask", {
    token: state.fan.token,
    body: { question: "What is the current score?" },
  });
  assert.equal(r.status, 200);
  assert.equal(typeof r.data.answer, "string");
  assert.ok(r.data.answer.length > 0);
});

// ---------- admin only ----------

test("simulate needs a token", async () => {
  const r = await call("POST", "/api/matches/" + MATCH + "/simulate");
  assert.equal(r.status, 401);
});

test("simulate is forbidden for a fan (403)", async () => {
  const r = await call("POST", "/api/matches/" + MATCH + "/simulate", { token: state.fan.token });
  assert.equal(r.status, 403);
});

// ---------- websocket ----------

test("WebSocket replays missed balls in order when reconnecting with ?since", { timeout: 60000 }, async () => {
  const balls = await waitForBalls(3);
  assert.ok(balls.length >= 3, "need at least 3 balls to run this test");

  const since = balls[balls.length - 3].seq; // pretend we missed the last two balls
  const expectedFirst = balls[balls.length - 2].seq;

  const received = await new Promise((resolve, reject) => {
    const ws = new WebSocket(WS_BASE + "/ws?matchId=" + MATCH + "&since=" + since);
    const got = [];
    const timer = setTimeout(() => {
      ws.close();
      reject(new Error("timed out waiting for replayed balls"));
    }, 15000);
    ws.on("message", (data) => {
      const m = JSON.parse(data.toString());
      if (m.type !== "ball") return;
      got.push(m);
      if (got.length >= 2) {
        clearTimeout(timer);
        ws.close();
        resolve(got);
      }
    });
    ws.on("error", (e) => {
      clearTimeout(timer);
      reject(e);
    });
  });

  assert.equal(received[0].type, "ball");
  assert.ok(Number.isInteger(received[0].seq));
  assert.equal(received[0].seq, expectedFirst, "first replayed ball must be the first missed one");
  assert.ok(received[1].seq > received[0].seq, "replayed balls must be in order");
});

test("WebSocket without matchId gets no balls and is not kept as a live fan", { timeout: 15000 }, async () => {
  const result = await new Promise((resolve) => {
    const ws = new WebSocket(WS_BASE + "/ws");
    let closeCode;
    let gotBall = false;
    ws.on("message", () => (gotBall = true));
    ws.on("close", (code) => (closeCode = code));
    ws.on("error", () => {});
    setTimeout(() => {
      ws.terminate();
      resolve({ closeCode, gotBall });
    }, 6000);
  });
  assert.equal(result.gotBall, false);
  // if the server closed the socket, it must use the policy-violation code
  assert.ok(result.closeCode === undefined || result.closeCode === 1008);
});