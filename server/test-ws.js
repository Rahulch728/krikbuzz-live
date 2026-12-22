const WebSocket = require("ws");

const since = process.argv[2] || "0";
const ws = new WebSocket("ws://localhost:4000/ws?matchId=demo&since=" + since);

ws.on("open", () => console.log("connected, since =", since));
ws.on("message", (data) => {
  const b = JSON.parse(data.toString());
  console.log(
    "seq", b.seq,
    "| over", b.over_no + "." + b.ball_in_over,
    "| runs", b.runs + b.extra_runs,
    b.wicket ? "| WICKET" : ""
  );
});
ws.on("close", () => console.log("closed"));