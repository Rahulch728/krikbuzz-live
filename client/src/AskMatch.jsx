import { useEffect, useRef, useState } from "react";
import { api } from "./api";

const SUGGESTIONS = [
  "Who is the top scorer?",
  "Who has taken the most wickets?",
  "What happened in the last over?",
  "What is the current run rate?",
];

// Voice input works in Chrome, Edge and Safari. Other browsers simply do not show the mic.
const SpeechRecognition =
  typeof window !== "undefined"
    ? window.SpeechRecognition || window.webkitSpeechRecognition
    : undefined;

function speak(text) {
  if (typeof window === "undefined" || !("speechSynthesis" in window)) return;
  window.speechSynthesis.cancel();
  const u = new SpeechSynthesisUtterance(text);
  u.lang = "en-IN";
  window.speechSynthesis.speak(u);
}

export default function AskMatch({ matchId }) {
  const [question, setQuestion] = useState("");
  const [answer, setAnswer] = useState("");
  const [asked, setAsked] = useState("");
  const [loading, setLoading] = useState(false);
  const [err, setErr] = useState("");
  const [listening, setListening] = useState(false);
  const recRef = useRef(null);

  // stop the microphone and any speech when the card goes away
  useEffect(() => {
    return () => {
      if (recRef.current) recRef.current.abort();
      if (typeof window !== "undefined" && "speechSynthesis" in window) {
        window.speechSynthesis.cancel();
      }
    };
  }, []);

  async function ask(q, byVoice) {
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
      const reply = d.answer || "No answer received.";
      setAnswer(reply);
      setQuestion("");
      // a question asked by voice is answered by voice too
      if (byVoice) speak(reply);
    } catch (ex) {
      if (ex.status === 429) setErr("Too many questions. Please wait a minute and try again.");
      else setErr(ex.message || "Could not get an answer. Please try again.");
    } finally {
      setLoading(false);
    }
  }

  function toggleListening() {
    if (!SpeechRecognition) return;
    if (listening) {
      if (recRef.current) recRef.current.stop();
      return;
    }

    const rec = new SpeechRecognition();
    rec.lang = "en-IN";
    rec.interimResults = true;
    rec.maxAlternatives = 1;
    let heard = "";

    rec.onstart = () => {
      setListening(true);
      setErr("");
      if ("speechSynthesis" in window) window.speechSynthesis.cancel();
    };
    rec.onresult = (e) => {
      let text = "";
      for (let i = 0; i < e.results.length; i++) text += e.results[i][0].transcript;
      heard = text.slice(0, 300);
      setQuestion(heard);
    };
    rec.onerror = (e) => {
      if (e.error === "not-allowed" || e.error === "service-not-allowed") {
        setErr("Microphone is blocked. Allow the microphone for this site and try again.");
      } else if (e.error === "no-speech") {
        setErr("I did not hear anything. Tap the mic and try again.");
      } else if (e.error !== "aborted") {
        setErr("Voice input failed. You can type your question instead.");
      }
    };
    rec.onend = () => {
      setListening(false);
      recRef.current = null;
      if (heard.trim()) ask(heard, true);
    };

    recRef.current = rec;
    try {
      rec.start();
    } catch {
      recRef.current = null;
      setErr("Could not start the microphone. Please try again.");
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
        {SpeechRecognition ? " Tap the mic to ask by voice." : ""}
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
        {SpeechRecognition && (
          <button
            type="button"
            className="btn ghost"
            onClick={toggleListening}
            disabled={loading}
            aria-pressed={listening}
            aria-label={listening ? "Stop listening" : "Ask by voice"}
            title={listening ? "Stop listening" : "Ask by voice"}
          >
            {listening ? "⏹" : "🎤"}
          </button>
        )}
        <button type="submit" className="btn" disabled={!question.trim() || loading}>
          {loading ? "..." : "Ask"}
        </button>
      </form>

      <div role="status" aria-live="polite" style={{ marginTop: 12, minHeight: 24 }}>
        {listening && <p className="muted">Listening... speak your question.</p>}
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