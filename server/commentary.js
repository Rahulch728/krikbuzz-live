const express = require("express");
const { pool } = require("./db");
const { askAI } = require("./ai");

const router = express.Router();
const listeners = [];

function onCommentary(fn) {
  listeners.push(fn);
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

// AI na chale toh ye fallback commentary lagegi
function templateText(b) {
  if (b.wicket) return "OUT! " + b.bowler + " gets " + b.batter + ". Wicket!";
  if (b.extra_type === "wide") return "Wide from " + b.bowler + ". One extra run.";
  if (b.extra_type === "noball") {
    return "No ball from " + b.bowler + "!" + (b.runs ? " " + b.runs + " off the bat too." : " One extra run.");
  }
  if (b.runs === 6) return "SIX! " + b.batter + " sends it over the rope off " + b.bowler + ".";
  if (b.runs === 4) return "FOUR! " + b.batter + " finds the boundary off " + b.bowler + ".";
  if (b.runs === 0) return "Dot ball. " + b.bowler + " keeps " + b.batter + " quiet.";
  return b.batter + " takes " + b.runs + " run" + (b.runs > 1 ? "s" : "") + ".";
}

async function scoreAfter(ball) {
  const r = await pool.query(
    `SELECT COALESCE(SUM(runs + extra_runs), 0)::int AS runs,
            COUNT(*) FILTER (WHERE wicket)::int AS wickets
     FROM balls WHERE match_id = $1 AND innings = $2 AND seq <= $3`,
    [ball.match_id, ball.innings, ball.seq]
  );
  return r.rows[0];
}

function factsFor(b, s) {
  let result;
  if (b.wicket) result = "WICKET, the batter is out";
  else if (b.extra_type === "wide") result = "a wide, 1 extra run";
  else if (b.extra_type === "noball") result = "a no ball, 1 extra run plus " + b.runs + " run(s) off the bat";
  else result = b.runs + " run(s) off the bat";
  return (
    "Innings " + b.innings + ", over " + b.over_no + ". Bowler: " + b.bowler +
    ". Batter: " + b.batter + ". Result: " + result +
    ". Score after this ball: " + s.runs + "/" + s.wickets + "."
  );
}

function clean(text) {
  return String(text || "").replace(/["\n\r]+/g, " ").replace(/\s+/g, " ").trim().slice(0, 220);
}

let aiBusy = false;
let aiCooldownUntil = 0;

async function handleBall(ball) {
  try {
    await ensureTable();
    let text = "";
    let source = "template";

    if (!aiBusy && Date.now() >= aiCooldownUntil) {
      aiBusy = true;
      try {
        const s = await scoreAfter(ball);
        const out = await askAI(
          [
            {
              role: "system",
              content:
                "You are a lively cricket commentator. Write ONE short commentary line (max 20 words) about the ball described. Use ONLY the facts given. Never invent names, numbers, shot types or stats. No quotes, no emojis.",
            },
            { role: "user", content: factsFor(ball, s) },
          ],
          { maxTokens: 300, temperature: 0.7, timeoutMs: 6000 }
        );
        text = clean(out);
        if (text) source = "ai";
      } catch (e) {
        if (/ 429/.test(e.message)) aiCooldownUntil = Date.now() + 30000;
        console.error("commentary AI failed:", e.message);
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

module.exports = { router, handleBall, onCommentary };