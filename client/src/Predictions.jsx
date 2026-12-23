import { useCallback, useEffect, useState } from "react";
import { api, getUser } from "./api";

const MAX_OVERS = 5;
const BUCKETS = ["0-5", "6-10", "11+"];

// Wo overs jo abhi shuru nahi hue (server sirf inhi par prediction leta hai)
function openOptions(balls) {
  const opts = [];
  const last = balls[balls.length - 1];
  let inn = 1;
  let from = 1;
  if (last) {
    inn = last.innings;
    from = last.over_no + 1;
  }
  for (let o = from; o <= MAX_OVERS; o++) opts.push({ innings: inn, over: o });
  if (inn === 1) {
    for (let o = 1; o <= MAX_OVERS; o++) opts.push({ innings: 2, over: o });
  }
  return opts;
}

export default function Predictions({ matchId, balls }) {
  const [sel, setSel] = useState("");
  const [bucket, setBucket] = useState("");
  const [mine, setMine] = useState([]);
  const [board, setBoard] = useState([]);
  const [msg, setMsg] = useState(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const [sending, setSending] = useState(false);

  const me = getUser();
  const options = openOptions(balls);
  const keys = options.map((o) => o.innings + "-" + o.over);
  const value = keys.includes(sel) ? sel : keys[0] || "";

  const load = useCallback(async () => {
    try {
      const lb = await api("/api/matches/" + matchId + "/leaderboard");
      setBoard(lb.leaderboard || []);
      const mp = await api("/api/matches/" + matchId + "/predictions/mine");
      setMine(Array.isArray(mp) ? mp : mp.predictions || []);
      setError("");
    } catch (e) {
      setError(e.message || "Could not load predictions");
    } finally {
      setLoading(false);
    }
  }, [matchId]);

  useEffect(() => {
    load();
    const t = setInterval(load, 8000);
    return () => clearInterval(t);
  }, [load]);

  async function submit() {
    if (!value || !bucket) return;
    const [innings, over] = value.split("-").map(Number);
    setSending(true);
    setMsg(null);
    try {
      await api("/api/matches/" + matchId + "/predictions", {
        method: "POST",
        body: { innings, over, bucket },
      });
      setMsg({ ok: true, text: "Prediction saved ✔" });
      setBucket("");
      load();
    } catch (e) {
      setMsg({ ok: false, text: e.message || "Could not save prediction" });
    } finally {
      setSending(false);
    }
  }

  return (
    <div className="card">
      <h3 style={{ marginTop: 0 }}>Predict the over</h3>
      <p className="muted" style={{ marginTop: 0 }}>
        How many runs in the over? Exact bucket = 10 pts, neighbouring bucket = 3 pts.
      </p>

      {options.length === 0 ? (
        <p className="muted">No open over right now. A new match starts soon.</p>
      ) : (
        <>
          <label htmlFor="over-select" className="muted">
            Over
          </label>
          <select
            id="over-select"
            value={value}
            onChange={(e) => setSel(e.target.value)}
            style={{
              width: "100%",
              padding: "10px 12px",
              margin: "6px 0 12px",
              borderRadius: 10,
              border: "1px solid var(--border)",
              background: "var(--card2)",
              color: "var(--text)",
              fontSize: "1rem",
            }}
          >
            {options.map((o) => (
              <option key={o.innings + "-" + o.over} value={o.innings + "-" + o.over}>
                Innings {o.innings} · Over {o.over}
              </option>
            ))}
          </select>

          <div className="muted">Runs in that over</div>
          <div style={{ display: "flex", gap: 8, margin: "6px 0 12px" }} role="group" aria-label="Runs bucket">
            {BUCKETS.map((b) => (
              <button
                key={b}
                type="button"
                aria-pressed={bucket === b}
                className={"btn" + (bucket === b ? "" : " ghost")}
                style={{ flex: 1 }}
                onClick={() => setBucket(b)}
              >
                {b}
              </button>
            ))}
          </div>

          <button
            type="button"
            className="btn"
            style={{ width: "100%" }}
            disabled={!bucket || sending}
            onClick={submit}
          >
            {sending ? "Saving..." : "Submit prediction"}
          </button>
        </>
      )}

      <div role="status" aria-live="polite" style={{ minHeight: 24, marginTop: 8 }}>
        {msg && <span className={msg.ok ? "ok" : "bad"}>{msg.text}</span>}
      </div>

      {error && <p className="bad">{error}</p>}

      <h4 style={{ marginBottom: 6 }}>My predictions</h4>
      {loading ? (
        <p className="muted">Loading...</p>
      ) : mine.length === 0 ? (
        <p className="muted">No predictions yet.</p>
      ) : (
        mine.map((p) => (
          <div key={p.id} className="muted">
            Innings {p.innings} · Over {p.over} → <b style={{ color: "var(--text)" }}>{p.bucket}</b> ·{" "}
            {p.points === null || p.points === undefined ? "pending" : p.points + " pts"}
          </div>
        ))
      )}

      <h4 style={{ marginBottom: 6 }}>Leaderboard</h4>
      {loading ? (
        <p className="muted">Loading...</p>
      ) : board.length === 0 ? (
        <p className="muted">No scores yet. Be the first to predict!</p>
      ) : (
        board.slice(0, 10).map((r) => (
          <div
            key={r.user_id}
            style={{
              display: "flex",
              justifyContent: "space-between",
              padding: "6px 0",
              borderBottom: "1px solid var(--border)",
              fontWeight: me && me.id === r.user_id ? 800 : 400,
            }}
          >
            <span>
              {r.rank}. {r.name}
              {me && me.id === r.user_id ? " (you)" : ""}
            </span>
            <span>{r.points} pts</span>
          </div>
        ))
      )}
    </div>
  );
}