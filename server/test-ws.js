const WebSocket = require("ws");

const since = process.argv[2] || "0";
const ws = new WebSocket("ws://localhost:4000/ws?matchId=demo&since=" + since);

ws.on("open", () => console.log("connected, since =", since));
ws.on("message", (data) => {
  const m = JSON.parse(data.toString());
  if (m.type === "chat") {
    console.log("CHAT", m.name + ":", m.body);
  } else {
    console.log(
      "seq", m.seq,
      "| over", m.over_no + "." + m.ball_in_over,
      "| runs", m.runs + m.extra_runs,
      m.wicket ? "| WICKET" : ""
    );
  }
});
ws.on("close", () => console.log("closed"));