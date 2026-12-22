const WebSocket = require("ws");

const since = process.argv[2] || "0";
const ws = new WebSocket("ws://localhost:4000/ws?matchId=demo&since=" + since);

ws.on("open", () => console.log("connected, since =", since));

ws.on("message", (data) => {
  const m = JSON.parse(data.toString());
  if (m.type === "ball") {
    console.log("seq", m.seq, "| over", m.over_no, "| runs", m.runs);
  } else if (m.type === "chat") {
    console.log("CHAT", m.name + ":", m.body);
  } else if (m.type === "commentary") {
    console.log("COMMENTARY seq", m.seq, "(" + m.source + "):", m.text);
  }
});

ws.on("close", () => console.log("disconnected"));
ws.on("error", (e) => console.log("error:", e.message));