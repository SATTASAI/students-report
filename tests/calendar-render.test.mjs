import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { importantDaysBetween } from "../src/lib/thai-observances.js";
import { governmentHolidays } from "../src/lib/thai-holidays.js";

// ตรวจ HTML ของ renderer จริงด้วย DOM stub: เส้นทางครูและฝ่ายวัดผลใช้ renderer เดียวกัน
async function render({ editable = false, customHoliday = false, month = "2027-07", terms = [{ term_number: 1, start_date: "2027-05-01", end_date: "2027-10-10" }] } = {}) {
  const elements = new Map();
  const element = (key) => {
    if (!elements.has(key)) elements.set(key, { innerHTML: "", dataset: {}, querySelector: () => null, addEventListener() {}, scrollIntoView() {} });
    return elements.get(key);
  };
  const source = readFileSync(new URL("../public/js/holiday-calendar.js", import.meta.url), "utf8")
    .replace(/^import .*;$/m, "").replace("export async function", "async function");
  const holidays = governmentHolidays(2027).map((h) => ({ holiday_date: h.date, name: h.name, gov: 1 }));
  if (customHoliday) holidays.push({ holiday_date: "2027-07-29", name: "หยุดตามประกาศโรงเรียน", gov: 0 });
  holidays.sort((a, b) => a.holiday_date.localeCompare(b.holiday_date));
  const data = { can_edit: editable, holidays, important_days: importantDaysBetween("2027-01-01", "2027-12-31"), terms, school_days: 100 };
  const renderer = new Function("api", "esc", "sessionStorage", "document", source + "; return renderHolidayCalendar;")(
    async () => data,
    (s) => String(s).replaceAll("&", "&amp;").replaceAll('"', "&quot;").replaceAll("<", "&lt;"),
    { getItem: () => month, setItem() {} },
    { getElementById: element },
  );
  const view = { innerHTML: "", querySelectorAll: () => [], querySelector: element };
  await renderer(view, "year=2", () => {});
  return { html: view.innerHTML, grid: element("calGrid").innerHTML };
}

function cell(grid, date) {
  const tag = grid.match(new RegExp(`<[^>]+data-d="${date}"[^>]*>`))?.[0];
  assert.ok(tag, date);
  return { classes: tag.match(/class="([^"]*)"/)[1].split(" "), tag };
}

test("ปฏิทินครู: วันสำคัญมี class สีเหลือง วันหยุดราชการและเสาร์อาทิตย์ใช้สีแดง", async () => {
  const { html, grid } = await render();
  assert.ok(cell(grid, "2027-07-29").classes.includes("important"));
  assert.ok(cell(grid, "2027-07-01").classes.includes("important"));
  assert.ok(cell(grid, "2027-07-28").classes.includes("hol"));
  assert.ok(!cell(grid, "2027-07-28").classes.includes("important"));
  assert.ok(cell(grid, "2027-07-03").classes.includes("we"));
  assert.match(cell(grid, "2027-07-29").tag, /วันภาษาไทยแห่งชาติ/);
  assert.match(html, /วันสำคัญที่ไม่ใช่วันหยุด/);
});

test("วันสำคัญตรงวันหยุดโรงเรียน: ใช้สีแดงและยังแสดงชื่อวันสำคัญ", async () => {
  const { grid } = await render({ customHoliday: true });
  const day = cell(grid, "2027-07-29");
  assert.ok(day.classes.includes("hol"));
  assert.ok(!day.classes.includes("important"));
  assert.match(day.tag, /หยุดตามประกาศโรงเรียน/);
  assert.match(day.tag, /วันภาษาไทยแห่งชาติ/);
});

test("เทศกาลในปฏิทิน: วันกินเจ/สารทไทยแสดงร่วมกัน สีเหลือง วันตรุษจีนตรงเสาร์คงสีแดง", async () => {
  const sept = await render({ month: "2027-09" });
  const day = cell(sept.grid, "2027-09-30");
  assert.ok(day.classes.includes("important"));
  assert.ok(!day.classes.includes("hol"));
  assert.match(day.tag, /เทศกาลกินเจ/);
  assert.match(day.tag, /วันสารทไทย/);
  const feb = await render({ month: "2027-02" });
  assert.ok(cell(feb.grid, "2027-02-06").classes.includes("we"));
  assert.ok(!cell(feb.grid, "2027-02-06").classes.includes("important"));
  assert.match(cell(feb.grid, "2027-02-06").tag, /วันตรุษจีน/);
});

test("สรุปวันหยุดแยกภาคเรียน: เทอม 1 / เทอม 2 / นอกภาคเรียน พร้อมจำนวนวันหยุด", async () => {
  const terms = [{ term_number: 1, start_date: "2027-05-17", end_date: "2027-10-10" }, { term_number: 2, start_date: "2027-11-01", end_date: "2028-03-31" }];
  const { html } = await render({ customHoliday: true, terms });
  const secs = html.split('<div class="cal-term-sec">').slice(1);
  assert.equal(secs.length, 3);
  assert.match(secs[0], /ภาคเรียนที่ 1/);
  assert.match(secs[1], /ภาคเรียนที่ 2/);
  assert.match(secs[2], /นอกภาคเรียน/);
  assert.match(secs[0], /หยุดตามประกาศโรงเรียน/); // 29 ก.ค. อยู่ภาค 1
  assert.match(secs[1], /วันรัฐธรรมนูญ/);
  assert.match(secs[2], /วันปิยมหาราช/); // 23 ต.ค. อยู่ช่วงปิดภาค
  assert.ok(!secs[0].includes("วันสิ้นปี") && secs[1].includes("วันสิ้นปี"));
  assert.ok(secs[2].includes("วันขึ้นปีใหม่") || secs[2].includes("วันสงกรานต์")); // ม.ค.–เม.ย. 2027 ก่อนเปิดภาค 1
  const n1 = Number(secs[0].match(/หยุด (\d+) วัน/)[1]);
  const items1 = [...secs[0].matchAll(/cal-item-n">(\d+) วัน/g)].reduce((a, m) => a + Number(m[1]), 0);
  assert.equal(n1, items1);
});
