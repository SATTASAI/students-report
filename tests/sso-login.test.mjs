import test from "node:test";
import assert from "node:assert/strict";
import { ssoLogin } from "../src/routes/sso.js";

function fakeEnv({ row, user, parent = { parent_sid: "p1" } }) {
  const calls = [];
  const stmt = (sql) => ({ sql, args: [], bind(...a) { this.args = a; calls.push(this); return this; },
    async first() { if (sql.includes("grades_sso_codes")) return row; if (sql.includes("sso_code_parents")) return parent; if (sql.includes("FROM users")) return user; return null; },
    async run() { return {}; } });
  return { env: { JWT_SECRET: "x", DB: { prepare: stmt } }, calls };
}
let signed = null;
const deps = { createSession: async () => ({ sid: "s1" }), signJWT: async (p) => { signed = p; return "tok"; }, buildSessionCookie: (t) => `sr=${t}` };
const code = "a".repeat(64);
const req = (q) => new Request(`https://grades.banpadengschool.ac.th/sso?${q}`);

test("รหัสถูกต้อง → ตั้ง session แล้วไปหน้าแรก", async () => {
  const { env } = fakeEnv({ row: { user_id: 7, session_version: 2 }, user: { id: 7, role: "teacher", status: "active", session_version: 2 } });
  const r = await ssoLogin(req(`code=${code}`), env, new URL(req(`code=${code}`).url), deps);
  assert.equal(r.headers.get("Location"), "/");
  assert.equal(r.headers.get("Set-Cookie"), "sr=tok");
  assert.equal(signed.psid, "p1"); // ผูกกับ session portal
});

test("รหัสผิดรูปแบบ/ไม่พบ/บัญชีระงับ/เวอร์ชัน session ไม่ตรง → หน้าเข้าสู่ระบบ ไม่ตั้ง cookie", async () => {
  const cases = [
    ["code=xyz", { row: null, user: null }],
    [`code=${code}`, { row: null, user: null }],
    [`code=${code}`, { row: { user_id: 7, session_version: 1 }, user: { id: 7, role: "teacher", status: "suspended", session_version: 1 } }],
    [`code=${code}`, { row: { user_id: 7, session_version: 1 }, user: { id: 7, role: "teacher", status: "active", session_version: 1 }, parent: null }],
    [`code=${code}`, { row: { user_id: 7, session_version: 1 }, user: { id: 7, role: "teacher", status: "active", session_version: 3 } }],
  ];
  for (const [q, data] of cases) {
    const { env } = fakeEnv(data);
    const r = await ssoLogin(req(q), env, new URL(req(q).url), deps);
    assert.equal(r.headers.get("Location"), "/login.html", q);
    assert.equal(r.headers.get("Set-Cookie"), null);
  }
});
