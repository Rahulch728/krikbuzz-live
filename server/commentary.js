const express = require("express");
const { pool } = require("./db");
const { askAI } = require("./ai");

const router = express.Router();
const listeners = [];

function onCommentary(fn) {
  listeners.push(fn);
}

// ws.js batata hai ki abhi kitne fans connected hain (0 ho toh AI budget bachate hain)
let viewerCounter = () => 1;
function setViewerCounter(fn) {
  viewerCounter = fn;
}

let tableReady = null;
function ensureTable() {
  if (!tableReady) {
    tableReady = pool
      .query(
        `CREATE TABLE IF NOT EXISTS ball_commentary (
          seq INT PRIMARY KEY,
          match_id TEXT NOT NULL,
          text TEXT NOT NULL,
          source TEXT NOT NULL,
          created_at TIMESTAMPTZ DEFAULT now()
        )`
      )
      .then(() =>
        pool.query(
          "CREATE INDEX IF NOT EXISTS commentary_match_seq ON ball_commentary (match_id, seq)"
        )
      )
      .catch((e) => {
        tableReady = null;
        throw e;
      });
  }
  return tableReady;
}

function pick(list, seed) {
  return list[Math.abs(seed) % list.length];
}

// AI na chale ya budget khatam ho, toh ye backup commentary lagegi
function templateText(b) {
  const s = b.seq;
  if (b.wicket) return pick([
    "OUT! " + b.bowler + " gets " + b.batter + ". Wicket!",
    "Gone! " + b.batter + " has to walk back, " + b.bowler + " strikes.",
  ], s);
  if (b.extra_type === "wide") return "Wide from " + b.bowler + ". One extra run.";
  if (b.extra_type === "noball") {
    return "No ball from " + b.bowler + "!" + (b.runs ? " " + b.runs + " off the bat too." : " One extra run.");
  }
  if (b.runs === 6) return pick([
    "SIX! " + b.batter + " sends it over the rope off " + b.bowler + ".",
    "Massive hit! " + b.batter + " clears the boundary for six.",
  ], s);
  if (b.runs === 4) return pick([
    "FOUR! " + b.batter + " finds the boundary off " + b.bowler + ".",
    "Cracked away by " + b.batter + ", that races to the fence for four.",
  ], s);
  if (b.runs === 0) return pick([
    "Dot ball. " + b.bowler + " keeps " + b.batter + " quiet.",
    "Good line from " + b.bowler + ", no run.",
    b.batter + " defends it solidly. No run.",
  ], s);
  return pick([
    b.batter + " takes " + b.runs + " run" + (b.runs > 1 ? "s" : "") + ".",
    "Worked away for " + b.runs + " by " + b.batter + ".",
  ], s);
}

// Budget kam ho toh AI sirf in balls par
function isImportant(b) {
  return Boolean(b.wicket) || Boolean(b.extra_type) || b.runs >= 4;
}

async function scoreAfter(ball) {
  const r = await pool.query(
    `SELECT COALESCE(SUM(runs + extra_runs), 0)::int AS runs,
            COUNT(*) FILTER (WHERE wicket)::int AS wickets
     FROM balls WHERE match_id = $1 AND innings = $2 AND seq <= $3`,
    [ball.match_id, ball.innings, ball.seq]
  );
  const m = await pool.query("SELECT team_a, team_b FROM matches WHERE id = $1", [ball.match_id]);
  const teams = m.rows[0] || {};
  return { ...r.rows[0], battingTeam: ball.innings === 1 ? teams.team_a : teams.team_b };
}

function factsFor(b, s) {
  let result;
  if (b.wicket) result = "WICKET, the batter is out";
  else if (b.extra_type === "wide") result = "a wide, 1 extra run";
  else if (b.extra_type === "noball") result = "a no ball, 1 extra run plus " + b.runs + " run(s) off the bat";
  else if (b.runs === 0) result = "a dot ball, no run";
  else result = b.runs + " run(s) off the bat";
  return (
    "Innings " + b.innings + ", over " + b.over_no + ". Batting team: " + (s.battingTeam || "unknown") +
    ". Bowler: " + b.bowler + ". Batter: " + b.batter + ". Result: " + result +
    ". Batting team total after this ball: " + s.runs + " runs for " + s.wickets + " wickets lost."
  );
}

