// จำลอง portal (system.banpadengschool.ac.th) ในเทสต์: ระบบนี้ไม่มีหน้าล็อกอินของตัวเองแล้ว
// POST /api/auth/login ในเทสต์ = ล็อกอินที่ portal (ตรวจรหัสจากตาราง users เดียวกัน → สร้าง session portal)
// แล้วออกรหัส SSO ผูก session portal → GET /sso ของระบบนี้ → ได้ cookie ของระบบนี้ (เหมือนผู้ใช้จริงกดไอคอนใน portal)
import realWorker from "../src/index.js";
import { verifyPassword } from "../src/lib/crypto.js";
import { createSession } from "../src/lib/auth-sessions.js";

async function sha256Hex(text) {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");
}
const json = (data, status) => new Response(JSON.stringify(data), { status, headers: { "Content-Type": "application/json" } });

// คืน { portalSid, cookie } สำหรับบัญชีนี้
export async function portalLogin(env, origin, userId, request) {
  const session = await createSession(env, userId, request || new Request(origin + "/"), "system");
  return { portalSid: session.sid, cookie: await ssoCookie(env, origin, userId, session.sid) };
}
export async function ssoCookie(env, origin, userId, portalSid) {
  await env.DB.batch([
    env.DB.prepare(`CREATE TABLE IF NOT EXISTS grades_sso_codes (code_hash TEXT PRIMARY KEY, user_id INTEGER NOT NULL, session_version INTEGER NOT NULL, expires_at INTEGER NOT NULL)`),
    env.DB.prepare(`CREATE TABLE IF NOT EXISTS sso_code_parents (code_hash TEXT PRIMARY KEY, parent_sid TEXT NOT NULL, expires_at INTEGER NOT NULL)`),
  ]);
  const u = await env.DB.prepare("SELECT session_version FROM users WHERE id = ?").bind(userId).first();
  const code = [...crypto.getRandomValues(new Uint8Array(32))].map((b) => b.toString(16).padStart(2, "0")).join("");
  const hash = await sha256Hex(code);
  const exp = Math.floor(Date.now() / 1000) + 60;
  await env.DB.batch([
    env.DB.prepare("INSERT INTO grades_sso_codes (code_hash, user_id, session_version, expires_at) VALUES (?, ?, ?, ?)").bind(hash, userId, Number(u?.session_version || 1), exp),
    env.DB.prepare("INSERT INTO sso_code_parents (code_hash, parent_sid, expires_at) VALUES (?, ?, ?)").bind(hash, portalSid, exp),
  ]);
  const res = await realWorker.fetch(new Request(`${origin}/sso?code=${code}`), env);
  return res.headers.get("Set-Cookie");
}

export default {
  ...realWorker,
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    if (url.pathname !== "/api/auth/login" || request.method !== "POST") return realWorker.fetch(request, env, ctx);
    await realWorker.fetch(request.clone(), env, ctx); // ระบบนี้ตอบ 410 (ล็อกอินที่ portal เท่านั้น) แต่ได้เตรียม schema เหมือนเดิม
    const body = await request.clone().json().catch(() => ({}));
    const user = await env.DB.prepare("SELECT id, status, password_hash, password_salt FROM users WHERE email = ? AND deleted_at IS NULL")
      .bind(String(body.email || "").trim().toLowerCase()).first();
    if (!user || !(await verifyPassword(String(body.password || ""), user.password_salt, user.password_hash))) return json({ error: "อีเมลหรือรหัสผ่านไม่ถูกต้อง" }, 401);
    if (user.status !== "active") return json({ error: "บัญชีนี้ถูกระงับการใช้งาน" }, 403);
    const { cookie } = await portalLogin(env, url.origin, user.id, request);
    if (!cookie) return json({ error: "บัญชีนี้ยังไม่มีสิทธิ์ใช้ระบบรายงานผลการเรียน" }, 403);
    return new Response(JSON.stringify({ ok: true, user: { id: user.id } }), { status: 200, headers: { "Content-Type": "application/json", "Set-Cookie": cookie } });
  },
};
