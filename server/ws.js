const { WebSocketServer } = require("ws");
const { pool } = require("./db");
const { onBall } = require("./simulator");
const { onChat } = require("./chat");
const { onCommentary, setViewerCounter } = require("./commentary");

function attachWebSocket(server) {
  const wss = new WebSocketServer({ server, path: "/ws" });
  const clients = new Set();

  // commentary.js ko batao ki abhi kitne fans connected hain
  setViewerCounter(() => clients.size);

  function send(client, ball) {
    if (client.socket.readyState !== 1) return;
    client.socket.send(JSON.stringify({ type: "ball", ...ball }));
    client.lastSeq = ball.seq;
  }

  wss.on("connection", async (socket, req) => {
    const params = new URL(req.url, "http://localhost").searchParams;
    const matchId = params.get("matchId");
    const since = parseInt(params.get("since") || "0", 10);

    if (!matchId || Number.isNaN(since)) {
      socket.close(1008, "matchId and numeric since required");
      return;
    }

    const client = { socket, matchId, lastSeq: since, ready: false, buffer: [] };
    clients.add(client);

    socket.isAlive = true;
    socket.on("pong", () => (socket.isAlive = true));
    socket.on("close", () => clients.delete(client));
    socket.on("error", () => clients.delete(client));

    try {
      const m = await pool.query("SELECT id FROM matches WHERE id = $1", [matchId]);
      if (!m.rows[0]) {
        socket.close(1008, "match not found");
        return;
      }

      // 1) Send every missed ball, in order
      while (socket.readyState === 1) {
        const r = await pool.query(
          "SELECT * FROM balls WHERE match_id = $1 AND seq > $2 ORDER BY seq ASC LIMIT 500",
          [matchId, client.lastSeq]
        );
        if (r.rows.length === 0) break;
        for (const b of r.rows) send(client, b);
      }

      // 2) Now go live; flush balls that arrived during replay
      client.ready = true;
      for (const b of client.buffer) {
        if (b.seq > client.lastSeq) send(client, b);
      }
      client.buffer = [];
    } catch (e) {
      console.error("ws connection error:", e.message);
      socket.close(1011, "server error");
    }
  });

  // 3) Every new ball goes to all connected fans of that match
  onBall((ball) => {
    for (const c of clients) {
      if (c.matchId !== ball.match_id) continue;
      if (!c.ready) c.buffer.push(ball);
      else if (ball.seq > c.lastSeq) send(c, ball);
    }
  });

  // 4) Every new chat message goes to all fans of that match
  onChat((message) => {
    for (const c of clients) {
      if (c.matchId !== message.match_id) continue;
      if (c.socket.readyState !== 1) continue;
      c.socket.send(JSON.stringify({ type: "chat", ...message }));
    }
  });

  // 5) Every new AI commentary line goes to all fans of that match
  onCommentary((item) => {
    for (const c of clients) {
      if (c.matchId !== item.match_id) continue;
      if (c.socket.readyState !== 1) continue;
      c.socket.send(JSON.stringify({ type: "commentary", ...item }));
    }
  });

  // Remove dead connections
  setInterval(() => {
    for (const socket of wss.clients) {
      if (socket.isAlive === false) {
        socket.terminate();
        continue;
      }
      socket.isAlive = false;
      socket.ping();
    }
  }, 30000);

  return wss;
}

module.exports = { attachWebSocket };