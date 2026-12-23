require("dotenv").config();
const http = require("http");
const express = require("express");
const cors = require("cors");
const { initDb } = require("./db");
const { router: authRouter } = require("./auth");
const { router: matchesRouter } = require("./matches");
const { router: predictionsRouter, scoreOvers } = require("./predictions");
const { router: chatRouter } = require("./chat");
const { router: commentaryRouter, handleBall } = require("./commentary");
const { router: askRouter } = require("./ask");
const { startSimulator, onBall } = require("./simulator");
const { attachWebSocket } = require("./ws");

const app = express();
app.use(cors());
app.use(express.json());

app.get("/api/health", (req, res) => {
  res.json({ status: "ok" });
});

app.use("/api/auth", authRouter);
app.use("/api/matches", matchesRouter);
app.use("/api/matches", predictionsRouter);
app.use("/api/matches", chatRouter);
app.use("/api/matches", commentaryRouter);
app.use("/api/matches", askRouter);

const PORT = process.env.PORT || 4000;
const server = http.createServer(app);
attachWebSocket(server);

// Har ball ke baad pending predictions score karo
onBall((ball) => {
  scoreOvers(ball.match_id).catch((e) => console.error("scoring error:", e.message));
});

// Har ball ke baad commentary banao (AI, fail ho toh template)
onBall((ball) => {
  handleBall(ball);
});

initDb()
  .then(() => {
    startSimulator("demo");
    server.listen(PORT, () => console.log("Server running on port " + PORT));
  })
  .catch((err) => {
    console.error("Database error:", err.message);
    process.exit(1);
  });