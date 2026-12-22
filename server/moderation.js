// Message ko check karta hai. Abhi simple word filter hai;
// AI moderation Step 9 mein isi function ke andar jodenge.
const BLOCKED = new Set([
  "madarchod", "bhenchod", "behenchod", "chutiya", "gandu", "harami",
  "randi", "bhosdike", "bc", "mc", "fuck", "shit", "bitch", "asshole",
  "bastard", "idiot", "stupid", "loser",
]);

function normalize(text) {
  return text
    .toLowerCase()
    .replace(/0/g, "o")
    .replace(/1/g, "i")
    .replace(/3/g, "e")
    .replace(/4/g, "a")
    .replace(/[@]/g, "a")
    .replace(/[$]/g, "s")
    .replace(/[^a-z\s]/g, "")
    .replace(/(.)\1{2,}/g, "$1$1");
}

async function checkMessage(text) {
  const clean = normalize(text);
  const tokens = clean.split(/\s+/).filter(Boolean);
  for (const t of tokens) {
    if (BLOCKED.has(t)) return { ok: false, reason: "abusive language" };
  }
  const squashed = clean.replace(/\s+/g, "");
  for (const w of BLOCKED) {
    if (w.length >= 5 && squashed.includes(w)) {
      return { ok: false, reason: "abusive language" };
    }
  }
  return { ok: true };
}

module.exports = { checkMessage };