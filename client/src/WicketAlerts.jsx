import { useEffect, useRef, useState } from "react";

const KEY = "kb_wicket_alerts";

function supported() {
  return typeof window !== "undefined" && "Notification" in window;
}

// pehle se ON tha? (notification wale browser mein permission bhi honi chahiye)
function readSaved() {
  try {
    if (localStorage.getItem(KEY) !== "1") return false;
    return !supported() || Notification.permission === "granted";
  } catch {
    return false;
  }
}

function save(v) {
  try {
    localStorage.setItem(KEY, v);
  } catch {
    /* ignore */
  }
}

export default function WicketAlerts({ balls }) {
  const [enabled, setEnabled] = useState(readSaved);
  const [msg, setMsg] = useState("");
  const [banner, setBanner] = useState("");
  const ballsRef = useRef(balls);
  const seen = useRef(null); // null = abhi purani balls load ho rahi hain
  const bannerTimer = useRef(null);

  useEffect(() => {
    ballsRef.current = balls;
  });

  // shuru ke 3 second purani balls (replay) ke liye: unpe alert nahi
  useEffect(() => {
    const t = setTimeout(() => {
      const list = ballsRef.current;
      seen.current = list.length ? list[list.length - 1].seq : 0;
    }, 3000);
    return () => {
      clearTimeout(t);
      clearTimeout(bannerTimer.current);
    };
  }, []);

  useEffect(() => {
    if (seen.current === null) return;
    const fresh = balls.filter((b) => b.seq > seen.current);
    if (fresh.length === 0) return;
    seen.current = fresh[fresh.length - 1].seq;

    if (!enabled) return;
    if (fresh.length > 3) return; // bahut saari ek saath = reconnect replay, alert nahi

    const w = fresh.filter((b) => b.wicket).pop();
    if (!w) return;

    const text = w.batter + " is out, bowler " + w.bowler + " (over " + w.over_no + ")";
    setBanner(text);
    clearTimeout(bannerTimer.current);
    bannerTimer.current = setTimeout(() => setBanner(""), 8000);

    if (supported() && Notification.permission === "granted") {
      try {
        new Notification("WICKET!", { body: text, tag: "wicket-" + w.seq });
      } catch {
        /* kuch browsers (phone) allow nahi karte, banner dikh hi raha hai */
      }
    }
  }, [balls, enabled]);

  async function toggle() {
    setMsg("");
    if (enabled) {
      setEnabled(false);
      setBanner("");
      save("0");
      return;
    }

    // iPhone Safari jaise browsers: notification nahi, par page ka banner chalega
    if (!supported()) {
      setEnabled(true);
      save("1");
      setMsg("Pop-up notifications are not available in this browser. You will see a banner on this page when a wicket falls.");
      return;
    }

    let perm = Notification.permission;
    if (perm === "default") perm = await Notification.requestPermission();
    if (perm !== "granted") {
      setMsg("Notifications are blocked. Allow them from the lock icon next to the address bar, then try again.");
      return;
    }
    setEnabled(true);
    save("1");
  }

  return (
    <div className="card">
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12, flexWrap: "wrap" }}>
        <div>
          <h3 style={{ margin: 0 }}>Wicket alerts 🔔</h3>
          <p className="muted" style={{ margin: "4px 0 0" }}>
            Get a notification when a wicket falls. Keep this tab open.
          </p>
        </div>
        <button type="button" onClick={toggle} aria-pressed={enabled}>
          {enabled ? "Alerts ON" : "Turn on alerts"}
        </button>
      </div>

      {msg && (
        <p role="status" className="muted" style={{ margin: "10px 0 0" }}>
          {msg}
        </p>
      )}

      {banner && (
        <div
          role="alert"
          style={{
            marginTop: 12,
            padding: "10px 14px",
            borderRadius: 12,
            border: "1px solid var(--accent)",
            fontWeight: 800,
          }}
        >
          🔴 WICKET! {banner}
        </div>
      )}
    </div>
  );
}