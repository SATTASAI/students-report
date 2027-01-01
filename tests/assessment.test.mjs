import test from "node:test";
import assert from "node:assert/strict";
import worker from "./_portal.mjs";
import { makeEnv } from "../dev/server.mjs";
import { PASSWORD } from "../dev/seed.mjs";
import { ASSESSMENT_GROUPS, summarizeGroup, activityResult, validAssessmentValue, summaryText, termKey } from "../public/js/grading.js";

// ข้อมูลจริงจาก ปพ.5 ท11101 ป.1/1 ภาค 1/2569 (Q-Info): [คะแนนรายข้อ, ผลสรุปที่ Q-Info พิมพ์]
const REAL = {"rtw":[[[2,2,2,2,2],2],[[3,3,3,2,2],3],[[2,2,2,2,2],2],[[3,3,2,2,2],2],[[2,2,2,2,2],2],[[3,3,3,3,3],3],[[3,2,2,2,2],2],[[3,3,2,2,2],2],[[3,3,3,2,2],3],[[2,2,2,2,2],2],[[3,3,3,3,3],3],[[3,3,3,3,3],3],[[2,2,2,2,2],2],[[3,3,3,3,3],3],[[2,2,2,2,2],2],[[3,3,3,3,3],3],[[2,2,2,2,2],2],[[3,3,3,3,3],3],[[2,2,2,2,2],2],[[3,3,3,3,3],3],[[3,3,2,2,2],2],[[2,2,2,2,2],2]],"trait":[[[3,3,2,3,3,3,3,2],3],[[3,3,3,3,3,3,3,3],3],[[3,3,2,2,3,2,3,2],2],[[3,3,3,3,3,3,3,3],3],[[3,3,2,2,3,3,3,3],3],[[3,3,3,3,3,3,3,3],3],[[3,3,3,2,3,3,3,3],3],[[3,3,3,2,3,3,3,3],3],[[3,3,3,3,3,3,3,3],3],[[3,3,3,3,3,3,3,3],3],[[3,3,3,3,3,3,3,3],3],[[3,3,3,3,3,3,3,3],3],[[3,3,3,3,3,3,3,3],3],[[3,3,3,3,3,3,3,3],3],[[3,3,3,3,3,3,3,3],3],[[3,3,3,3,3,3,3,3],3],[[3,3,3,3,3,3,3,3],3],[[3,3,3,3,3,3,3,3],3],[[3,3,3,3,3,3,3,3],3],[[3,3,3,3,3,3,3,3],3],[[3,3,3,3,3,3,3,3],3],[[3,3,3,3,3,3,3,3],3]]};
const G = (k) => ASSESSMENT_GROUPS.find((g) => g.key === k);
// ประเมินรายภาค (17 พ.ย. 2569): ใส่ค่าเดียวกันทั้ง 2 ภาค ผลทั้งปีจึงเท่ากับค่าที่ให้
const vals = (g, arr) => Object.fromEntries(g.items.flatMap(([k], i) => [1, 2].map((t) => [termKey(k, t), String(arr[i])])));

test("ปพ.5 จริง: ผลสรุปอ่านคิดฯ 5 ข้อ และคุณลักษณะ 8 ข้อ ตรงกับ Q-Info ทั้ง 22 คน", () => {
  for (const key of ["rtw", "trait"]) {
    const g = G(key);
    assert.equal(g.items.length, key === "rtw" ? 5 : 8);
    REAL[key].forEach(([arr, want], i) => assert.equal(summarizeGroup(g, vals(g, arr)), String(want), `${key} เลขที่ ${i + 1}`));
  }
});

