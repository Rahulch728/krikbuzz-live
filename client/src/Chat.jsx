import { useEffect, useRef, useState } from "react";
import { api, getUser } from "./api";

const MAX_LEN = 200;

export default function Chat({ matchId, messages }) {
  const [text, setText] = useState("");
  const [sending, setSending] = useState(false);
  const [err, setErr] = useState("");
  const listRef = useRef(null);
  const me = getUser();

  // naya message aaye toh list neeche tak scroll ho
  useEffect(() => {
    const el = listRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [messages.length]);

  async function send(e) {
    e.preventDefault();
    const t = text.trim();
    if (!t || sending) return;
    setSending(true);
    setErr("");
    try {
      await api("/api/matches/" + matchId + "/chat", { method: "POST", body: { text: t } });
      setText("");
    } catch (ex) {
      if (ex.status === 429) setErr("Slow down! You can send 5 messages every 10 seconds.");
      else if (ex.status === 422) setErr("🚫 " + (ex.message || "Message blocked"));
      else setErr(ex.message || "Could not send message");
    } finally {
      setSending(false);
    }
  }

  const timeOf = (iso) => {
    try {
      return new Date(iso).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
    } catch {
      return "";
    }
  };

  return (
    <div className="card">
      <h3 style={{ marginTop: 0 }}>Fan chat</h3>

      <div
        ref={listRef}
        role="log"
        aria-live="polite"
        aria-label="Fan chat messages"
        style={{ maxHeight: 260, overflowY: "auto", marginBottom: 12 }}
      >
        {messages.length === 0 ? (
          <p className="muted">No messages yet. Say hi to the other fans!</p>
        ) : (
          messages.map((m) => (
            <div
              key={m.id}
              style={{ padding: "6px 0", borderBottom: "1px solid var(--border)", wordBreak: "break-word" }}
            >
              <span style={{ fontWeight: 800, color: me && me.id === m.user_id ? "var(--accent)" : "var(--text)" }}>
                {m.name}
                {me && me.id === m.user_id ? " (you)" : ""}
              </span>{" "}
              <span className="muted" style={{ fontSize: "0.75rem" }}>
                {timeOf(m.created_at)}
              </span>
              <div>{m.body}</div>
            </div>
          ))
        )}
      </div>

      <form onSubmit={send} style={{ display: "flex", gap: 8 }}>
        <input
          aria-label="Type a chat message"
          placeholder="Say something about the match..."
          value={text}
          maxLength={MAX_LEN}
          onChange={(e) => setText(e.target.value)}
          style={{ flex: 1 }}
        />
        <button type="submit" className="btn" disabled={!text.trim() || sending}>
          {sending ? "..." : "Send"}
        </button>
      </form>

      <div className="muted" style={{ fontSize: "0.75rem", marginTop: 4 }}>
        {text.length}/{MAX_LEN}
      </div>

      <div role="alert" style={{ minHeight: 22, marginTop: 4 }}>
        {err && <span className="bad">{err}</span>}
      </div>
    </div>
  );
}