require("dotenv").config();
const express = require("express");
const cors = require("cors");
const { initDb } = require("./db");
const { router: authRouter } = require("./auth");
const { router: matchesRouter } = require("./matches");
const { startSimulator } = require("./simulator");

const app = express();
app.use(cors());
app.use(express.json());

app.get("/api/health", (req, res) => {
  res.json({ status: "ok" });
});

app.use("/api/auth", authRouter);
app.use("/api/matches", matchesRouter);

const PORT = process.env.PORT || 4000;

initDb()
  .then(() => {
    startSimulator("demo");
    app.listen(PORT, () => console.log("Server running on port " + PORT));
  })
  .catch((err) => {
    console.error("Database error:", err.message);
    process.exit(1);
  });