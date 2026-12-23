const { pool } = require("./db");

const MAX_OVERS = 5;
const MAX_WICKETS = 10;
// 0 = match khatam hote hi turant naya match (har 3 second mein ek ball chalti rahe)
const RESULT_PAUSE_MS = 0;

// Innings 1: TEAM_A batting, TEAM_B bowling. Innings 2: ulta.
// batters = batting order, bowlers = over ke hisaab se ghoomte hain
const TEAM_A = {
  batters: ["Virat", "Rohit", "Shubham Gill", "KL Rahul", "Dinesh", "Rishabh", "Ishaan", "Iyer", "Suryakumar", "Abhishek", "Hardik"],
  bowlers: ["Bumrah", "Siraj", "Kuldeep", "Jadeja", "Arshdeep"],
};
const TEAM_B = {
  batters: ["Babar Azam", "Rizwan", "Fakhar Zaman", "Shadab Khan", "Iftikhar", "Shaheen Afridi", "Haris Rauf", "Naseem Shah", "Imad Wasim", "Hasan Ali", "Usman"],
  bowlers: ["Wasim Akram", "Waqar Younis", "Imran khan", "Sajid Khan", "Noman A"],
};

const listeners = [];
function onBall(fn) {
  listeners.push(fn);
}

function pickRuns() {
  const r = Math.random() * 100;
  if (r < 32) return 0;
  if (r < 64) return 1;
  if (r < 74) return 2;
  if (r < 76) return 3;
  if (r < 90) return 4;
  return 6;
}

function pickOutcome() {
  const r = Math.random() * 100;
  if (r < 4) return { extra_type: "wide", runs: 0, extra_runs: 1, wicket: false };
  if (r < 6) return { extra_type: "noball", runs: pickRuns(), extra_runs: 1, wicket: false };
  if (r < 12) return { extra_type: null, runs: 0, extra_runs: 0, wicket: true };
  return { extra_type: null, runs: pickRuns(), extra_runs: 0, wicket: false };
}

function oversText(legal) {
  return Math.floor(legal / 6) + "." + (legal % 6);
}

async function inningsStats(matchId, innings) {
  const r = await pool.query(
    `SELECT
       COALESCE(SUM(runs + extra_runs), 0)::int AS runs,
       COUNT(*) FILTER (WHERE wicket)::int AS wickets,
       COUNT(*) FILTER (WHERE extra_type IS NULL)::int AS legal,
       COUNT(*)::int AS deliveries
     FROM balls WHERE match_id = $1 AND innings = $2`,
    [matchId, innings]
  );
  return r.rows[0];
}

function isDone(s, target) {
  return (
    s.legal >= MAX_OVERS * 6 ||
    s.wickets >= MAX_WICKETS ||
    (target !== null && s.runs > target)
  );
}

// Ab tak ki balls dekhkar pata karo kaun strike par hai (batting order ka index)
async function strikerIndex(matchId, innings) {
  const r = await pool.query(
    "SELECT runs, extra_type, wicket, ball_in_over FROM balls WHERE match_id = $1 AND innings = $2 ORDER BY seq",
    [matchId, innings]
  );
  let striker = 0;
  let nonStriker = 1;
  let next = 2;
  for (const b of r.rows) {
    if (b.wicket) {
      striker = next;
      next += 1;
    } else if (b.runs % 2 === 1) {
      [striker, nonStriker] = [nonStriker, striker];
    }
    if (!b.extra_type && b.ball_in_over === 6) {
      [striker, nonStriker] = [nonStriker, striker];
    }
  }
  return striker;
}

