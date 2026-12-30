interface Env {
  DB: D1Database;
}

const json = (body: Record<string, unknown>, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" },
  });

const clean = (value: unknown, max: number) =>
  typeof value === "string" ? value.trim().slice(0, max) : "";

async function hash(value: string) {
  const bytes = new TextEncoder().encode(value);
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(digest)).map((b) => b.toString(16).padStart(2, "0")).join("");
}

export const onRequestPost: PagesFunction<Env> = async ({ request, env }) => {
  const origin = request.headers.get("Origin");
  if (origin) {
    try {
      const host = new URL(origin).hostname;
      if (host !== "palude.ir" && host !== "www.palude.ir" && !host.endsWith(".palude.pages.dev")) {
        return json({ ok: false, error: "Invalid request origin." }, 403);
      }
    } catch {
      return json({ ok: false, error: "Invalid request origin." }, 403);
    }
  }

  const length = Number(request.headers.get("Content-Length") || 0);
  if (length > 20000) return json({ ok: false, error: "Request is too large." }, 413);

  let input: Record<string, unknown>;
  try {
    input = await request.json() as Record<string, unknown>;
  } catch {
    return json({ ok: false, error: "Invalid request body." }, 400);
  }

  // Quietly accept bot submissions without storing them.
  if (clean(input.website, 200)) return json({ ok: true });

  const name = clean(input.name, 120);
  const company = clean(input.company, 160);
  const email = clean(input.email, 254).toLowerCase();
  const product = clean(input.product, 160);
  const quantity = clean(input.quantity, 120);
  const destination = clean(input.destination, 160);
  const incoterm = clean(input.incoterm, 40);
  const message = clean(input.message, 4000);

  if (!name || !product || !quantity || !destination || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return json({ ok: false, error: "Please check the required fields and email address." }, 400);
  }
  if (input.consent !== true) return json({ ok: false, error: "Please accept the privacy notice to submit the request." }, 400);

  const ip = request.headers.get("CF-Connecting-IP") || "unknown";
  const ipHash = await hash(ip);
  const now = Math.floor(Date.now() / 1000);
  const windowStart = now - 3600;

  await env.DB.prepare(
    "INSERT INTO rfq_rate_limits (ip_hash, window_started_at, request_count) VALUES (?, ?, 1) ON CONFLICT(ip_hash) DO UPDATE SET request_count = CASE WHEN window_started_at < ? THEN 1 ELSE request_count + 1 END, window_started_at = CASE WHEN window_started_at < ? THEN excluded.window_started_at ELSE window_started_at END"
  ).bind(ipHash, now, windowStart, windowStart).run();

  const rate = await env.DB.prepare(
    "SELECT request_count FROM rfq_rate_limits WHERE ip_hash = ?"
  ).bind(ipHash).first<{ request_count: number }>();
  if ((rate?.request_count || 0) > 5) return json({ ok: false, error: "Too many requests. Please try again later or contact us by email." }, 429);

  const id = crypto.randomUUID();
  const createdAt = new Date().toISOString();
  await env.DB.prepare(
    "INSERT INTO rfq_submissions (id, name, company, email, product, quantity, destination, incoterm, message, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)"
  ).bind(id, name, company, email, product, quantity, destination, incoterm, message, createdAt).run();

  // Apply the published 12-month retention period during normal submissions.
  await env.DB.prepare(
    "DELETE FROM rfq_submissions WHERE created_at < datetime('now', '-12 months')"
  ).run();
  await env.DB.prepare(
    "DELETE FROM rfq_rate_limits WHERE window_started_at < ?"
  ).bind(now - 86400).run();

  return json({ ok: true, reference: id });
};

export const onRequestGet: PagesFunction<Env> = async () =>
  json({ ok: false, error: "Method not allowed." }, 405);
