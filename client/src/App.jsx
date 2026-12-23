import { useState } from "react";
import Auth from "./Auth";
import Match from "./Match";
import { getUser, clearSession } from "./api";

export default function App() {
  const [user, setUser] = useState(getUser());

  function logout() {
    clearSession();
    setUser(null);
  }

  return (
    <>
      <div className="topbar">
        <div className="brand">
          Krik<span>buzz</span> Live
        </div>
        {user && (
          <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
            <span className="muted">
              {user.name} ({user.role})
            </span>
            <button className="btn ghost" onClick={logout}>
              Log out
            </button>
          </div>
        )}
      </div>

      {!user ? <Auth onLogin={setUser} /> : <Match matchId="demo" />}
    </>
  );
}