test("เกณฑ์สรุป: กรณีขอบ", () => {
  const t = G("trait"), r = G("rtw"), c = G("comp");
  assert.equal(summarizeGroup(t, vals(t, [3, 3, 3, 3, 3, 3, 3, 0])), "0");      // มีข้อไม่ผ่าน
  assert.equal(summarizeGroup(t, vals(t, [3, 3, 3, 3, 3, 1, 1, 1])), "2");      // ดีเยี่ยม 5 แต่มีต่ำกว่าดี
  assert.equal(summarizeGroup(t, vals(t, [2, 2, 2, 2, 2, 2, 2, 2])), "2");      // ดีทั้งหมด
  assert.equal(summarizeGroup(t, vals(t, [3, 1, 1, 1, 1, 1, 1, 1])), "1");
  assert.equal(summarizeGroup(t, { trait_1_t1: "3" }), null);                       // ยังประเมินไม่ครบ
  assert.equal(summarizeGroup(r, vals(r, [3, 3, 3, 2, 1])), "2");               // รวม 12
  assert.equal(summarizeGroup(r, vals(r, [1, 1, 1, 1, 1])), "1");               // รวม 5
  assert.equal(summarizeGroup(r, vals(r, [1, 1, 1, 1, 0])), "0");               // รวม 4
  // สมรรถนะ: รวมคะแนน 5 ด้าน (เต็ม 15) 13–15 / 9–12 / 5–8 / 0–4
  assert.equal(summarizeGroup(c, vals(c, [1, 2, 3, 1, 0])), "1");               // รวม 7
  assert.equal(summarizeGroup(c, vals(c, [1, 1, 1, 1, 1])), "1");               // ผ่านทุกด้าน ≠ ดีเยี่ยม
  assert.equal(summarizeGroup(c, vals(c, [3, 3, 3, 2, 2])), "3");               // รวม 13
  assert.equal(summarizeGroup(c, vals(c, [3, 3, 2, 2, 2])), "2");               // รวม 12
  assert.equal(summarizeGroup(c, vals(c, [1, 1, 1, 1, 0])), "0");               // รวม 4
  // รายภาค: สรุปเฉพาะภาคนั้นได้ แต่ผลทั้งปีต้องมีครบ 2 ภาค และใช้ค่าเฉลี่ยรายข้อ
  const t1 = Object.fromEntries(t.items.map(([k]) => [termKey(k, 1), "3"]));
  assert.equal(summarizeGroup(t, t1, 1), "3");
  assert.equal(summarizeGroup(t, t1, 2), null);
  assert.equal(summarizeGroup(t, t1), null);
  assert.equal(summarizeGroup(t, { ...t1, ...Object.fromEntries(t.items.map(([k]) => [termKey(k, 2), "1"])) }), "2"); // เฉลี่ย 2
  assert.equal(summaryText(c, "1"), "พอใช้");
  assert.equal(summaryText(t, "2"), "ดี");
});

test("ปพ.5.1: ค่าเริ่มต้นผ่าน ติ๊กเฉพาะคนไม่ผ่าน (เวลาเรียน/จุดประสงค์) รายภาค ทั้งปีต้องผ่านทั้ง 2 ภาค", () => {
  const a = G("act");
  assert.equal(summarizeGroup(a, {}), "ผ");
  assert.equal(activityResult("act_scout", { act_scout_t1: "มผ" }), "มผ");
  assert.equal(activityResult("act_scout", { act_scout_t1: "มผ" }, 1), "มผ");
  assert.equal(activityResult("act_scout", { act_scout_t1: "มผ" }, 2), "ผ");
  assert.equal(activityResult("act_scout", { act_scout_o2: "มผ" }, 1), "ผ");
  assert.equal(activityResult("act_scout", { act_scout_o2: "มผ" }), "มผ"); // ผ่านภาค 1 ไม่ผ่านภาค 2 → ทั้งปีไม่ผ่าน
  assert.equal(activityResult("act_scout", { act_guidance_o1: "มผ" }), "ผ");
  assert.equal(activityResult("act_scout", { act_scout_t: "มผ" }), "ผ"); // คีย์เดิมก่อนแยกภาคไม่นับ (ย้ายเป็นภาค 1 แล้ว)
  assert.equal(summarizeGroup(a, { act_club_o2: "มผ" }), "มผ");
  assert.equal(summarizeGroup(a, { act_club_o2: "มผ" }, 1), "ผ");
  assert.equal(summarizeGroup(a, { act_club_o2: "มผ" }, 2), "มผ");
  assert.equal(summarizeGroup(a, { act_club_t1: "มผ", act_social_o2: "มผ" }, 1), "มผ");
  for (const k of ["act_club_o1", "act_club_o2", "act_scout_t1", "act_scout_t2"]) assert.equal(validAssessmentValue(k, "มผ"), true);
  assert.equal(validAssessmentValue("act_club_o1", "ผ"), false);
  assert.equal(validAssessmentValue("act_club_o", "มผ"), false);
  assert.equal(validAssessmentValue("act_club_o3", "มผ"), false);
  assert.equal(validAssessmentValue("act_club", "มผ"), false);
  assert.equal(validAssessmentValue("rtw_5_t1", "3"), true);
  assert.equal(validAssessmentValue("rtw_5", "3"), false); // คีย์เดิมก่อนแยกภาค
  assert.equal(validAssessmentValue("rtw_read", "3"), false);
});

