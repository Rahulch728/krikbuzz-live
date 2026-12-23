require("dotenv").config();
const { pool } = require("./db");

pool
  .query("UPDATE matches SET name = $1, team_a = $2, team_b = $3 WHERE id = $4", [
    "India vs Pakistan",
    "India",
    "Pakistan",
    "demo",
  ])
  .then((r) => {
    console.log("updated rows:", r.rowCount);
    process.exit(0);
  })
  .catch((e) => {
    console.error("FAILED:", e.message);
    process.exit(1);
  });