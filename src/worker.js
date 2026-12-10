import { DurableObject } from "cloudflare:workers";
import { makeAssignment, hashPin, verifyPin } from "./logic.js";
import PEOPLE from "./people.json";

const MAX_FAILS = 5;
const LOCK_MS = 5 * 60 * 1000;

const json = (body, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json", "Cache-Control": "no-store" }
  });

/**
 * One global instance holds the whole draw. A Durable Object processes
 * requests one at a time, so two people can never race each other, and its
 * storage is durable across deploys and restarts.
 */
export class Picker extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.ctx.blockConcurrencyWhile(async () => {
      const saved = await this.ctx.storage.get("people");
      const same = saved && saved.length === PEOPLE.length && saved.every((p, i) => p === PEOPLE[i]);
      if (same) return;
      const drawn = await this.ctx.storage.list({ prefix: "drawn:", limit: 1 });
      if (saved && drawn.size) { this.conflict = true; return; }   // list edited after draws began
      await this.ctx.storage.deleteAll();
      await this.ctx.storage.put({ people: PEOPLE, assignment: makeAssignment(PEOPLE) });
    });
  }

  async people() {
    if (this.conflict) return json({ error: "Participant list changed after draws began. An admin must reset." }, 409);
    const drawn = await this.ctx.storage.list({ prefix: "drawn:" });
    return json(PEOPLE.map(name => ({ name, drawn: drawn.has("drawn:" + name) })));
  }

  async draw(body) {
    if (this.conflict) return json({ error: "Participant list changed after draws began. An admin must reset." }, 409);
    const name = PEOPLE.find(p => p === body?.name);
    const pin = typeof body?.pin === "string" ? body.pin : "";
    if (!name) return json({ error: "Please choose your name from the list." }, 400);
    if (!/^\d{4,8}$/.test(pin)) return json({ error: "PIN must be 4 to 8 digits." }, 400);

    const lock = (await this.ctx.storage.get("lock:" + name)) || { count: 0, until: 0 };
    if (lock.until > Date.now())
      return json({ error: `Too many wrong PINs. Try again in ${Math.ceil((lock.until - Date.now()) / 1000)}s.` }, 429);

    let existing = await this.ctx.storage.get("drawn:" + name);
    const assignment = await this.ctx.storage.get("assignment");

    if (body.view && !existing)                                 // "view again" must never create a draw
      return json({ error: "This person has not drawn yet." }, 404);

    if (!existing) {                                            // first reveal: lock in the PIN
      const record = { ...(await hashPin(pin)), at: new Date().toISOString() };
      // hashing yields to other requests, so re-check before writing: a name can only ever be drawn once
      if (await this.ctx.storage.get("drawn:" + name))
        return json({ error: "This name was just drawn. Use the Participated page to view it." }, 409);
      await this.ctx.storage.put("drawn:" + name, record);
      return json({ result: assignment[name], first: true });
    }
    if (!(await verifyPin(pin, existing))) {
      lock.count++;
      if (lock.count >= MAX_FAILS) { lock.until = Date.now() + LOCK_MS; lock.count = 0; }
      await this.ctx.storage.put("lock:" + name, lock);
      return json({ error: "Wrong PIN." }, 401);
    }
    if (lock.count) await this.ctx.storage.delete("lock:" + name);
    return json({ result: assignment[name], first: false });
  }

  /** Record an admin login attempt; returns a lock response if too many failures. */
  async adminGate(ok) {
    const lock = (await this.ctx.storage.get("lock:__admin")) || { count: 0, until: 0 };
    if (lock.until > Date.now())
      return json({ error: `Too many failed logins. Try again in ${Math.ceil((lock.until - Date.now()) / 1000)}s.` }, 429);
    if (ok) { if (lock.count) await this.ctx.storage.delete("lock:__admin"); return null; }
    lock.count++;
    if (lock.count >= MAX_FAILS) { lock.until = Date.now() + LOCK_MS; lock.count = 0; }
    await this.ctx.storage.put("lock:__admin", lock);
    return json({ error: "Invalid username or password." }, 401);
  }

  async export() {
    const assignment = await this.ctx.storage.get("assignment");
    const drawn = await this.ctx.storage.list({ prefix: "drawn:" });
    return json(PEOPLE.map(name => ({
      giver: name,
      receiver: assignment[name],
      revealed: drawn.has("drawn:" + name),
      revealedAt: drawn.get("drawn:" + name)?.at ?? null
    })));
  }

  async reset() {
    await this.ctx.storage.deleteAll();
    this.conflict = false;
    await this.ctx.storage.put({ people: PEOPLE, assignment: makeAssignment(PEOPLE) });
    return json({ ok: true });
  }
}

// Compare via SHA-256 digests so timing doesn't leak how much of a credential matched.
async function sha(s) { return new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s))); }
async function safeEqual(a, b) {
  const [x, y] = await Promise.all([sha(a), sha(b)]);
  let d = 0; for (let i = 0; i < x.length; i++) d |= x[i] ^ y[i];
  return d === 0;
}

/** Validates HTTP Basic credentials against ADMIN_USER / ADMIN_PASSWORD secrets. Returns an error Response or null. */
async function requireAdmin(request, env, stub) {
  if (!env.ADMIN_USER || !env.ADMIN_PASSWORD) return json({ error: "Admin access is not configured." }, 503);
  let user = "", pass = "";
  const m = (request.headers.get("Authorization") || "").match(/^Basic (.+)$/);
  if (m) {
    try {
      const raw = atob(m[1]); const i = raw.indexOf(":");
      if (i >= 0) { user = raw.slice(0, i); pass = raw.slice(i + 1); }
    } catch {}
  }
  const ok = (await safeEqual(user, env.ADMIN_USER)) & (await safeEqual(pass, env.ADMIN_PASSWORD));
  const denied = await stub.adminGate(!!ok);
  return denied;
}

const csvCell = v => `"${String(v ?? "").replace(/"/g, '""')}"`;

export default {
  // Static files are served by the assets binding; only /api/* reaches this Worker.
  async fetch(request, env) {
    const { pathname } = new URL(request.url);
    const stub = env.PICKER.get(env.PICKER.idFromName("main"));

    // Reports whether secrets are visible to the running Worker (booleans only, never values).
    if (request.method === "GET" && pathname === "/api/health")
      return json({ ok: true, adminConfigured: !!(env.ADMIN_USER && env.ADMIN_PASSWORD) });

    if (request.method === "GET" && pathname === "/api/people") return stub.people();

    if (request.method === "POST" && pathname === "/api/draw") {
      let body;
      try { body = await request.json(); } catch { return json({ error: "Invalid request." }, 400); }
      return stub.draw(body);
    }

    if (pathname.startsWith("/api/admin/")) {
      const denied = await requireAdmin(request, env, stub);
      if (denied) return denied;

      if (request.method === "GET" && pathname === "/api/admin/export") return stub.export();

      if (request.method === "GET" && pathname === "/api/admin/export.csv") {
        const rows = await (await stub.export()).json();
        const csv = ["Giver,Receiver,Revealed,Revealed At",
          ...rows.map(r => [r.giver, r.receiver, r.revealed ? "yes" : "no", r.revealedAt].map(csvCell).join(","))].join("\r\n");
        return new Response(csv, { headers: {
          "Content-Type": "text/csv; charset=utf-8",
          "Content-Disposition": 'attachment; filename="christmas-friends.csv"',
          "Cache-Control": "no-store"
        } });
      }

      if (request.method === "POST" && pathname === "/api/admin/reset") return stub.reset();
    }
    return json({ error: "Not found" }, 404);
  }
};
