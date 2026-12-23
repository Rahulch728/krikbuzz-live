import { useState } from "react";
import { api, saveSession } from "./api";

export default function Auth({ onLogin }) {
  const [mode, setMode] = useState("login");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  async function submit(e) {
    e.preventDefault();
    setError("");
    setLoading(true);
    try {
      const body =
        mode === "signup" ? { name, email, password } : { email, password };
      const data = await api("/api/auth/" + mode, { method: "POST", body });
      saveSession(data.token, data.user);
      onLogin(data.user);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="card" style={{ maxWidth: 420, margin: "30px auto" }}>
      <h2 style={{ marginTop: 0 }}>
        {mode === "login" ? "Welcome back" : "Create your account"}
      </h2>
      <p className="muted">Follow the match live, predict overs, chat with fans.</p>

      <form onSubmit={submit}>
        {mode === "signup" && (
          <input
            placeholder="Your name"
            value={name}
            onChange={(e) => setName(e.target.value)}
            required
          />
        )}
        <input
          type="email"
          placeholder="Email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          required
        />
        <input
          type="password"
          placeholder="Password (min 6 characters)"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          required
        />

        {error && <p className="bad">{error}</p>}

        <button className="btn" style={{ width: "100%" }} disabled={loading}>
          {loading ? "Please wait..." : mode === "login" ? "Log in" : "Sign up"}
        </button>
      </form>

      <p className="muted" style={{ textAlign: "center", marginBottom: 0 }}>
        {mode === "login" ? "New here? " : "Already have an account? "}
        <a
          href="#"
          style={{ color: "var(--accent2)" }}
          onClick={(e) => {
            e.preventDefault();
            setError("");
            setMode(mode === "login" ? "signup" : "login");
          }}
        >
          {mode === "login" ? "Sign up" : "Log in"}
        </a>
      </p>
    </div>
  );
}