async function getScore(matchId) {
  const m = await pool.query("SELECT * FROM matches WHERE id = $1", [matchId]);
  const match = m.rows[0];
  if (!match) return null;

  const stats = {};
  const innings = [];
  for (const n of [1, 2]) {
    const s = await inningsStats(matchId, n);
    stats[n] = s;
    if (n === 2 && s.deliveries === 0) continue;
    innings.push({
      innings: n,
      team: n === 1 ? match.team_a : match.team_b,
      runs: s.runs,
      wickets: s.wickets,
      overs: oversText(s.legal),
      run_rate: s.legal ? Number(((s.runs * 6) / s.legal).toFixed(2)) : 0,
    });
  }

  let status = "in_progress";
  let result = null;
  if (innings.length === 2 && isDone(stats[2], stats[1].runs)) {
    status = "completed";
    if (stats[2].runs > stats[1].runs) {
      result = match.team_b + " won by " + (MAX_WICKETS - stats[2].wickets) + " wickets";
    } else if (stats[2].runs < stats[1].runs) {
      result = match.team_a + " won by " + (stats[1].runs - stats[2].runs) + " runs";
    } else {
      result = "Match tied";
    }
  }

  return {
    id: match.id,
    name: match.name,
    team_a: match.team_a,
    team_b: match.team_b,
    max_overs: MAX_OVERS,
    target: innings.length === 2 ? innings[0].runs + 1 : null,
    status,
    result,
    innings,
  };
}

let busy = false;
const finishedAt = {};

async function tickOnce(matchId, force = false) {
  if (busy) return null;
  busy = true;
  try {
    const m = await pool.query("SELECT * FROM matches WHERE id = $1", [matchId]);
    const match = m.rows[0];
    if (!match) return undefined;

    const last = await pool.query(
      "SELECT COALESCE(MAX(innings), 1) AS inn FROM balls WHERE match_id = $1",
      [matchId]
    );
    let innings = last.rows[0].inn;
    let s = await inningsStats(matchId, innings);
    let target = null;
    if (innings === 2) {
      target = (await inningsStats(matchId, 1)).runs;
    }

    if (isDone(s, target)) {
      if (innings === 1) {
        innings = 2;
        target = s.runs;
        s = await inningsStats(matchId, 2);
      } else {
        if (!finishedAt[matchId]) finishedAt[matchId] = Date.now();
        if (!force && Date.now() - finishedAt[matchId] < RESULT_PAUSE_MS) return null;
        await pool.query("DELETE FROM balls WHERE match_id = $1", [matchId]);
        await pool.query("UPDATE matches SET round = round + 1 WHERE id = $1", [matchId]);
        finishedAt[matchId] = null;
        innings = 1;
        s = { runs: 0, wickets: 0, legal: 0, deliveries: 0 };
      }
    }

    const o = pickOutcome();
    const isLegal = !o.extra_type;
    const overNo = Math.floor(s.legal / 6) + 1;
    const legalAfter = s.legal + (isLegal ? 1 : 0);
    const ballInOver = legalAfter - (overNo - 1) * 6;

    const batTeam = innings === 1 ? TEAM_A : TEAM_B;
    const bowlTeam = innings === 1 ? TEAM_B : TEAM_A;
    const idx = await strikerIndex(matchId, innings);
    const batter = batTeam.batters[Math.min(idx, batTeam.batters.length - 1)];
    const bowler = bowlTeam.bowlers[(overNo - 1) % bowlTeam.bowlers.length];

    const r = await pool.query(
      `INSERT INTO balls
         (match_id, innings, over_no, ball_in_over, runs, extra_type, extra_runs, wicket, batter, bowler)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)
       RETURNING *`,
      [matchId, innings, overNo, ballInOver, o.runs, o.extra_type, o.extra_runs, o.wicket, batter, bowler]
    );
    const ball = r.rows[0];
    listeners.forEach((fn) => {
      try {
        fn(ball);
      } catch (e) {
        console.error("listener error:", e.message);
      }
    });
    return ball;
  } finally {
    busy = false;
  }
}

function startSimulator(matchId = "demo") {
  setInterval(() => {
    tickOnce(matchId).catch((e) => console.error("simulator error:", e.message));
  }, 3000);
  console.log("Simulator started for match: " + matchId);
}

module.exports = { startSimulator, tickOnce, getScore, onBall };