const ORIGIN = "http://school.test";
async function setup() {
  const env = await makeEnv();
  const cookies = {};
  async function call(who, method, path, body, { expect } = {}) {
    const headers = { "Content-Type": "application/json", Origin: ORIGIN };
    if (who && cookies[who]) headers.Cookie = cookies[who];
    const res = await worker.fetch(new Request(ORIGIN + path, { method, headers, body: body ? JSON.stringify(body) : undefined }), env);
    const data = await res.json().catch(() => null);
    if (expect !== undefined) assert.equal(res.status, expect, `${method} ${path} → ${res.status} ${JSON.stringify(data)}`);
    return { status: res.status, data };
  }
  for (const [who, email] of [["admin", "admin@test.local"], ["t1", "teacher1@test.local"], ["t2", "teacher2@test.local"]]) {
    const r = await worker.fetch(new Request(ORIGIN + "/api/auth/login", { method: "POST", headers: { "Content-Type": "application/json", Origin: ORIGIN }, body: JSON.stringify({ email, password: PASSWORD }) }), env);
    cookies[who] = r.headers.get("Set-Cookie").split(";")[0];
  }
  await call("admin", "POST", "/api/admin/import/homerooms", { rows: [{ room: "ป.4/1", teachers: "ครูสมใจ ใจดี" }] }, { expect: 200 });
  return { call };
}
const Q = `grade=${encodeURIComponent("ป.4")}&room=1`;

