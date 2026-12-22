require("dotenv").config();
const { Pool } = require("pg");

const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: { rejectUnauthorized: false },
});

async function initDb() {
  await pool.query(`
    CREATE TABLE IF NOT EXISTS users (
      id SERIAL PRIMARY KEY,
      name TEXT NOT NULL,
      email TEXT UNIQUE NOT NULL,
      password_hash TEXT NOT NULL,
      role TEXT NOT NULL DEFAULT 'fan',
      created_at TIMESTAMPTZ DEFAULT now()
    )
  `);
  await pool.query(`
    CREATE TABLE IF NOT EXISTS matches (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      team_a TEXT NOT NULL,
      team_b TEXT NOT NULL,
      created_at TIMESTAMPTZ DEFAULT now()
    )
  `);
  await pool.query(`
    CREATE TABLE IF NOT EXISTS balls (
      seq SERIAL PRIMARY KEY,
      match_id TEXT NOT NULL REFERENCES matches(id),
      innings INT NOT NULL,
      over_no INT NOT NULL,
      ball_in_over INT NOT NULL,
      runs INT NOT NULL DEFAULT 0,
      extra_type TEXT,
      extra_runs INT NOT NULL DEFAULT 0,
      wicket BOOLEAN NOT NULL DEFAULT false,
      batter TEXT NOT NULL,
      bowler TEXT NOT NULL,
      created_at TIMESTAMPTZ DEFAULT now()
    )
  `);
  await pool.query(
    "CREATE INDEX IF NOT EXISTS balls_match_seq ON balls (match_id, seq)"
  );
  await pool.query(`
    INSERT INTO matches (id, name, team_a, team_b)
    VALUES ('demo', 'Blue Tigers vs Red Hawks', 'Blue Tigers', 'Red Hawks')
    ON CONFLICT (id) DO NOTHING
  `);
  console.log("Database ready");
}

module.exports = { pool, initDb };