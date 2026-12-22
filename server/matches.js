const express = require("express");
const { pool } = require("./db");
const { requireAuth, requireRole } = require("./auth");
const { getScore, tickOnce } = require("./simulator");

const router = express.Router();

router.get("/", async (req, res) => {
  try {
    const r = await pool.query("SELECT id FROM matches ORDER BY id");
    const matches = [];
    for (const row of r.rows) matches.push(await getScore(row.id));
    res.json({ matches });
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: "server error" });
  }
});

router.get("/:id/score", async (req, res) => {
  try {
    const score = await getScore(req.params.id);
    if (!score) return res.status(404).json({ error: "match not found" });
    res.json(score);
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: "server error" });
  }
});

router.get("/:id/balls", async (req, res) => {
  const since = parseInt(req.query.since ?? "0", 10);
  if (Number.isNaN(since)) return res.status(400).json({ error: "since must be a number" });
  try {
    const m = await pool.query("SELECT id FROM matches WHERE id = $1", [req.params.id]);
    if (!m.rows[0]) return res.status(404).json({ error: "match not found" });
    const r = await pool.query(
      "SELECT * FROM balls WHERE match_id = $1 AND seq > $2 ORDER BY seq ASC",
      [req.params.id, since]
    );
    res.json({ balls: r.rows });
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: "server error" });
  }
});

router.post("/:id/simulate", requireAuth, requireRole("admin"), async (req, res) => {
  try {
    const ball = await tickOnce(req.params.id, true);
    if (ball === undefined) return res.status(404).json({ error: "match not found" });
    res.json({ ball });
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: "server error" });
  }
});

module.exports = { router };