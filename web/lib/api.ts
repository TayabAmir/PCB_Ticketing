import { progress } from "./progress";

const TOKEN_KEY = "pcb_token";

export const getToken = () => (typeof window === "undefined" ? null : localStorage.getItem(TOKEN_KEY));
export const setToken = (t: string | null) => {
  if (typeof window === "undefined") return;
  if (t) localStorage.setItem(TOKEN_KEY, t); else localStorage.removeItem(TOKEN_KEY);
};

export class ApiError extends Error {
  constructor(public status: number, message: string) { super(message); }
}

function messageOf(body: unknown, status: number): string {
  const d = (body as { detail?: unknown })?.detail;
  if (typeof d === "string") return d;
  if (Array.isArray(d) && d[0]?.msg) return String(d[0].msg).replace(/^Value error, /, "");
  if (status === 429) return "Too many requests. Please wait a moment and try again.";
  return "Something went wrong. Please try again.";
}

/** Client-side API call through the same-origin /api proxy. Shows the top loading bar unless `quiet`
 * (use quiet for background polling, so the bar doesn't flash every few seconds). */
export async function api<T>(path: string, init: RequestInit & { json?: unknown; quiet?: boolean } = {}): Promise<T> {
  const { quiet, ...rest } = init;
  if (quiet) return request<T>(path, rest);
  progress.start();
  try { return await request<T>(path, rest); } finally { progress.done(); }
}

async function request<T>(path: string, init: RequestInit & { json?: unknown }): Promise<T> {
  const headers = new Headers(init.headers);
  const t = getToken();
  if (t) headers.set("Authorization", `Bearer ${t}`);
  let body = init.body;
  if (init.json !== undefined) { headers.set("Content-Type", "application/json"); body = JSON.stringify(init.json); }
  const res = await fetch(`/api${path}`, { ...init, headers, body });
  if (!res.ok) {
    let b: unknown = null;
    try { b = await res.json(); } catch { /* not json */ }
    throw new ApiError(res.status, messageOf(b, res.status));
  }
  return (res.headers.get("content-type") || "").includes("json") ? ((await res.json()) as T) : (undefined as T);
}

export async function apiBlob(path: string): Promise<Blob> {
  const t = getToken();
  const res = await fetch(`/api${path}`, { headers: t ? { Authorization: `Bearer ${t}` } : {} });
  if (!res.ok) throw new ApiError(res.status, "Download failed");
  return res.blob();
}

/** Downloads a file, using the filename the server chose (Content-Disposition). */
export async function apiDownload(path: string, fallbackName: string): Promise<void> {
  progress.start();
  try { await download(path, fallbackName); } finally { progress.done(); }
}
async function download(path: string, fallbackName: string): Promise<void> {
  const t = getToken();
  const res = await fetch(`/api${path}`, { headers: t ? { Authorization: `Bearer ${t}` } : {} });
  if (!res.ok) throw new ApiError(res.status, "Download failed");
  const cd = res.headers.get("Content-Disposition") ?? "";
  const star = /filename\*=UTF-8''([^;]+)/i.exec(cd);
  const plain = /filename="([^"]+)"/i.exec(cd);
  let name = fallbackName;
  try { name = star ? decodeURIComponent(star[1]) : plain ? plain[1] : fallbackName; } catch { /* keep fallback */ }
  const url = URL.createObjectURL(await res.blob());
  const a = document.createElement("a"); a.href = url; a.download = name; a.click();
  URL.revokeObjectURL(url);
}

/** Server-component fetch straight to the backend (no browser, no token). */
export async function serverApi<T>(path: string): Promise<T | null> {
  const base = process.env.API_URL || "http://localhost:8000";
  try {
    const res = await fetch(`${base}/api${path}`, { cache: "no-store" });
    return res.ok ? ((await res.json()) as T) : null;
  } catch { return null; }
}