test("ครูประจำชั้น: ความคิดเห็น 4 ด้านต่อภาค คลังข้อความ และน้ำหนักส่วนสูง", async () => {
  const { call } = await setup();
  let d = (await call("t1", "GET", `/api/homeroom?${Q}`, null, { expect: 200 })).data;
  const s = d.students.filter((x) => x.enrollment_status === "enrolled");
  await call("t2", "PUT", `/api/homeroom/comments?${Q}`, { term: 2, changes: [{ student_id: s[0].id, field: "learn", body: "x" }] }, { expect: 403 });
  await call("t1", "PUT", `/api/homeroom/comments?${Q}`, { term: 3, changes: [] }, { expect: 400 });
  await call("t1", "PUT", `/api/homeroom/comments?${Q}`, { term: 2, changes: [{ student_id: s[0].id, field: "mood", body: "x" }] }, { expect: 400 });
  await call("t1", "PUT", `/api/homeroom/comments?${Q}`, { term: 2, changes: [{ student_id: s[0].id, field: "learn", body: "ก".repeat(301) }] }, { expect: 400 });
  // ใช้กับทั้งห้อง
  await call("t1", "PUT", `/api/homeroom/comments?${Q}`, { term: 2, changes: s.map((x) => ({ student_id: x.id, field: "habit", body: "มีความรับผิดชอบ  ตั้งใจเรียน" })) }, { expect: 200 });
  await call("t1", "PUT", `/api/homeroom/comments?${Q}`, { term: 2, changes: [{ student_id: s[1].id, field: "habit", body: "" }] }, { expect: 200 });
  d = (await call("t1", "GET", `/api/homeroom?${Q}`, null, { expect: 200 })).data;
  assert.equal(d.comments[s[0].id][2].habit, "มีความรับผิดชอบ ตั้งใจเรียน");
  assert.equal(d.comments[s[1].id]?.[2]?.habit, undefined);
  assert.equal(d.comments[s[0].id][1], undefined);
  // ปพ.6 ได้ความคิดเห็นด้วย
  const rep = (await call("t1", "GET", `/api/reports/room?${Q}`, null, { expect: 200 })).data;
  assert.equal(rep.students.find((x) => x.id === s[0].id).comments[2].habit, "มีความรับผิดชอบ ตั้งใจเรียน");
  // คลังข้อความเป็นของครูแต่ละคน
  let bank = (await call("t1", "POST", "/api/homeroom/comment-bank", { field: "learn", body: "ตั้งใจเรียนดีมาก" }, { expect: 200 })).data.comment_bank;
  await call("t1", "POST", "/api/homeroom/comment-bank", { field: "learn", body: "ตั้งใจเรียนดีมาก" }, { expect: 200 }); // ซ้ำไม่เพิ่ม
  bank = (await call("t1", "GET", `/api/homeroom?${Q}`, null, { expect: 200 })).data.comment_bank;
  assert.equal(bank.length, 1);
  await call("t2", "DELETE", `/api/homeroom/comment-bank/${bank[0].id}`, null, { expect: 200 });
  assert.equal((await call("t1", "GET", `/api/homeroom?${Q}`, null, { expect: 200 })).data.comment_bank.length, 1, "ครูคนอื่นลบไม่ได้");
  await call("t1", "DELETE", `/api/homeroom/comment-bank/${bank[0].id}`, null, { expect: 200 });
  // น้ำหนักส่วนสูง
  await call("t1", "PUT", `/api/homeroom/body?${Q}`, { changes: [{ student_id: s[0].id, round: 5, weight: 30 }] }, { expect: 400 });
  await call("t1", "PUT", `/api/homeroom/body?${Q}`, { changes: [{ student_id: s[0].id, round: 1, weight: 300 }] }, { expect: 400 });
  // ระบบไม่ปัดเศษให้เอง: ทศนิยมเกิน 1 ตำแหน่ง = ไม่รับ
  await call("t1", "PUT", `/api/homeroom/body?${Q}`, { changes: [{ student_id: s[0].id, round: 1, weight: 32.45, height: 135 }] }, { expect: 400 });
  await call("t1", "PUT", `/api/homeroom/body?${Q}`, { changes: [{ student_id: s[0].id, round: 1, weight: 32.4, height: 135 }, { student_id: s[1].id, round: 2, height: 140 }] }, { expect: 200 });
  d = (await call("t1", "GET", `/api/homeroom?${Q}`, null, { expect: 200 })).data;
  assert.deepEqual(d.body[s[0].id][1], { weight: 32.4, height: 135 });
  assert.equal(d.body[s[1].id][2].weight, null);
  await call("t1", "PUT", `/api/homeroom/body?${Q}`, { changes: [{ student_id: s[0].id, round: 1, weight: "", height: "" }] }, { expect: 200 });
  d = (await call("t1", "GET", `/api/homeroom?${Q}`, null, { expect: 200 })).data;
  assert.equal(d.body[s[0].id], undefined);
  // กิจกรรมพัฒนาผู้เรียนบันทึกที่หน้ากิจกรรมเท่านั้น
  await call("t1", "PUT", `/api/homeroom/assessments?${Q}`, { changes: [{ student_id: s[0].id, item_key: "act_scout_t1", value: "มผ" }] }, { expect: 400 });
  await call("t1", "PUT", `/api/homeroom/assessments?${Q}`, { changes: [{ student_id: s[0].id, item_key: "rtw_5_t1", value: "2" }] }, { expect: 200 });
});

