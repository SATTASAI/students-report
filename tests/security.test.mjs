import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import worker from "./_portal.mjs";
import { makeEnv } from "../dev/server.mjs";
import { PASSWORD } from "../dev/seed.mjs";
import { CONTENT_SECURITY_POLICY, createSession } from "../src/lib/auth-sessions.js";
import { portalLogin } from "./_portal.mjs";
import { clearPortalSessionCache } from "../src/lib/portal-session.js";
import { signJWT, AUTH_COOKIE_NAME } from "../src/lib/crypto.js";

const ORIGIN = "http://school.test";
const CHROME_WIN = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/129.0 Safari/537.36";
const SAFARI_IPHONE = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1";

async function call(env, method, path, body, { cookie, ua = CHROME_WIN, ip = "203.0.113.5" } = {}) {
  const headers = { "Content-Type": "application/json", Origin: ORIGIN, "User-Agent": ua, "CF-Connecting-IP": ip };
  if (cookie) headers.Cookie = cookie;
  const res = await worker.fetch(new Request(ORIGIN + path, { method, headers, body: body ? JSON.stringify(body) : undefined }), env);
  return { status: res.status, data: await res.json().catch(() => null), res };
}
const login = async (env, email, opts = {}) => {
  const r = await call(env, "POST", "/api/auth/login", { email, password: PASSWORD, ...(opts.body || {}) }, opts);
  return { ...r, cookie: (r.res.headers.get("Set-Cookie") || "").split(";")[0] };
};
const alerts = async (env, email) => (await env.DB.prepare(
  "SELECT n.kind, n.message FROM security_notifications n JOIN users u ON u.id = n.user_id WHERE u.email = ? ORDER BY n.id").bind(email).all()).results;

test("ระบบผลการเรียน: session เดียวกับ portal — ออกจาก portal/ระบบนี้/อุปกรณ์ = ใช้ token เดิมไม่ได้ · token ที่ไม่ผูก portal ใช้ไม่ได้", async () => {
  const env = await makeEnv();
  const t1 = await env.DB.prepare("SELECT id, session_version FROM users WHERE email = ?").bind("teacher1@test.local").first();
  const a = await portalLogin(env, ORIGIN, t1.id);
  const b = await portalLogin(env, ORIGIN, t1.id);
  const cookieA = a.cookie.split(";")[0], cookieB = b.cookie.split(";")[0];
  const payload = JSON.parse(Buffer.from(cookieA.split("=")[1].split(".")[1], "base64url"));
  assert.equal(payload.psid, a.portalSid);
  const row = await env.DB.prepare("SELECT app FROM auth_sessions WHERE id = ?").bind(payload.sid).first();
  assert.equal(row.app, "grades");
  assert.equal((await call(env, "GET", "/api/me", null, { cookie: cookieA })).status, 200);

  // ออกจากระบบที่ portal → ระบบผลการเรียนปฏิเสธ (อีกอุปกรณ์ยังใช้ได้)
  await env.DB.prepare("UPDATE auth_sessions SET revoked_at = datetime('now') WHERE id = ?").bind(a.portalSid).run();
  clearPortalSessionCache();
  assert.equal((await call(env, "GET", "/api/me", null, { cookie: cookieA })).status, 401);
  assert.equal((await call(env, "GET", "/api/me", null, { cookie: cookieB })).status, 200);
  await call(env, "POST", "/api/auth/logout", null, { cookie: cookieB });
  assert.equal((await call(env, "GET", "/api/me", null, { cookie: cookieB })).status, 401);

  // token ที่ไม่ได้มาจาก portal (ไม่มี psid) ใช้ไม่ได้ แม้ session ของระบบนี้ยังอยู่
  const sid = (await createSession(env, t1.id, new Request(ORIGIN), "grades")).sid;
  const bare = await signJWT({ sub: t1.id, sv: Number(t1.session_version || 1), sid }, env.JWT_SECRET);
  assert.equal((await call(env, "GET", "/api/me", null, { cookie: `${AUTH_COOKIE_NAME}=${bare}` })).status, 401);
  // passkey ของระบบนี้ไม่ออก session (Face ID ใช้ที่ portal)
  assert.equal((await call(env, "POST", "/api/passkeys/login/finish", {})).status === 200, false);
});

test("ระบบผลการเรียน: เปลี่ยนสิทธิ์ทีมวัดผลแจ้งเจ้าของบัญชีและผู้ดูแลระบบ · header ความปลอดภัย", async () => {
  const env = await makeEnv();
  const admin = await login(env, "admin@test.local");
  const target = await env.DB.prepare("SELECT id FROM users WHERE email = 'teacher1@test.local'").first();
  assert.equal((await call(env, "PUT", "/api/admin/staff-roles", { user_id: target.id, grant: true }, { cookie: admin.cookie })).status, 200);
  assert.match((await alerts(env, "teacher1@test.local")).at(-1).message, /ได้รับสิทธิ์ทีมวัดและประเมินผล/);

  const page = await worker.fetch(new Request(ORIGIN + "/login.html"), env);
  assert.equal(page.headers.get("Content-Security-Policy"), CONTENT_SECURITY_POLICY);
  assert.match(page.headers.get("Content-Security-Policy"), /frame-ancestors 'self' https:\/\/system\.banpadengschool\.ac\.th/); // ฝังได้เฉพาะตัวเองและ portal
  const api = await call(env, "GET", "/api/me", null, { cookie: admin.cookie });
  assert.equal(api.res.headers.get("X-Content-Type-Options"), "nosniff");
  // ล็อกอินที่ portal เท่านั้น (7 ธ.ค. 2569): หน้า login ไม่มีช่องรหัสผ่าน ส่วนหน้าผู้ปกครองยังมี Turnstile
  const loginPage = fs.readFileSync("public/login.html", "utf8");
  assert.match(loginPage, /system\.banpadengschool\.ac\.th\/api\/grades-sso/);
  assert.doesNotMatch(loginPage, /type="password"/);
  assert.match(fs.readFileSync("public/parent.html", "utf8"), /data-turnstile[\s\S]*onload=onSchoolTurnstile/);
  // โมดูลความปลอดภัยต้องเหมือนกับของระบบบริหารโรงเรียน (ใช้ตารางร่วมกัน)
  const sibling = new URL("../../banpadeng-school-db/src/lib/auth-sessions.js", import.meta.url);
  // ยกเว้นค่า header (CSP/กรอบ/กล้อง) ซึ่งแต่ละระบบต้องตั้งต่างกัน
  const shared = (file) => {
    const src = fs.readFileSync(file, "utf8"), cut = src.replace(/export const CONTENT_SECURITY_POLICY = [\s\S]*?\]\.join\([^)]*\);/, "").replace(/(?:export )?const SECURITY_HEADERS = \{[\s\S]*?\n\};/, "");
    assert.ok(cut.length < src.length && !/frame-ancestors|Permissions-Policy/.test(cut), "ตัดส่วน header ออกไม่ครบ");
    return cut;
  };
  if (fs.existsSync(sibling)) assert.equal(shared("src/lib/auth-sessions.js"), shared(sibling));
});
