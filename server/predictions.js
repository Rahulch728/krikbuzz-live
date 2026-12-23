const express = require("express");
const { pool } = require("./db");
const { requireAuth } = require("./auth");

const router = express.Router();

const MAX_OVERS = 5; // simulator.js wala MAX_OVERS
const BUCKETS = ["0-5", "6-10", "11+"];

function bucketOf(runs) {
  if (runs <= 5) return "0-5";
  if (runs <= 10) return "6-10";
  return "11+";
}

function pointsFor(predicted, actual) {
  const diff = Math.abs(BUCKETS.indexOf(predicted) - BUCKETS.indexOf(actual));
  if (diff === 0) return 10;
  if (diff === 1) return 3;
  return 0;
}

// Over khatam hone par pending predictions ko score karta hai
async function scoreOvers(matchId) {
  const m = await pool.query("SELECT round FROM matches WHERE id = $1", [matchId]);
  if (!m.rows[0]) return;

  const pending = await pool.query(
    "SELECT * FROM predictions WHERE match_id = $1 AND round = $2 AND points IS NULL",
    [matchId, m.rows[0].round]
  );

  for (const p of pending.rows) {
    const r = await pool.query(
      `SELECT
         COALESCE(SUM(runs + extra_runs), 0)::int AS runs,
         COUNT(*) FILTER (WHERE extra_type IS NULL)::int AS legal,
         COUNT(*)::int AS deliveries
       FROM balls WHERE match_id = $1 AND innings = $2 AND over_no = $3`,
      [matchId, p.innings, p.over_no]
    );
    const o = r.rows[0];
    if (o.deliveries === 0) continue;

    const later = await pool.query(
      `SELECT 1 FROM balls
       WHERE match_id = $1 AND (innings > $2 OR (innings = $2 AND over_no > $3))
       LIMIT 1`,
      [matchId, p.innings, p.over_no]
    );
    const finished = o.legal >= 6 || later.rows.length > 0;
    if (!finished) continue;

    const pts = pointsFor(p.bucket, bucketOf(o.runs));
    await pool.query(
      "UPDATE predictions SET points = $1 WHERE id = $2 AND points IS NULL",
      [pts, p.id]
    );
  }
}

router.post("/:id/predictions", requireAuth, async (req, res) => {
  const innings = Number(req.body?.innings);
  const over = Number(req.body?.over);
  const bucket = req.body?.bucket;

  if (
    ![1, 2].includes(innings) ||
    !Number.isInteger(over) ||
    over < 1 ||
    over > MAX_OVERS ||
    !BUCKETS.includes(bucket)
  ) {
    return res.status(400).json({
      error: "innings (1 or 2), over (1-5) and bucket (0-5, 6-10, 11+) are required",
    });
  }

  try {
    const m = await pool.query("SELECT round FROM matches WHERE id = $1", [req.params.id]);
    if (!m.rows[0]) return res.status(404).json({ error: "match not found" });

    // Lock: ye over (ya iske baad ka kuch) shuru ho chuka hai
    const started = await pool.query(
      `SELECT 1 FROM balls
       WHERE match_id = $1 AND (innings > $2 OR (innings = $2 AND over_no >= $3))
       LIMIT 1`,
      [req.params.id, innings, over]
    );
    if (started.rows.length > 0) {
      return res.status(409).json({ error: "predictions for this over are locked" });
    }

    const r = await pool.query(
      `INSERT INTO predictions (match_id, user_id, round, innings, over_no, bucket)
       VALUES ($1, $2, $3, $4, $5, $6)
       RETURNING id, match_id, innings, over_no AS over, bucket, points`,
      [req.params.id, req.user.id, m.rows[0].round, innings, over, bucket]
    );
    res.status(201).json({ prediction: r.rows[0] });
  } catch (e) {
    if (e.code === "23505") {
      return res.status(409).json({ error: "you already predicted this over" });
    }
    console.error(e);
    res.status(500).json({ error: "server error" });
  }
});

router.get("/:id/predictions/mine", requireAuth, async (req, res) => {
  try {
    const m = await pool.query("SELECT round FROM matches WHERE id = $1", [req.params.id]);
    if (!m.rows[0]) return res.status(404).json({ error: "match not found" });
    const r = await pool.query(
      `SELECT id, innings, over_no AS over, bucket, points
       FROM predictions
       WHERE match_id = $1 AND user_id = $2 AND round = $3
       ORDER BY innings, over_no`,
      [req.params.id, req.user.id, m.rows[0].round]
    );
    res.json({ predictions: r.rows });
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: "server error" });
  }
});

router.get("/:id/leaderboard", async (req, res) => {
  try {
    const m = await pool.query("SELECT id FROM matches WHERE id = $1", [req.params.id]);
    if (!m.rows[0]) return res.status(404).json({ error: "match not found" });
    const r = await pool.query(
      `SELECT u.id AS user_id, u.name,
              COALESCE(SUM(p.points), 0)::int AS total_points,
              COUNT(*)::int AS prediction_count
       FROM predictions p
       JOIN users u ON u.id = p.user_id
       WHERE p.match_id = $1
       GROUP BY u.id, u.name
       ORDER BY total_points DESC, prediction_count DESC, u.name ASC
       LIMIT 50`,
      [req.params.id]
    );
    const leaderboard = r.rows.map((row, i) => ({
      rank: i + 1,
      user_id: row.user_id,
      name: row.name,
      points: row.total_points,
      predictions: row.prediction_count,
    }));
    res.json({ leaderboard });
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: "server error" });
  }
});

module.exports = { router, scoreOvers, bucketOf, pointsFor };