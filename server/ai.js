require("dotenv").config();

const MODEL = process.env.GROQ_MODEL || "openai/gpt-oss-120b";
const URL = "https://api.groq.com/openai/v1/chat/completions";

// messages = [{ role: "system" | "user", content: "..." }]
async function askAI(messages, { maxTokens = 400, temperature = 0.7, timeoutMs = 10000 } = {}) {
  const key = process.env.GROQ_API_KEY;
  if (!key) throw new Error("GROQ_API_KEY is missing in .env");

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const body = { model: MODEL, messages, max_tokens: maxTokens, temperature };
    if (MODEL.includes("gpt-oss")) body.reasoning_effort = "low";

    const res = await fetch(URL, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: "Bearer " + key },
      body: JSON.stringify(body),
      signal: controller.signal,
    });

    if (!res.ok) {
      const t = await res.text();
      throw new Error("AI error " + res.status + ": " + t.slice(0, 200));
    }
    const data = await res.json();
    return (data.choices?.[0]?.message?.content || "").trim();
  } finally {
    clearTimeout(timer);
  }
}

module.exports = { askAI };