test("กิจกรรมพัฒนาผู้เรียน: ครูประจำชั้นบันทึกครบ 4 กิจกรรม ผลขึ้น ปพ.6", async () => {
  const { call } = await setup();
  const d = (await call("t1", "GET", `/api/homeroom?${Q}`, null, { expect: 200 })).data;
  const sid = d.students.find((x) => x.enrollment_status === "enrolled").id;
  const meta = (await call("t1", "GET", "/api/activities", null, { expect: 200 })).data;
  assert.equal(meta.activities.length, 4);
  assert.ok(meta.rooms.some((r) => r.grade_level === "ป.4" && r.classroom === "1"));
  const body = { grade: "ป.4", room: "1", term: 1 };
  assert.deepEqual(meta.terms, [1, 2]);
  // ครูที่ไม่ใช่ครูประจำชั้นห้องนี้บันทึกไม่ได้
  await call("t2", "PUT", "/api/activities", { ...body, changes: [{ student_id: sid, item_key: "act_club_t1", value: "มผ" }] }, { expect: 403 });
  const keys = ["act_guidance_t1", "act_scout_o1", "act_club_t1", "act_social_o1"];
  await call("t1", "PUT", "/api/activities", { ...body, changes: keys.map((item_key) => ({ student_id: sid, item_key, value: "มผ" })) }, { expect: 200 });
  await call("t1", "PUT", "/api/activities", { ...body, changes: [{ student_id: sid, item_key: "act_club_o1", value: "ผ" }] }, { expect: 400 });
  await call("t1", "PUT", "/api/activities", { ...body, changes: [{ student_id: sid, item_key: "rtw_1", value: "มผ" }] }, { expect: 400 });
  await call("t1", "PUT", "/api/activities", { ...body, changes: [{ student_id: 9999, item_key: "act_club_o1", value: "มผ" }] }, { expect: 400 });
  // บันทึกได้เฉพาะคีย์ของภาคที่เลือก · ต้องระบุภาค · คีย์เดิมก่อนแยกภาคใช้ไม่ได้
  await call("t1", "PUT", "/api/activities", { ...body, changes: [{ student_id: sid, item_key: "act_club_o2", value: "มผ" }] }, { expect: 400 });
  await call("t1", "PUT", "/api/activities", { grade: "ป.4", room: "1", changes: [{ student_id: sid, item_key: "act_club_o1", value: "มผ" }] }, { expect: 400 });
  await call("t1", "PUT", "/api/activities", { ...body, changes: [{ student_id: sid, item_key: "act_club_o", value: "มผ" }] }, { expect: 400 });
  // ภาค 2: ไม่ผ่านจุดประสงค์ลูกเสือ
  await call("t1", "PUT", "/api/activities", { ...body, term: 2, changes: [{ student_id: sid, item_key: "act_scout_o2", value: "มผ" }] }, { expect: 200 });
  const g = (await call("t1", "GET", `/api/activities?${Q}`, null, { expect: 200 })).data;
  assert.deepEqual(Object.keys(g.students.find((x) => x.id === sid).values).sort(), [...keys, "act_scout_o2"].sort());
  const rep = (await call("t1", "GET", `/api/reports/room?${Q}`, null, { expect: 200 })).data;
  const ra = rep.students.find((x) => x.id === sid).assessments;
  assert.equal(ra.act_club_t1, "มผ");
  assert.equal(ra.act_scout_o2, "มผ");
  // ฝ่ายวิชาการแก้ได้ทุกห้อง
  await call("admin", "PUT", "/api/activities", { ...body, changes: [{ student_id: sid, item_key: "act_club_t1", value: "" }] }, { expect: 200 });
  assert.equal((await call("t1", "GET", `/api/homeroom?${Q}`, null, { expect: 200 })).data.assessments[sid].act_club_t1, undefined);
  // บัญชีวัดผลที่เปิดในบทบาทครู (scope=teacher) เห็น/บันทึกได้เฉพาะห้องที่ตนเป็นครูประจำชั้น
  assert.deepEqual((await call("admin", "GET", "/api/activities?scope=teacher", null, { expect: 200 })).data.rooms, []);
  await call("admin", "GET", `/api/activities?scope=teacher&${Q}`, null, { expect: 403 });
  await call("admin", "PUT", "/api/activities?scope=teacher", { ...body, changes: [{ student_id: sid, item_key: "act_club_t1", value: "มผ" }] }, { expect: 403 });
  // ครูประจำชั้นเห็นเฉพาะห้องตัวเอง
  assert.deepEqual(meta.rooms.map((r) => `${r.grade_level}/${r.classroom}`), ["ป.4/1"]);
});

