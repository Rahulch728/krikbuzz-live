import "./match.css";
import { useEffect, useState } from "react";
import { api } from "./api";
import { useLive } from "./useLive";

const isLegal = (b) => b.extra_type !== "wide" && b.extra_type !== "noball";
const oversText = (legal) => Math.floor(legal / 6) + "." + (legal % 6);

function chipFor(b) {
  if (b.wicket) return { t: "W", c: "w" };
  if (b.extra_type === "wide") return { t: "Wd", c: "extra" };
  if (b.extra_type === "noball") return { t: "Nb", c: "extra" };
  if (b.runs === 6) return { t: "6", c: "six" };
  if (b.runs === 4) return { t: "4", c: "four" };
  if (b.runs === 0) return { t: "•", c: "" };
  return { t: String(b.runs), c: "" };
}

export default function Match({ matchId }) {
  const { balls, commentary, connected } = useLive(matchId);
  const [title, setTitle] = useState("Live match");

  useEffect(() => {
    api("/api/matches")
      .then((d) => {
        const m = (d.matches || []).find((x) => x.id === matchId);
        if (m) setTitle(m.name || m.team_a + " vs " + m.team_b);
      })
      .catch(() => {});
  }, [matchId]);

  // har innings ka score balls se nikalo
  const innings = {};
  for (const b of balls) {
    const s = (innings[b.innings] = innings[b.innings] || { runs: 0, wkts: 0, legal: 0 });
    s.runs += (b.runs || 0) + (b.extra_runs || 0);
    if (b.wicket) s.wkts += 1;
    if (isLegal(b)) s.legal += 1;
  }

  const last = balls[balls.length - 1];
  const thisOver = last
    ? balls.filter((b) => b.innings === last.innings && b.over_no === last.over_no)
    : [];
  const feed = balls.slice(-30).reverse();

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
          <div className="score-hero" style={{ marginTop: 12 }}>
            {[1, 2].map((n) =>
              innings[n] ? (
                <div key={n} className={"inn" + (last && last.innings === n ? " active" : "")}>
                  <div className="label">Innings {n}</div>
                  <div className="big">
                    {innings[n].runs}/{innings[n].wkts}
                  </div>
                  <div className="muted">{oversText(innings[n].legal)} overs</div>
                </div>
              ) : null
            )}
          </div>
        )}
      </div>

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

      <div className="card">
        <h3 style={{ marginTop: 0 }}>Live commentary</h3>
        {feed.length === 0 && <p className="muted">No balls yet.</p>}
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
    </>
  );
}