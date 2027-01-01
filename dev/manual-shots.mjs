// ถ่ายภาพหน้าจอสำหรับคู่มือ: node --no-warnings dev/manual-shots.mjs  → public/manual-img/
// รันโค้ดจริงกับฐานจำลองในหน่วยความจำ (ชื่อสมมติจาก seed.mjs)
import http from "node:http";
import worker from "../src/index.js";
import { makeEnv } from "./server.mjs";
import { signJWT } from "../src/lib/crypto.js";
import { createSession } from "../src/lib/auth-sessions.js";
import { openBrowser, MOBILE, DESKTOP } from "./manual-shots-lib.mjs";

const PORT = 8791, BASE = `http://localhost:${PORT}`;
const env = await makeEnv();
env.DB.exec(`UPDATE academic_terms SET status = CASE term_number WHEN 2 THEN 'active' ELSE 'closed' END;
  UPDATE users SET full_name = 'นางสาวสมใจ ใจดี' WHERE id = 2;`);
const server = http.createServer(async (req, res) => {
  const chunks = []; for await (const c of req) chunks.push(c);
  const r = await worker.fetch(new Request(BASE + req.url, { method: req.method, headers: req.headers, body: ["GET", "HEAD"].includes(req.method) ? undefined : Buffer.concat(chunks) }), env, { waitUntil() {} });
  const h = {}; r.headers.forEach((v, k) => { h[k] = v; }); res.writeHead(r.status, h); res.end(Buffer.from(await r.arrayBuffer()));
}).listen(PORT);
// session จำลอง (ของจริงมาจาก portal)
async function cookie(uid) {
  const { sid } = await createSession(env, uid, new Request(BASE), "grades");
  return [{ name: "bpd_session", value: await signJWT({ sub: uid, sv: 1, sid, psid: sid }, env.JWT_SECRET), url: BASE }];
}
const b = await openBrowser(new URL("../public/manual-img", import.meta.url).pathname);
const ok = async (p) => { await p.click("dialog[open] button[value=ok]"); await p.waitForSelector("dialog[open]", { state: "detached" }); };

// เตรียมข้อมูล: สร้างรายวิชาและมอบหมายครู
const a = await b.page(DESKTOP, await cookie(1)); a.on("dialog", (d) => d.accept());
await a.goto(`${BASE}/admin.html#start`);
await a.click("#tplBtn"); for (const g of ["ป.1", "ป.4"]) await a.check(`dialog[open] input[name="${g}"]`); await ok(a);
await a.click("#genBtn:not([disabled])"); await a.waitForTimeout(800);
await a.goto(`${BASE}/admin.html#courses`); await a.click('[data-room="ป.4/1"]'); await a.click("#assignAll");
await a.selectOption("dialog[open] select[name=user_id]", { label: "นางสาวสมใจ ใจดี" }); await ok(a);
env.DB.exec("INSERT OR REPLACE INTO gr_homerooms (academic_year_id, grade_level, classroom, user_id) VALUES (1, 'ป.4', '1', 2)");
// โครงสร้างและคะแนนตัวอย่างของวิชาภาษาไทย ป.4/1 ภาค 2
const course = (await env.DB.prepare("SELECT c.id FROM gr_courses c JOIN gr_subjects s ON s.id = c.subject_id WHERE s.code = 'ท14101' AND c.classroom = '1'").first()).id;
const items = [["ท 1.1 ป.4/1", "อ่านออกเสียงบทร้อยแก้วและบทร้อยกรอง", 10], ["ท 1.1 ป.4/2", "อธิบายความหมายของคำ", 10], ["ท 2.1 ป.4/1", "คัดลายมือตัวบรรจง", 15]];
for (const [i, [code, title, max]] of items.entries()) await env.DB.prepare("INSERT INTO gr_items (course_id, term_number, kind, code, title, max_score, sort_order) VALUES (?,2,'indicator',?,?,?,?)").bind(course, code, title, max, i).run();
await env.DB.prepare("INSERT INTO gr_items (course_id, term_number, kind, title, max_score, sort_order) VALUES (?,2,'final','สอบปลายภาค',15,9)").bind(course).run();
const kids = (await env.DB.prepare("SELECT student_id FROM student_enrollments WHERE academic_term_id = 2 AND grade_level = 'ป.4' AND classroom = '1' ORDER BY student_id").all()).results;
const its = (await env.DB.prepare("SELECT id, max_score FROM gr_items WHERE course_id = ? ORDER BY sort_order").bind(course).all()).results;
for (const [k, s] of kids.slice(0, 5).entries()) for (const [j, it] of its.entries()) if (!(k === 4 && j > 1)) await env.DB.prepare("INSERT INTO gr_scores (item_id, student_id, score) VALUES (?,?,?)").bind(it.id, s.student_id, Math.round(it.max_score * (k === 2 && j === 1 ? 0.4 : 0.7 + k * 0.06))).run();
const T = await cookie(2);

// 1) หน้าแรกของครู (มือถือ)
let p = await b.page(MOBILE, T);
await p.goto(BASE + "/"); await p.waitForSelector("a.course-row");
await b.shot(p, "home", ["header .term-toggle", p.getByText("เปิดสมุดคะแนน").first(), ".bb-more"]);
// 2) โครงสร้างคะแนน: วิชาที่ยังไม่ได้ตั้ง (จอคอม)
p = await b.page(DESKTOP, T); p.on("dialog", (d) => d.accept());
await p.goto(`${BASE}/course.html?id=${course + 1}`); await p.waitForSelector("#tabs"); await p.click("#tabs button[data-tab=setup]");
await b.shot(p, "structure", ["#tabs button[data-tab=setup]", "[data-build]"], { clipTo: "#main", pad: 8 });
// 3) กรอกคะแนนและส่งผล (จอคอม)
await p.goto(`${BASE}/course.html?id=${course}`); await p.waitForSelector("#sheet");
await b.shot(p, "scores", ["#tabs button[data-tab=sheet]", "#sheet tbody input", "#saveState", "#submitBtn"], { clipTo: "#main", pad: 8 });
// 4) การมาเรียน (มือถือ)
p = await b.page(MOBILE, T);
await p.goto(`${BASE}/homeroom.html?grade=${encodeURIComponent("ป.4")}&room=1`); await p.waitForSelector("#tabs"); await p.waitForTimeout(900);
await p.evaluate(() => scrollTo(0, 330)); await p.waitForTimeout(300);
await p.locator("tbody input[data-date]").first().fill("ข"); await p.waitForTimeout(900);
await b.shot(p, "attendance", ["#tabs button[data-tab=attend]", ".att-legend", "tbody input[data-date]"]);
// 5) คลังเอกสาร (มือถือ)
p = await b.page(MOBILE, T); await p.goto(`${BASE}/docs.html`); await p.waitForTimeout(900); await p.evaluate(() => scrollTo(0, 230));
await b.shot(p, "docs", [p.getByText("ทุกวิชา (ไฟล์เดียว)").first(), p.getByText("ทั้งห้อง", { exact: true }).first()]);
await b.close(); server.close();
