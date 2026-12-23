import { useEffect, useState } from "react";
import { API, WS_URL } from "./api";

// chat messages ko id se jodo, duplicate hatao, aakhri 100 rakho
function mergeChat(prev, incoming) {
  const map = new Map();
  for (const m of prev) map.set(m.id, m);
  for (const m of incoming) map.set(m.id, m);
  return [...map.values()].sort((a, b) => a.id - b.id).slice(-100);
}

export function useLive(matchId) {
  const [balls, setBalls] = useState([]);
  const [commentary, setCommentary] = useState({});
  const [chat, setChat] = useState([]);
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

    // purani chat ek baar le aao (aakhri 50)
    fetch(API + "/api/matches/" + matchId + "/chat?since=0")
      .then((r) => r.json())
      .then((d) => {
        setChat((prev) => mergeChat(prev, d.messages || []));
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
        } else if (m.type === "chat") {
          setChat((prev) => mergeChat(prev, [m]));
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

  return { balls, commentary, chat, connected };
}