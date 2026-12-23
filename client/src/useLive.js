import { useEffect, useState } from "react";
import { API, WS_URL } from "./api";

export function useLive(matchId) {
  const [balls, setBalls] = useState([]);
  const [commentary, setCommentary] = useState({});
  const [connected, setConnected] = useState(false);

  useEffect(() => {
    let ws = null;
    let stopped = false;
    let retry = 0;
    let timer = null;
    let lastSeq = 0;

    // purani commentary ek baar le aao
    fetch(API + "/api/matches/" + matchId + "/commentary?since=0")
      .then((r) => r.json())
      .then((d) => {
        const map = {};
        (d.commentary || []).forEach((c) => {
          map[c.seq] = c;
        });
        setCommentary((prev) => ({ ...map, ...prev }));
      })
      .catch(() => {});

    function connect() {
      ws = new WebSocket(WS_URL + "?matchId=" + matchId + "&since=" + lastSeq);

      ws.onopen = () => {
        retry = 0;
        setConnected(true);
      };

      ws.onmessage = (ev) => {
        let m;
        try {
          m = JSON.parse(ev.data);
        } catch {
          return;
        }

        if (m.type === "ball") {
          lastSeq = Math.max(lastSeq, m.seq);
          setBalls((prev) => {
            const last = prev[prev.length - 1];
            if (last && m.seq <= last.seq) return prev; // duplicate
            if (last && m.innings < last.innings) return [m]; // naya round shuru
            return [...prev, m];
          });
        } else if (m.type === "commentary") {
          setCommentary((prev) => ({ ...prev, [m.seq]: m }));
        }
      };

      ws.onclose = () => {
        setConnected(false);
        if (stopped) return;
        retry += 1;
        timer = setTimeout(connect, Math.min(1000 * 2 ** retry, 10000));
      };

      ws.onerror = () => {
        try {
          ws.close();
        } catch {
          /* ignore */
        }
      };
    }

    connect();

    return () => {
      stopped = true;
      clearTimeout(timer);
      if (ws) ws.close();
    };
  }, [matchId]);

  return { balls, commentary, connected };
}