const express = require("express");
const { pool } = require("./db");
const { requireAuth } = require("./auth");
const { checkMessage } = require("./moderation");

const router = express.Router();

const MAX_LEN = 200;
const WINDOW_MS = 10000; // 10 second
const MAX_MSGS = 5; // 10 second mein max 5 message

const recent = new Map(); // userId -> bhejne ke time
const listeners = [];

function onChat(fn) {
  listeners.push(fn);
}

function checkRate(userId) {
  const now = Date.now();
  const list = (recent.get(userId) || []).filter((t) => now - t < WINDOW_MS);
  if (list.length >= MAX_MSGS) {
    recent.set(userId, list);
    return { ok: false, retryMs: WINDOW_MS - (now - list[0]) };
  }
  list.push(now);
  recent.set(userId, list);
  return { ok: true };
}

router.post("/:id/chat", requireAuth, async (req, res) => {
  const text = typeof req.body?.text === "string" ? req.body.text.trim() : "";
  if (!text || text.length > MAX_LEN) {
    return res.status(400).json({ error: "text is required (1-" + MAX_LEN + " characters)" });
  }

  const rate = checkRate(req.user.id);
  if (!rate.ok) {
    res.set("Retry-After", String(Math.ceil(rate.retryMs / 1000)));
    return res.status(429).json({ error: "too many messages, slow down" });
  }

  try {
    const m = await pool.query("SELECT id FROM matches WHERE id = $1", [req.params.id]);
    if (!m.rows[0]) return res.status(404).json({ error: "match not found" });

    const verdict = await checkMessage(text);
    if (!verdict.ok) {
      return res.status(422).json({ error: "message blocked: " + verdict.reason });
    }

    const r = await pool.query(
      "INSERT INTO chat_messages (match_id, user_id, body) VALUES ($1,$2,$3) RETURNING id, match_id, user_id, body, created_at",
      [req.params.id, req.user.id, text]
    );
    const u = await pool.query("SELECT name FROM users WHERE id = $1", [req.user.id]);
    const message = { ...r.rows[0], name: u.rows[0]?.name || "fan" };

    listeners.forEach((fn) => {
      try {
        fn(message);
      } catch (e) {
        console.error("chat listener error:", e.message);
      }
    });
    res.status(201).json({ message });
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: "server error" });
  }
});

router.get("/:id/chat", async (req, res) => {
  const since = parseInt(req.query.since ?? "0", 10);
  if (Number.isNaN(since)) return res.status(400).json({ error: "since must be a number" });
  try {
    const r = await pool.query(
      `SELECT c.id, c.match_id, c.user_id, u.name, c.body, c.created_at
       FROM chat_messages c JOIN users u ON u.id = c.user_id
       WHERE c.match_id = $1 AND c.id > $2
       ORDER BY c.id DESC LIMIT 50`,
      [req.params.id, since]
    );
    res.json({ messages: r.rows.reverse() });
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: "server error" });
  }
});

module.exports = { router, onChat };