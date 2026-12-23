import { useState } from "react";
import { api } from "./api";

const SUGGESTIONS = [
  "Who is the top scorer?",
  "Who has taken the most wickets?",
  "What happened in the last over?",
  "What is the current run rate?",
];

export default function AskMatch({ matchId }) {
  const [question, setQuestion] = useState("");
  const [answer, setAnswer] = useState("");
  const [asked, setAsked] = useState("");
  const [loading, setLoading] = useState(false);
  const [err, setErr] = useState("");

  async function ask(q) {
    const text = (q ?? question).trim();
    if (!text || loading) return;
    setLoading(true);
    setErr("");
    setAnswer("");
    setAsked(text);
    try {
      const d = await api("/api/matches/" + matchId + "/ask", {
        method: "POST",
        body: { question: text },
      });
      setAnswer(d.answer || "No answer received.");
      setQuestion("");
    } catch (ex) {
      if (ex.status === 429) setErr("Too many questions. Please wait a minute and try again.");
      else setErr(ex.message || "Could not get an answer. Please try again.");
    } finally {
      setLoading(false);
    }
  }

  function onSubmit(e) {
    e.preventDefault();
    ask();
  }

  return (
    <div className="card">
      <h3 style={{ marginTop: 0 }}>Ask the match 🤖</h3>
      <p className="muted" style={{ marginTop: 0 }}>
        Ask anything about this match. Answers come only from the match data.
      </p>

      <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginBottom: 12 }}>
        {SUGGESTIONS.map((s) => (
          <button
            key={s}
            type="button"
            className="btn ghost"
            style={{ fontSize: "0.8rem", padding: "6px 10px" }}
            disabled={loading}
            onClick={() => ask(s)}
          >
            {s}
          </button>
        ))}
      </div>

      <form onSubmit={onSubmit} style={{ display: "flex", gap: 8 }}>
        <input
          aria-label="Ask a question about the match"
          placeholder="e.g. Who is the top scorer?"
          value={question}
          maxLength={300}
          onChange={(e) => setQuestion(e.target.value)}
          style={{ flex: 1 }}
        />
        <button type="submit" className="btn" disabled={!question.trim() || loading}>
          {loading ? "..." : "Ask"}
        </button>
      </form>

      <div role="status" aria-live="polite" style={{ marginTop: 12, minHeight: 24 }}>
        {loading && <p className="muted">Thinking...</p>}
        {err && <p className="bad">{err}</p>}
        {answer && !loading && (
          <div
            style={{
              padding: "10px 14px",
              borderRadius: 12,
              background: "var(--card2)",
              border: "1px solid var(--border)",
            }}
          >
            <div className="muted" style={{ fontSize: "0.8rem" }}>
              Q: {asked}
            </div>
            <div style={{ marginTop: 4, fontWeight: 600 }}>{answer}</div>
          </div>
        )}
      </div>
    </div>
  );
}