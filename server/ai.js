require("dotenv").config();

const DEFAULT_MODEL = process.env.GROQ_MODEL || "openai/gpt-oss-120b";
const URL = "https://api.groq.com/openai/v1/chat/completions";

// messages = [{ role: "system" | "user", content: "..." }]
// options.model se alag feature ke liye alag model chun sakte ho (har model ka apna quota hota hai)
async function askAI(
  messages,
  { maxTokens = 400, temperature = 0.7, timeoutMs = 10000, model = DEFAULT_MODEL } = {}
) {
  const key = process.env.GROQ_API_KEY;
  if (!key) throw new Error("GROQ_API_KEY is missing in .env");

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const body = { model, messages, max_tokens: maxTokens, temperature };
    if (model.includes("gpt-oss")) body.reasoning_effort = "low";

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
    let text = (data.choices?.[0]?.message?.content || "").trim();
    // kuch models <think>...</think> likhte hain, usse hata do
    text = text.replace(/<think>[\s\S]*?<\/think>/g, "").trim();
    return text;
  } finally {
    clearTimeout(timer);
  }
}

module.exports = { askAI };