test("คลังเอกสาร: ครูเห็นเฉพาะห้องที่เป็นครูประจำชั้นและวิชาที่สอน ผู้ดูแลในบทบาทครูก็เหมือนกัน", async () => {
  const { call } = await setup();
  const mine = (await call("t1", "GET", "/api/reports/docs", null, { expect: 200 })).data;
  assert.equal(mine.school, false);
  assert.deepEqual(mine.rooms.map((r) => `${r.grade_level}/${r.classroom}`), ["ป.4/1"]);
  assert.equal(mine.rooms[0].full, true);
  const other = (await call("t2", "GET", "/api/reports/docs", null, { expect: 200 })).data;
  assert.equal(other.rooms.length, 0);
  const all = (await call("admin", "GET", "/api/reports/docs", null, { expect: 200 })).data;
  assert.equal(all.school, true);
  assert.ok(all.rooms.length > 1);
  const asTeacher = (await call("admin", "GET", "/api/reports/docs?scope=mine", null, { expect: 200 })).data;
  assert.equal(asTeacher.school, false);
  assert.equal(asTeacher.rooms.length, 0);
});

test("อนุบาล: ครูประจำชั้นบันทึกการมาเรียนและน้ำหนักส่วนสูงได้ พิมพ์หนังสือแจ้งผู้ปกครองได้", async () => {
  const { call } = await setup();
  const KQ = `grade=${encodeURIComponent("อ.3")}&room=1`;
  await call("t1", "GET", `/api/homeroom?${KQ}`, null, { expect: 403 });
  const rooms = (await call("admin", "GET", "/api/admin/homerooms", null, { expect: 200 })).data.rooms;
  assert.ok(rooms.some((r) => r.grade_level === "อ.3"));
  await call("admin", "PUT", "/api/admin/homerooms", { grade_level: "อ.3", classroom: "1", user_ids: [2] }, { expect: 200 });
  const hr = (await call("t1", "GET", `/api/homeroom?${KQ}`, null, { expect: 200 })).data;
  assert.equal(hr.students.length, 6);
  const sid = hr.students[0].id;
  await call("t1", "PUT", `/api/homeroom/attendance?${KQ}`, { changes: [{ student_id: sid, date: "2026-11-03", code: "ป" }, { student_id: sid, date: "2026-11-04", code: "ส" }] }, { expect: 200 });
  await call("t1", "PUT", `/api/homeroom/body?${KQ}`, { changes: [{ student_id: sid, round: 1, weight: 18, height: 105 }] }, { expect: 200 });
  const letter = (await call("t1", "GET", `/api/reports/absence?${KQ}&student=${sid}`, null, { expect: 200 })).data;
  assert.equal(letter.absences.length, 1); // มาสายไม่นับเป็นวันขาด
  const docs = (await call("t1", "GET", "/api/reports/docs", null, { expect: 200 })).data;
  const k = docs.rooms.find((r) => r.grade_level === "อ.3");
  assert.equal(k.kinder, true);
  assert.equal(k.full, true);
});

