import "./match.css";
import { useEffect, useRef, useState } from "react";
import { api } from "./api";
import { useLive } from "./useLive";
import Predictions from "./Predictions";
import Chat from "./Chat";
import AskMatch from "./AskMatch";
import WicketAlerts from "./WicketAlerts";

const MAX_BALLS = 30; // 5 over
const MAX_WKTS = 10;

const isLegal = (b) => b.extra_type !== "wide" && b.extra_type !== "noball";
const oversText = (legal) => Math.floor(legal / 6) + "." + (legal % 6);
const runRate = (runs, legal) => (legal ? ((runs * 6) / legal).toFixed(2) : "0.00");

function chipFor(b) {
  if (b.wicket) return { t: "W", c: "w" };
  if (b.extra_type === "wide") return { t: "Wd", c: "extra" };
  if (b.extra_type === "noball") return { t: "Nb", c: "extra" };
  if (b.runs === 6) return { t: "6", c: "six" };
  if (b.runs === 4) return { t: "4", c: "four" };
  if (b.runs === 0) return { t: "•", c: "" };
  return { t: String(b.runs), c: "" };
}

// balls se dono innings ka score aur result nikalo
function summarize(balls, teamA, teamB) {
  const inn = {};
  for (const b of balls) {
    const s = (inn[b.innings] = inn[b.innings] || { runs: 0, wkts: 0, legal: 0 });
    s.runs += (b.runs || 0) + (b.extra_runs || 0);
    if (b.wicket) s.wkts += 1;
    if (isLegal(b)) s.legal += 1;
  }
  const s1 = inn[1];
  const s2 = inn[2];
  let result = null;
  if (s1 && s2) {
    if (s2.runs > s1.runs) {
      result = teamB + " won by " + (MAX_WKTS - s2.wkts) + " wickets";
    } else if (s2.wkts >= MAX_WKTS || s2.legal >= MAX_BALLS) {
      result = s2.runs < s1.runs ? teamA + " won by " + (s1.runs - s2.runs) + " runs" : "Match tied";
    }
  }
  return { inn, result };
}

export default function Match({ matchId }) {
  const { balls, commentary, chat, connected } = useLive(matchId);
  const [title, setTitle] = useState("Live match");
  const [teams, setTeams] = useState({ a: "Team A", b: "Team B" });
  const [prevMatch, setPrevMatch] = useState(null);
  const prevBalls = useRef([]);

  useEffect(() => {
    api("/api/matches")
      .then((d) => {
        const m = (d.matches || []).find((x) => x.id === matchId);
        if (m) {
          setTitle(m.name || m.team_a + " vs " + m.team_b);
          setTeams({ a: m.team_a || "Team A", b: m.team_b || "Team B" });
        }
      })
      .catch(() => {});
  }, [matchId]);

  // naya match shuru ho (balls reset) toh pichle match ka result yaad rakho
  useEffect(() => {
    const before = prevBalls.current;
    if (before.length > balls.length && before.length > 0) {
      const { inn, result } = summarize(before, teams.a, teams.b);
      setPrevMatch({ inn, result });
    }
    prevBalls.current = balls;
  }, [balls, teams]);

  const { inn: innings, result } = summarize(balls, teams.a, teams.b);
  const teamOf = (n) => (n === 1 ? teams.a : teams.b);

  const last = balls[balls.length - 1];
  const thisOver = last
    ? balls.filter((b) => b.innings === last.innings && b.over_no === last.over_no)
    : [];
  const feed = balls.slice(-30).reverse();

  // innings 2 chal rahi ho toh target ki line
  let chaseLine = null;
  if (innings[1] && innings[2] && !result) {
    const need = innings[1].runs + 1 - innings[2].runs;
    const left = MAX_BALLS - innings[2].legal;
    chaseLine = teams.b + " need " + need + " run" + (need === 1 ? "" : "s") + " from " + left + " ball" + (left === 1 ? "" : "s");
  }

  return (
    <>
      <div className="card">
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
          <h3 style={{ margin: 0 }}>{title}</h3>
          <span className={"live-badge" + (connected ? "" : " off")}>
            {connected ? "● LIVE" : "RECONNECTING"}
          </span>
        </div>

        {balls.length === 0 ? (
          <p className="muted">Waiting for the first ball...</p>
        ) : (
          <>
            <div className="score-hero" style={{ marginTop: 12 }}>
              {[1, 2].map((n) =>
                innings[n] ? (
                  <div key={n} className={"inn" + (last && last.innings === n ? " active" : "")}>
                    <div className="label">
                      {teamOf(n)} · Innings {n}
                    </div>
                    <div className="big">
                      {innings[n].runs}/{innings[n].wkts}
                    </div>
                    <div className="muted">
                      {oversText(innings[n].legal)} overs · RR {runRate(innings[n].runs, innings[n].legal)}
                    </div>
                  </div>
                ) : null
              )}
            </div>

            {chaseLine && (
              <p role="status" aria-live="polite" style={{ margin: "12px 0 0", fontWeight: 700 }}>
                {chaseLine}
              </p>
            )}
            {innings[1] && !innings[2] && (
              <p className="muted" style={{ margin: "12px 0 0" }}>
                Target for {teams.b}: {innings[1].runs + 1}
              </p>
            )}
            {result && (
              <div
                role="status"
                aria-live="polite"
                style={{
                  marginTop: 12,
                  padding: "10px 14px",
                  borderRadius: 12,
                  border: "1px solid var(--accent)",
                  fontWeight: 800,
                }}
              >
                🏆 {result}
              </div>
            )}
          </>
        )}
      </div>

      {prevMatch && (
        <div className="card">
          <h3 style={{ marginTop: 0 }}>Previous match</h3>
          {[1, 2].map((n) =>
            prevMatch.inn[n] ? (
              <div key={n} className="muted">
                {teamOf(n)}: {prevMatch.inn[n].runs}/{prevMatch.inn[n].wkts} (
                {oversText(prevMatch.inn[n].legal)} ov)
              </div>
            ) : null
          )}
          {prevMatch.result && <p style={{ margin: "8px 0 0", fontWeight: 800 }}>🏆 {prevMatch.result}</p>}
        </div>
      )}

      {thisOver.length > 0 && (
        <div className="card">
          <h3 style={{ marginTop: 0 }}>This over</h3>
          <div className="chips">
            {thisOver.map((b) => {
              const c = chipFor(b);
              return (
                <div key={b.seq} className={"chip " + c.c}>
                  {c.t}
                </div>
              );
            })}
          </div>
        </div>
      )}

      <WicketAlerts balls={balls} />

      <Predictions matchId={matchId} balls={balls} />

      <Chat matchId={matchId} messages={chat} />

      <AskMatch matchId={matchId} />

      <div className="card">
        <h3 style={{ marginTop: 0 }}>Live commentary</h3>
        {feed.length === 0 && <p className="muted">No balls yet.</p>}
        <div aria-live="polite">
          {feed.map((b) => {
            const c = chipFor(b);
            const com = commentary[b.seq];
            return (
              <div key={b.seq} className="feed-item">
                <div className="feed-meta">
                  Ov {b.over_no}
                  <div className={"chip " + c.c} style={{ marginTop: 4 }}>
                    {c.t}
                  </div>
                </div>
                <div className="feed-text">
                  <div className="muted">
                    {b.bowler} to {b.batter}
                  </div>
                  {com ? (
                    <div>
                      {com.text}
                      {com.source === "ai" && <span className="badge">AI</span>}
                    </div>
                  ) : (
                    <div className="muted">...</div>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </>
  );
}