function clean(text) {
  return String(text || "").replace(/["\n\r]+/g, " ").replace(/\s+/g, " ").trim().slice(0, 220);
}

// ---- AI limits ----
const DAILY_BUDGET = parseInt(process.env.AI_DAILY_BUDGET || "500", 10);
const PER_MINUTE = 20; // har 3 second mein ek ball = 20 per minute
let aiBusy = false;
let aiCooldownUntil = 0;
let usedToday = 0;
let usedDay = new Date().toISOString().slice(0, 10);
let recentCalls = [];

function aiAllowed(important) {
  const now = Date.now();
  const day = new Date().toISOString().slice(0, 10);
  if (day !== usedDay) {
    usedDay = day;
    usedToday = 0;
  }
  recentCalls = recentCalls.filter((t) => now - t < 60000);
  if (viewerCounter() === 0) return false; // koi dekh nahi raha
  if (aiBusy) return false;
  if (now < aiCooldownUntil) return false;
  if (usedToday >= DAILY_BUDGET) return false;
  // budget ka 70% ho gaya toh sirf zaroori balls par AI
  if (!important && usedToday >= DAILY_BUDGET * 0.7) return false;
  if (recentCalls.length >= PER_MINUTE) return false;
  return true;
}

async function handleBall(ball) {
  try {
    await ensureTable();
    let text = "";
    let source = "template";

    if (aiAllowed(isImportant(ball))) {
      aiBusy = true;
      usedToday++;
      recentCalls.push(Date.now());
      try {
        const s = await scoreAfter(ball);
        const out = await askAI(
          [
            {
              role: "system",
              content:
                "You are a lively cricket commentator. Write ONE short commentary line (max 20 words) about the ball described. Use ONLY the facts given. Never invent names, numbers, shot types or stats. If you mention the score, copy it exactly as given. No quotes, no emojis.",
            },
            { role: "user", content: factsFor(ball, s) },
          ],
          { maxTokens: 250, temperature: 0.7, timeoutMs: 5000 }
        );
        text = clean(out);
        if (text) source = "ai";
      } catch (e) {
        if (/ 429/.test(e.message)) {
          const daily = /per day|RPD|TPD/i.test(e.message);
          aiCooldownUntil = Date.now() + (daily ? 60 * 60 * 1000 : 30000);
        }
        console.error("commentary AI failed:", e.message.slice(0, 160));
      } finally {
        aiBusy = false;
      }
    }

    if (!text) text = templateText(ball);

    await pool.query(
      "INSERT INTO ball_commentary (seq, match_id, text, source) VALUES ($1,$2,$3,$4) ON CONFLICT (seq) DO NOTHING",
      [ball.seq, ball.match_id, text, source]
    );

    const item = { seq: ball.seq, match_id: ball.match_id, text, source };
    listeners.forEach((fn) => {
      try {
        fn(item);
      } catch (e) {
        console.error("commentary listener error:", e.message);
      }
    });
  } catch (e) {
    console.error("commentary error:", e.message);
  }
}

router.get("/:id/commentary", async (req, res) => {
  const since = parseInt(req.query.since ?? "0", 10);
  if (Number.isNaN(since)) return res.status(400).json({ error: "since must be a number" });
    try {
    await ensureTable();
    const r = await pool.query(
      `SELECT c.seq, c.text, c.source
       FROM ball_commentary c JOIN balls b ON b.seq = c.seq
       WHERE c.match_id = $1 AND c.seq > $2
       ORDER BY c.seq ASC LIMIT 200`,
      [req.params.id, since]
    );
    res.json({ commentary: r.rows });
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: "server error" });
  }
});

module.exports = { router, handleBall, onCommentary, setViewerCounter };