test("อนุบาล: ประเมินพัฒนาการ 4 ด้าน — สิทธิ์ ตรวจค่า บันทึก/ลบ ความคิดเห็น และใช้ได้เฉพาะชั้นอนุบาล", async () => {
  const { call } = await setup();
  const KQ = `grade=${encodeURIComponent("อ.3")}&room=1`;
  await call("t1", "GET", `/api/homeroom/kinder?${KQ}`, null, { expect: 403 });
  await call("admin", "PUT", "/api/admin/homerooms", { grade_level: "อ.3", classroom: "1", user_ids: [2] }, { expect: 200 });
  const k = (await call("t1", "GET", `/api/homeroom/kinder?${KQ}`, null, { expect: 200 })).data;
  assert.equal(k.items.length, 33);
  assert.equal(new Set(k.items.map((i) => i.domain)).size, 4);
  assert.ok(k.items.some((i) => i.sub.includes("—") && i.comp));
  assert.equal(k.students.length, 6);
  assert.ok(k.teachers.length >= 1);
  const sid = k.students[0].id, code = k.items[0].code;
  const S = (changes, expect) => call("t1", "PUT", `/api/homeroom/kinder/scores?${KQ}`, { changes }, { expect });
  await S([{ student_id: sid, code, term: 1, round: 1, score: 2 }, { student_id: sid, code, term: 1, round: 2, score: 3 }], 200);
  await S([{ student_id: sid, code, term: 1, round: 1, score: 4 }], 400);
  await S([{ student_id: sid, code, term: 3, round: 1, score: 1 }], 400);
  await S([{ student_id: sid, code: "ด้าน 9 ข้อ 9.9", term: 1, round: 1, score: 1 }], 400);
  await S([{ student_id: 999999, code, term: 1, round: 1, score: 1 }], 400);
  let g = (await call("t1", "GET", `/api/homeroom/kinder?${KQ}`, null, { expect: 200 })).data;
  assert.deepEqual(g.scores[sid][code], { "1-1": 2, "1-2": 3 });
  await S([{ student_id: sid, code, term: 1, round: 2, score: "" }], 200);
  const C = (body, expect) => call("t1", "PUT", `/api/homeroom/kinder/comments?${KQ}`, body, { expect });
  await C({ term: 1, changes: [{ student_id: sid, field: "d1", body: "  แข็งแรง  ร่าเริง " }] }, 200);
  await C({ term: 1, changes: [{ student_id: sid, field: "learn", body: "x" }] }, 400);
  await C({ term: 1, changes: [{ student_id: sid, field: "d2", body: "ก".repeat(301) }] }, 400);
  await C({ term: 5, changes: [] }, 400);
  g = (await call("t1", "GET", `/api/homeroom/kinder?${KQ}`, null, { expect: 200 })).data;
  assert.deepEqual(g.scores[sid][code], { "1-1": 2 });
  assert.equal(g.comments[sid][1].d1, "แข็งแรง ร่าเริง");
  await C({ term: 1, changes: [{ student_id: sid, field: "d1", body: "" }] }, 200);
  g = (await call("t1", "GET", `/api/homeroom/kinder?${KQ}`, null, { expect: 200 })).data;
  assert.equal(g.comments[sid]?.[1]?.d1, undefined);
  // ชั้นประถมใช้ไม่ได้
  await call("admin", "GET", `/api/homeroom/kinder?grade=${encodeURIComponent("ป.4")}&room=1`, null, { expect: 400 });
});

test("อนุบาล: คำนวณสรุปผลพัฒนาการ (ครั้งล่าสุดของภาค, ภาค 2 ก่อนภาค 1, ระดับจากค่าเฉลี่ย)", async () => {
  const { termResult, yearResult, avgToLevel, domainSummary } = await import("../public/js/kinder.js");
  assert.equal(termResult({ "1-1": 1, "1-2": 3 }, 1), 3);
  assert.equal(termResult({ "1-1": 1 }, 1), 1);
  assert.equal(termResult({}, 2), null);
  assert.equal(yearResult({ "1-1": 1, "2-1": 2 }), 2);
  assert.equal(yearResult({ "1-2": 3 }), 3);
  assert.deepEqual([avgToLevel(2.5), avgToLevel(2.49), avgToLevel(1.5), avgToLevel(1.49), avgToLevel(null)], [3, 2, 2, 1, null]);
  const items = [{ code: "a", domain: "ด้านสุขภาวะทางกาย" }, { code: "b", domain: "ด้านสุขภาวะทางกาย" }, { code: "c", domain: "ด้านสติปัญญา" }];
  const s = domainSummary(items, { a: { "1-1": 3 }, b: { "1-1": 2 } }, 1);
  assert.equal(s[0].avg, 2.5); assert.equal(s[0].level, 3); assert.equal(s[0].n, 2);
  assert.equal(s[3].level, null); assert.equal(s[3].total, 1);
});
