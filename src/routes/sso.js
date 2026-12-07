// เมนู "รายงานพฤติกรรม": เปิดระบบคะแนนพฤติกรรม (publicservice) โดยไม่ต้องล็อกอินซ้ำ
// ใช้กลไกเดียวกับระบบบริหารโรงเรียน (banpadeng-school-db src/routes/publicservice-sso.js):
// ออกรหัสใช้ครั้งเดียว อายุ 60 วินาที ใน publicservice_sso_codes (D1 ร่วม) → publicservice /sso แลกเป็น session ของตัวเอง
import { takeParentSid, parentStatements } from "../lib/portal-session.js";

export const PUBLICSERVICE_URL = "https://publicservice.banpadengschool.ac.th";

async function sha256Hex(text) {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

export async function ssoPublicservice(env, user) {
  const headers = { "Cache-Control": "no-store", "Referrer-Policy": "no-referrer" };
  if (!user || user.role === "viewer") return new Response(null, { status: 302, headers: { ...headers, Location: `${PUBLICSERVICE_URL}/` } });
  await env.DB.prepare(`CREATE TABLE IF NOT EXISTS publicservice_sso_codes (
    code_hash TEXT PRIMARY KEY, user_id INTEGER NOT NULL, session_version INTEGER NOT NULL,
    expires_at INTEGER NOT NULL)`).run();
  const code = [...crypto.getRandomValues(new Uint8Array(32))].map((b) => b.toString(16).padStart(2, "0")).join("");
  const now = Math.floor(Date.now() / 1000);
  const codeHash = await sha256Hex(code);
  await env.DB.batch([
    env.DB.prepare("DELETE FROM publicservice_sso_codes WHERE expires_at < ?").bind(now),
    env.DB.prepare("INSERT INTO publicservice_sso_codes (code_hash, user_id, session_version, expires_at) VALUES (?, ?, ?, ?)")
      .bind(codeHash, user.id, Number(user.session_version ?? 1), now + 60),
    ...parentStatements(env.DB, codeHash, user.portal_sid, now), // ส่งต่อ session portal เดิม
  ]);
  return new Response(null, { status: 302, headers: { ...headers, Location: `${PUBLICSERVICE_URL}/sso?code=${code}` } });
}

// เข้าจาก system (หน้ารวมระบบ/เมนู) โดยไม่ต้องล็อกอินซ้ำ: แลกรหัสใช้ครั้งเดียวที่ system สร้างใน grades_sso_codes (อายุ 60 วินาที)
// เป็น session ของระบบนี้ · รหัสผิด/หมดอายุ/บัญชีถูกระงับ → ไปหน้าเข้าสู่ระบบตามปกติ
export async function ssoLogin(request, env, url, deps) {
  const headers = { "Cache-Control": "no-store", "Referrer-Policy": "no-referrer" };
  const go = (to, extra = {}) => new Response(null, { status: 302, headers: { ...headers, ...extra, Location: to } });
  const code = String(url.searchParams.get("code") || "");
  if (!/^[0-9a-f]{64}$/.test(code)) return go("/login.html");
  const codeHash = await sha256Hex(code);
  const row = await env.DB.prepare("DELETE FROM grades_sso_codes WHERE code_hash = ? AND expires_at >= ? RETURNING user_id, session_version")
    .bind(codeHash, Math.floor(Date.now() / 1000)).first().catch(() => null);
  if (!row) return go("/login.html");
  // session เดียวกับ portal: รหัสต้องผูกกับ session portal ที่ยังใช้อยู่
  const psid = await takeParentSid(env.DB, codeHash);
  if (!psid) return go("/login.html");
  const user = await env.DB.prepare("SELECT id, role, status, session_version FROM users WHERE id = ? AND deleted_at IS NULL").bind(row.user_id).first();
  // บัญชีที่ใช้งานอยู่ทุกบัญชีเข้าได้เหมือนล็อกอินเดิม: ผู้ชมภายนอก/ยังไม่มีบทบาท ระบบจำกัดสิทธิ์ต่อเองใน currentUser
  if (!user || user.status !== "active") return go("/login.html");
  if (Number(row.session_version) !== Number(user.session_version || 1)) return go("/login.html");
  await env.DB.prepare("UPDATE users SET last_login_at = datetime('now') WHERE id = ?").bind(user.id).run();
  const session = await deps.createSession(env, user.id, request, "grades");
  const token = await deps.signJWT({ sub: user.id, sv: Number(user.session_version || 1), sid: session.sid, psid }, env.JWT_SECRET);
  return go("/", { "Set-Cookie": deps.buildSessionCookie(token) });
}
