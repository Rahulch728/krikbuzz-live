const { askAI } = require("./ai");

askAI([
  {
    role: "user",
    content: "Write one short, exciting cricket commentary line: Aarav hits a SIX off Karan.",
  },
])
  .then((text) => console.log("AI says:", text))
  .catch((e) => console.error("FAILED:", e.message));