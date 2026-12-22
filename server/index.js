require("dotenv").config();
const http = require("http");
const express = require("express");
const cors = require("cors");
const { initDb } = require("./db");
const { router: authRouter } = require("./auth");
const { router: matchesRouter } = require("./matches");
const { startSimulator } = require("./simulator");
const { attachWebSocket } = require("./ws");

const app = express();
app.use(cors());
app.use(express.json());

app.get("/api/health", (req, res) => {
  res.json({ status: "ok" });
});

app.use("/api/auth", authRouter);
app.use("/api/matches", matchesRouter);

const PORT = process.env.PORT || 4000;
const server = http.createServer(app);
attachWebSocket(server);

initDb()
  .then(() => {
    startSimulator("demo");
    server.listen(PORT, () => console.log("Server running on port " + PORT));
  })
  .catch((err) => {
    console.error("Database error:", err.message);
    process.exit(1);
  });