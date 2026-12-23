const BASE = "http://localhost:4000/api";

async function main() {
  const question = process.argv.slice(2).join(" ") || "Who is the top scorer?";

  const login = await fetch(BASE + "/auth/login", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email: "test@example.com", password: "123456" }),
  });
  const data = await login.json();
  if (!data.token) return console.log("login failed:", data);

  const r = await fetch(BASE + "/matches/demo/ask", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: "Bearer " + data.token,
    },
    body: JSON.stringify({ question }),
  });
  console.log("Q:", question);
  console.log(r.status, await r.json());
}

main().catch((e) => console.log("FAILED:", e.message));