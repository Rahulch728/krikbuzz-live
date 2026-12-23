export const API = import.meta.env.VITE_API_URL || "http://localhost:4000";
export const WS_URL = API.replace(/^http/, "ws") + "/ws";

export function getToken() {
  return localStorage.getItem("kb_token");
}

export function getUser() {
  try {
    return JSON.parse(localStorage.getItem("kb_user"));
  } catch {
    return null;
  }
}

export function saveSession(token, user) {
  localStorage.setItem("kb_token", token);
  localStorage.setItem("kb_user", JSON.stringify(user));
}

export function clearSession() {
  localStorage.removeItem("kb_token");
  localStorage.removeItem("kb_user");
}

export async function api(path, { method = "GET", body } = {}) {
  const headers = { "Content-Type": "application/json" };
  const token = getToken();
  if (token) headers.Authorization = "Bearer " + token;

  const res = await fetch(API + path, {
    method,
    headers,
    body: body ? JSON.stringify(body) : undefined,
  });

  let data = {};
  try {
    data = await res.json();
  } catch {
    data = {};
  }

  if (res.status === 401 && token) {
    // token expire ya galat: dobara login karwao
    clearSession();
    window.location.reload();
  }

  if (!res.ok) {
    const err = new Error(data.error || "Request failed");
    err.status = res.status;
    throw err;
  }
  return data;
}