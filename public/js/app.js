// ส่วนกลางของหน้าเว็บ: เรียก API, แถบบน, แจ้งเตือน, กล่องโต้ตอบ
import { mountAppBar, gestures, registerSW, tabIndex, cardTables } from "/js/mobile.js";

export const esc = (v) => String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

// หน้าที่เปิดอยู่ใน iframe ของโครงหน้า (กดเมนูแล้วโหลดเฉพาะเนื้อหา ไม่โหลดเมนูใหม่ทั้งหน้า)
const HOST = (() => { try { return window.parent !== window && window.parent.__srShell ? window.parent.__srShell : null; } catch { return null; } })();
export const EMBED = !!HOST;
// เปลี่ยนหน้าทั้งหน้าต่าง (ออกจากระบบ, หมดเวลาเข้าระบบ, สลับภาค) ต้องเปลี่ยนที่หน้าต่างบนสุด
const topLoc = () => (EMBED ? window.parent.location : location);

// PC: ตารางพอดีจอแล้วข้อความยาวถูกตัด (…) — เอาเมาส์ชี้ช่องที่ถูกตัดให้ขึ้นข้อความเต็ม
document.addEventListener("mouseover", (e) => {
  const el = e.target.closest?.("td, th, input, select, button, a, span");
  if (!el || !el.closest("table") || el.hasAttribute("title")) return;
  const cut = el.scrollWidth > el.clientWidth + 1 || el.scrollHeight > el.clientHeight + 1;
  const cell = el.closest("td, th");
  const box = cut ? el : cell && (cell.scrollWidth > cell.clientWidth + 1 || cell.scrollHeight > cell.clientHeight + 1) ? cell : null;
  if (!box) return;
  const text = (el.tagName === "INPUT" ? el.value : el.tagName === "SELECT" ? el.selectedOptions[0]?.text : box.innerText || "").replace(/\s+/g, " ").trim();
  if (text) el.title = text;
}, { passive: true });

export class ApiError extends Error {
  constructor(status, data) { super(data?.error || `เกิดข้อผิดพลาด (${status})`); this.status = status; this.data = data; }
}

export async function api(path, { method = "GET", body } = {}) {
  let res;
  try {
    res = await fetch(path, {
      method, credentials: "same-origin",
      headers: body ? { "Content-Type": "application/json" } : {},
      body: body ? JSON.stringify(body) : undefined,
    });
  } catch {
    throw new ApiError(0, { error: "เชื่อมต่อเซิร์ฟเวอร์ไม่ได้ ตรวจสอบอินเทอร์เน็ตแล้วลองอีกครั้ง" });
  }
  const data = await res.json().catch(() => ({}));
  if (res.status === 401 && !path.startsWith("/api/auth/")) {
    topLoc().href = `/login.html?next=${encodeURIComponent(location.pathname + location.search)}`;
    throw new ApiError(401, data);
  }
  if (!res.ok) throw new ApiError(res.status, data);
  return data;
}

export function params() { return new URLSearchParams(location.search); }

// ปีการศึกษาที่เลือก: ใช้ ?year= ก่อน แล้วค่อยใช้ค่าที่จำไว้
export function selectedYear() {
  const p = params().get("year");
  if (p) return p;
  try { return localStorage.getItem("sr-year") || ""; } catch { return ""; }
}
export function rememberYear(id) { try { localStorage.setItem("sr-year", String(id)); } catch { /* ไม่เป็นไร */ } }
export function withYear(path, yearId) {
  const u = new URL(path, location.origin);
  if (yearId) u.searchParams.set("year", yearId);
  return u.pathname + u.search;
}

// ---------- ภาคเรียนที่เลือก (ทำงานทีละภาค: กรอก/พิมพ์ข้อมูลของภาคที่เลือกเท่านั้น) ----------
// ลำดับ: ?term= ในลิงก์ → ภาคที่เลือกไว้ล่าสุด → ภาคปัจจุบันตามปฏิทิน (me.current_term) · ภาค 2 = สรุปทั้งปี (รวมภาค 1)
export const TERM_LABEL = { 1: "ภาคเรียนที่ 1", 2: "ภาคเรียนที่ 2" };
const validTerm = (t) => (Number(t) === 1 || Number(t) === 2 ? Number(t) : null);
export function selectedTerm(me) {
  const p = validTerm(params().get("term"));
  if (p) return p;
  try { const s = validTerm(localStorage.getItem("sr-term")); if (s) return s; } catch { /* */ }
  return validTerm(me?.current_term) || 1;
}
export function rememberTerm(t) { try { localStorage.setItem("sr-term", String(t)); } catch { /* */ } }
export function withTerm(path, t) {
  const u = new URL(path, location.origin);
  if (validTerm(t)) u.searchParams.set("term", t);
  return u.pathname + u.search + u.hash;
}
// สลับภาค: ถ้ามีโครงหน้า (เมนูอยู่กับที่) โหลดใหม่เฉพาะเนื้อหา ไม่กระพริบ
// ไม่เช่นนั้นจำไว้แล้วโหลดหน้าเดิมใหม่ด้วย ?term= ใหม่ (หน้าที่มีข้อมูลรอบันทึกจะถามก่อนออกเอง)
export function switchTerm(t) {
  const soft = EMBED ? HOST.soft : window.__srShell?.soft;
  if (soft) { soft({ term: t }); return; }
  rememberTerm(t);
  const u = new URL(location.href);
  u.searchParams.set("term", t);
  topLoc().href = u.toString();
}
// ช่วงวันที่ของภาค (จาก academic_terms) เช่น "1 พ.ค. – 10 ต.ค. 2569"
export function termRange(me, t) {
  const x = (me?.terms || []).find((r) => r.term_number === t);
  if (!x) return "";
  const d = (iso, y) => new Date(`${iso}T00:00:00Z`).toLocaleDateString("th-TH", { timeZone: "UTC", day: "numeric", month: "short", ...(y ? { year: "numeric" } : {}) });
  return `${d(x.start_date)} – ${d(x.end_date, true)}`;
}
// เดือน (YYYY-MM) ที่อยู่ในช่วงภาคเรียน — ใช้กรองรายการเดือนของตารางรายเดือน
export function monthsOfTerm(months, me, t) {
  const x = (me?.terms || []).find((r) => r.term_number === t);
  if (!x) return months;
  const a = x.start_date.slice(0, 7), b = x.end_date.slice(0, 7);
  const out = months.filter((m) => m >= a && m <= b);
  return out.length ? out : months;
}

let toastZone;
export function toast(message, kind = "") {
  toastZone ||= Object.assign(document.body.appendChild(document.createElement("div")), { className: "toast-zone", role: "status" });
  const t = document.createElement("div");
  t.className = `toast ${kind}`;
  t.textContent = message;
  toastZone.appendChild(t);
  while (toastZone.children.length > 2) toastZone.firstChild.remove();
  setTimeout(() => t.remove(), kind === "bad" ? 6000 : 2500);
}

export function showError(err) { toast(err?.message || String(err), "bad"); }

export const ICONS = {
  print: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M7 9V3h10v6"/><rect x="3" y="9" width="18" height="8" rx="2"/><path d="M7 14h10v7H7z"/></svg>',
  plus: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M12 5v14M5 12h14"/></svg>',
  lock: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/></svg>',
  copy: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><rect x="9" y="9" width="12" height="12" rx="2"/><path d="M5 15V5a2 2 0 0 1 2-2h10"/></svg>',
  download: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3v12M7 10l5 5 5-5M4 21h16"/></svg>',
};

export function gradeBadge(g) {
  if (g == null || g === "") return '<span class="grade gnone">–</span>';
  const cls = `g${String(g).replace(".", "")}`;
  return `<span class="grade ${esc(cls)}">${esc(g)}</span>`;
}

// ---------- บทบาทและเมนู (แบบ Q-Info: ผู้ใช้หนึ่งคนสลับบทบาทได้) ----------
const I = (d) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${d}</svg>`;
const MI = {
  home: I('<path d="M3 11l9-7 9 7"/><path d="M5 10v10h14V10"/>'),
  book: I('<path d="M4 5a2 2 0 0 1 2-2h13v16H6a2 2 0 0 0-2 2z"/><path d="M4 19V5"/>'),
  room: I('<circle cx="9" cy="8" r="3"/><path d="M3 20c0-3 3-5 6-5s6 2 6 5"/><path d="M16 4a3 3 0 0 1 0 6M21 20c0-2-1-4-3-4.5"/>'),
  chart: I('<path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/>'),
  flag: I('<path d="M5 21V4h11l-2 4 2 4H5"/>'),
  list: I('<path d="M8 6h13M8 12h13M8 18h13"/><circle cx="3.5" cy="6" r="1"/><circle cx="3.5" cy="12" r="1"/><circle cx="3.5" cy="18" r="1"/>'),
  upload: I('<path d="M12 16V4M7 9l5-5 5 5M4 20h16"/>'),
  people: I('<circle cx="12" cy="8" r="4"/><path d="M4 21c0-4 4-6 8-6s8 2 8 6"/>'),
  bank: I('<path d="M4 4h16v16H4z"/><path d="M8 8h8M8 12h8M8 16h5"/>'),
  gear: I('<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/>'),
  check: I('<path d="M20 6L9 17l-5-5"/>'),
  smile: I('<circle cx="12" cy="12" r="9"/><path d="M8.5 14.5a4.5 4.5 0 0 0 7 0M9 9.5h.01M15 9.5h.01"/>'),
  doc: I('<path d="M14 3H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V9z"/><path d="M14 3v6h6M8 13h8M8 17h5"/>'),
  key: I('<circle cx="8" cy="15" r="4"/><path d="M11 12l9-9M16 7l3 3"/>'),
  save: I('<path d="M5 3h11l3 3v15H5z"/><path d="M8 3v6h8V3M8 21v-7h8v7"/>'),
  award: I('<circle cx="12" cy="9" r="6"/><path d="M8.5 14.5L7 22l5-3 5 3-1.5-7.5"/>'),
  clock: I('<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>'),
  menu: I('<path d="M4 6h16M4 12h16M4 18h16"/>'),
  out: I('<path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4M16 17l5-5-5-5M21 12H9"/>'),
  lock: I('<path d="M12 3 4 6v6c0 4.6 3.4 8 8 9 4.6-1 8-4.4 8-9V6Z"/><path d="m9 12 2 2 4-4"/>'),
};

export const ROLES = {
  teacher: { label: "ครูผู้สอน / ครูประจำชั้น", short: "ครู" },
  measure: { label: "เจ้าหน้าที่วัดผล", short: "วัดผล" },
  exec: { label: "ผู้บริหาร", short: "ผู้บริหาร" },
  admin: { label: "ผู้ดูแลระบบ", short: "ผู้ดูแล" },
  viewer: { label: "ผู้ชมภายนอก (ดูอย่างเดียว)", short: "ผู้ชม" },
};

// บทบาทที่ผู้ใช้เข้าได้ — ผู้ดูแลระบบ (superadmin) เข้าได้ทุกบทบาท
export function availableRoles(user) {
  if (user.role === "viewer") return ["viewer"];
  const out = ["teacher"];
  if (user.role === "superadmin" || user.grade_role === "grade_admin") out.push("measure");
  if (user.role === "superadmin" || user.role === "executive") out.push("exec");
  if (user.role === "superadmin") out.push("admin");
  return out;
}

function roleMenu(role, me) {
  if (role === "teacher") return [
    { href: "/", icon: "book", label: "รายวิชาที่สอน" },
    ...me.homerooms.map((h) => ({ href: `/homeroom.html?grade=${encodeURIComponent(h.grade_level)}&room=${encodeURIComponent(h.classroom)}`, icon: "room", label: `ประจำชั้น ${h.grade_level}/${h.classroom}` })),
    // กิจกรรมพัฒนาผู้เรียน (ปพ.5.1) มีเฉพาะ ป.1–6 — ครูประจำชั้นอนุบาลไม่เห็นเมนูที่เปิดแล้วว่าง
    ...(me.homerooms.some((h) => /^ป\./.test(h.grade_level)) ? [{ href: "/activities.html", icon: "check", label: "กิจกรรมพัฒนาผู้เรียน" }] : []),
    ...(me.homerooms.length ? [{ href: "/logs.html", icon: "list", label: "บันทึกประจำวัน" }, { href: "/calendar.html", icon: "clock", label: "ปฏิทินวันหยุด" }] : []),
    { href: "/api/sso/publicservice", icon: "smile", label: "รายงานพฤติกรรม", ext: true },
    { href: "/docs.html", icon: "doc", label: "คลังเอกสาร" },
  ];
  if (role === "measure") return [
    { href: "/reports.html#progress", icon: "chart", label: "ติดตามการส่งผล" },
    { href: "/admin.html#start", icon: "flag", label: "เริ่มต้นปีการศึกษา", group: "setup" },
    { href: "/admin.html#subjects", icon: "list", label: "รายวิชา", group: "setup" },
    { href: "/admin.html#import", icon: "upload", label: "นำเข้าจาก Excel", group: "setup" },
    { href: "/admin.html#calendar", icon: "clock", label: "ปฏิทินวันหยุด", group: "setup" },
    { href: "/admin.html#bank", icon: "bank", label: "คลังตัวชี้วัด", group: "setup" },
    { href: "/admin.html#settings", icon: "gear", label: "เกณฑ์และผู้ลงนาม", group: "setup" },
    { href: "/admin.html#courses", icon: "people", label: "ครูผู้สอน", group: "people" },
    { href: "/admin.html#homerooms", icon: "room", label: "ครูประจำชั้น", group: "people" },
    { href: "/admin.html#students", icon: "people", label: "นักเรียน", group: "people" },
    { href: "/admin.html#parent", icon: "people", label: "ระบบผู้ปกครอง", group: "people" },
    { href: "/admin.html#review", icon: "check", label: "ตรวจผลการเรียน", group: "review" },
    { href: "/admin.html#requests", icon: "key", label: "คำขอแก้ไข", group: "review" },
    { href: "/activities.html", icon: "check", label: "กิจกรรมพัฒนาผู้เรียน", group: "class" },
    { href: "/logs.html", icon: "list", label: "บันทึกประจำวัน", group: "class" },
    { href: "/reports.html#summary", icon: "chart", label: "สรุปผลสัมฤทธิ์", group: "report" },
    { href: "/sar.html", icon: "award", label: "ข้อมูล SAR", group: "report" },
    { href: "/api/sso/publicservice", icon: "smile", label: "รายงานพฤติกรรม", ext: true },
    { href: "/docs.html", icon: "doc", label: "คลังเอกสาร" },
  ];
  if (role === "viewer") return [
    { href: "/reports.html#summary", icon: "chart", label: "สรุปผลสัมฤทธิ์" },
    { href: "/reports.html#progress", icon: "chart", label: "ภาพรวมการส่งผล" },
    { href: "/sar.html", icon: "award", label: "ข้อมูล SAR" },
  ];
  if (role === "exec") return [
    { href: "/reports.html#progress", icon: "chart", label: "ภาพรวมการส่งผล" },
    { href: "/admin.html#approve", icon: "check", label: "อนุมัติผลการเรียน" },
    { href: "/reports.html#summary", icon: "chart", label: "สรุปผลสัมฤทธิ์" },
    { href: "/sar.html", icon: "award", label: "ข้อมูล SAR" },
    { href: "/api/sso/publicservice", icon: "smile", label: "รายงานพฤติกรรม", ext: true },
    { href: "/docs.html", icon: "doc", label: "คลังเอกสาร" },
  ];
  return [
    // ผู้ดูแลระบบสลับไปบทบาท "เจ้าหน้าที่วัดผล" เพื่อตั้งค่าปี/เกณฑ์ (ไม่ซ้ำเมนูไว้ที่นี่)
    { href: "/admin.html#people", icon: "key", label: "สิทธิ์ทีมวัดผล" },
    { href: "/admin.html#sync", icon: "upload", label: "ดึงข้อมูลจากระบบทะเบียน" },
    { href: "/admin.html#matches", icon: "people", label: "ข้อมูลนักเรียนไม่ตรง" },
    { href: "/admin.html#audit", icon: "clock", label: "ประวัติการใช้งาน" },
    { href: "/admin.html#backup", icon: "save", label: "สำรองและกู้คืนข้อมูล" },
    { href: "/api/sso/publicservice", icon: "smile", label: "รายงานพฤติกรรม", ext: true },
    { href: "/docs.html", icon: "doc", label: "คลังเอกสาร" },
  ];
}

// หัวข้อกลุ่มเมนู (เมนูย่อยแบบพับ/กาง) — รายการที่มี group เดียวกันและอยู่ติดกันจะรวมเป็นกลุ่มเดียว
const MENU_GROUPS = {
  setup: { icon: "flag", label: "ตั้งค่าปีการศึกษา" },
  people: { icon: "people", label: "ครูและนักเรียน" },
  review: { icon: "check", label: "ตรวจผล" },
  class: { icon: "room", label: "งานประจำชั้น" },
  report: { icon: "chart", label: "รายงาน" },
};
// กลุ่มที่ผู้ใช้กางไว้ (จำไว้ในเครื่อง) — กลุ่มที่มีหน้าปัจจุบันกางเสมอ
const openGroups = () => { try { return new Set(JSON.parse(localStorage.getItem("sr-navgrp") || "[]")); } catch { return new Set(); } };
const saveGroups = (set) => { try { localStorage.setItem("sr-navgrp", JSON.stringify([...set])); } catch { /* */ } };

// ชื่อสั้นสำหรับแถบเมนูล่างบนมือถือ
const SHORT = { "รายวิชาที่สอน": "รายวิชา", "กิจกรรมพัฒนาผู้เรียน": "กิจกรรม", "บันทึกประจำวัน": "บันทึก", "ปฏิทินวันหยุด": "ปฏิทิน", "คลังเอกสาร": "เอกสาร",
  "ติดตามการส่งผล": "ติดตามผล", "เริ่มต้นปีการศึกษา": "เริ่มปี", "นำเข้าจาก Excel": "นำเข้า", "ภาพรวมการส่งผล": "ภาพรวม", "อนุมัติผลการเรียน": "อนุมัติ",
  "สรุปผลสัมฤทธิ์": "สรุปผล", "ข้อมูล SAR": "SAR", "สิทธิ์ทีมวัดผล": "สิทธิ์", "ดึงข้อมูลจากระบบทะเบียน": "ดึงข้อมูล", "ประวัติการใช้งาน": "ประวัติ", "สำรองและกู้คืนข้อมูล": "สำรอง" };
// แท็บของแถบล่าง = 4 เมนูแรกที่อยู่ในระบบ (ที่เหลืออยู่ใน "เพิ่มเติม")
const mobileTabs = (menu) => menu.filter((m) => !m.ext).slice(0, 4).map((m) => ({ ...m, short: SHORT[m.label] || m.label.replace(/^ประจำชั้น /, "ชั้น ") }));

const here = () => location.pathname + (location.hash || "");
const sameItem = (href) => {
  const [path, hash = ""] = href.split("#");
  if (path !== location.pathname) return false;
  if (href.includes("?")) { // ทุกพารามิเตอร์ของเมนูต้องตรง (ไม่สน year)
    const want = new URLSearchParams(href.split("?")[1].split("#")[0]), cur = new URLSearchParams(location.search);
    return [...want].every(([k, v]) => cur.get(k) === v);
  }
  const HASH_ALIAS = { moves: "students" }; // ส่วนย่อยของเมนูเดียวกัน
  const cur = location.hash.slice(1);
  return hash ? (cur === hash || HASH_ALIAS[cur] === hash) : true;
};

// โครงหน้าทุกหน้า: เมนูซ้าย (มือถือ/แท็บเล็ตเป็นลิ้นชัก) + สลับบทบาท + ปีการศึกษา
// นักเรียนที่ย้ายออก/ออกกลางคัน: แสดงท้ายห้องพร้อมเลขที่เดิม แต่แก้ไม่ได้ทุกหน้า (ตารางคะแนน ประจำชั้น กิจกรรม รายชื่อ)
// แถวที่มี class "inactive" (ยกเว้น "moved" = ย้ายห้องภายในโรงเรียน ซึ่งครูยังแก้คะแนนเดิมได้) จะถูกล็อกอัตโนมัติ
const LOCK_SEL = "tr.inactive:not(.moved) input, tr.inactive:not(.moved) select, tr.inactive:not(.moved) textarea, .cm-row.inactive textarea";
function lockInactive(root = document) {
  for (const el of root.querySelectorAll(LOCK_SEL)) {
    if (el.dataset.locked) continue;
    el.dataset.locked = "1";
    if (el.tagName === "SELECT" || el.type === "checkbox") el.disabled = true; else el.readOnly = true;
    el.title = "ย้ายออก/ออกกลางคันแล้ว — แก้ไม่ได้";
  }
}
let lockObserver;
function startLockObserver() {
  if (lockObserver || typeof MutationObserver === "undefined") return;
  lockObserver = new MutationObserver(() => lockInactive());
  lockObserver.observe(document.body, { childList: true, subtree: true });
  lockInactive();
}

// ตรวจสอบการเข้าใช้งาน: ส่งสัญญาณทุก 60 วินาทีเฉพาะตอนหน้าจอเปิดอยู่ (รายงานอยู่ที่ระบบบริหารโรงเรียน)
let usageTimer = null, usageStarted = false, usageStopped = false;
function usagePing(end) {
  if (usageStopped) return;
  const body = JSON.stringify({ end: !!end });
  if (end && navigator.sendBeacon) { navigator.sendBeacon("/api/activity/ping", new Blob([body], { type: "application/json" })); return; }
  fetch("/api/activity/ping", { method: "POST", headers: { "Content-Type": "application/json" }, body, credentials: "same-origin", keepalive: true })
    .then((r) => { if (r.status === 401) { usageStopped = true; clearInterval(usageTimer); usageTimer = null; } }).catch(() => {});
}
function startUsagePing() {
  if (usageStarted) return;
  usageStarted = true;
  const start = () => { if (usageTimer || usageStopped) return; usagePing(false); usageTimer = setInterval(() => usagePing(false), 60000); };
  const stop = () => { if (!usageTimer) return; clearInterval(usageTimer); usageTimer = null; usagePing(true); };
  document.addEventListener("visibilitychange", () => (document.visibilityState === "visible" ? start() : stop()));
  window.addEventListener("pagehide", stop);
  if (document.visibilityState === "visible") start();
}

export async function shell(active) {
  startLockObserver();
  if (!EMBED) startUsagePing(); // ใน iframe ให้หน้าต่างหลักส่งสัญญาณแทน (ไม่นับซ้ำ)
  const yearParam = selectedYear();
  let me;
  try {
    me = await api(`/api/me${yearParam ? `?year=${encodeURIComponent(yearParam)}` : ""}`);
  } catch (err) {
    if (err.status === 403) {
      document.body.innerHTML = `<main class="auth"><div class="auth-card"><h1>ยังใช้งานไม่ได้</h1><p>${esc(err.message)}</p><button class="btn" id="out">ออกจากระบบ</button></div></main>`;
      document.getElementById("out").onclick = logout;
    } else if (err.status === 404 && yearParam) {
      try { localStorage.removeItem("sr-year"); } catch { /* */ }
      location.href = location.pathname;
    } else if (err.status !== 401) {
      document.body.innerHTML = `<main class="auth"><div class="auth-card"><h1>เปิดระบบไม่ได้</h1><p>${esc(err.message)}</p><a class="btn" href="/">ลองอีกครั้ง</a></div></main>`;
    }
    throw err;
  }
  // เข้าได้แล้ว: ล้างสถานะ "ลองล็อกอินผ่าน system" และพากลับหน้าที่ตั้งใจเปิดก่อนถูกส่งไปล็อกอิน
  try {
    sessionStorage.removeItem("ssoTried");
    const n = sessionStorage.getItem("ssoNext");
    if (n) { sessionStorage.removeItem("ssoNext"); if (n.startsWith("/") && !n.startsWith("//") && n !== location.pathname + location.search) { location.replace(n); } }
  } catch { /* */ }
  rememberYear(me.year.id);
  // หน้าที่ทำงานรายภาค: หน้าแรก รายวิชา ประจำชั้น กิจกรรม บันทึกประจำวัน คลังเอกสาร
  const termPage = ["home", "activities", "logs", "docs", "calendar"].includes(active);
  me.term = selectedTerm(me);
  rememberTerm(me.term);
  // สีทั้งหน้าเปลี่ยนตามภาค (ภาค 1 #CDB4DB · ภาค 2 #FFAFCC) เฉพาะหน้าที่ทำงานรายภาค
  if (termPage) document.documentElement.dataset.term = String(me.term);
  const roles = availableRoles(me.user);
  let role;
  try { role = localStorage.getItem("sr-role"); } catch { /* */ }
  if (!roles.includes(role)) role = roles.length === 1 ? roles[0] : roles.includes("measure") && !me.courses.length ? "measure" : roles.includes("exec") && !me.courses.length ? "exec" : "teacher";
  const samePath = (href) => href.split(/[?#]/)[0] === location.pathname;
  if (location.pathname === "/" && role !== "teacher") {
    // หน้าแรกเป็นของบทบาทครู — บทบาทอื่นไปหน้าแรกของบทบาทตัวเอง
    location.replace(roleMenu(role, me)[0].href);
    return new Promise(() => {});
  }
  // เปิดหน้าที่อยู่ในเมนูของบทบาทอื่น (เช่น ลิงก์ตรง) → สลับไปบทบาทนั้นให้เอง
  if (location.pathname !== "/" && !roleMenu(role, me).some((m) => sameItem(m.href) || samePath(m.href))) {
    const other = roles.find((r) => roleMenu(r, me).some((m) => sameItem(m.href))) || roles.find((r) => roleMenu(r, me).some((m) => samePath(m.href)));
    if (other) role = other;
  }
  try { localStorage.setItem("sr-role", role); } catch { /* */ }
  me.role = role;
  if (EMBED) { embedShell(me, termPage); return me; }
  registerSW();

  let tabs = [];
  const navLink = (m) => `<a href="${m.href}" class="nav-item" ${m.ext ? 'target="_blank" rel="noopener"' : sameItem(m.href) ? 'aria-current="page"' : ""}>${MI[m.icon]}<span>${esc(m.label)}</span></a>`;
  const drawMenu = () => {
    const items = roleMenu(role, me), opened = openGroups(), out = [];
    for (let i = 0; i < items.length; i++) {
      const g = items[i].group;
      if (!g || !MENU_GROUPS[g]) { out.push(navLink(items[i])); continue; }
      const kids = [];
      while (i < items.length && items[i].group === g) kids.push(items[i++]);
      i--;
      const cur = kids.some((m) => !m.ext && sameItem(m.href));
      const open = cur || opened.has(g);
      out.push(`<div class="nav-group${open ? " open" : ""}${cur ? " has-current" : ""}" data-group="${g}">
        <button type="button" class="nav-item nav-head" aria-expanded="${open}" aria-controls="ng-${g}">${MI[MENU_GROUPS[g].icon]}<span>${esc(MENU_GROUPS[g].label)}</span><span class="nav-count">${kids.length}</span><svg class="nav-caret" viewBox="0 0 24 24" aria-hidden="true"><path d="m9 6 6 6-6 6" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg></button>
        <div class="nav-sub" id="ng-${g}"><div class="nav-sub-in">${kids.map(navLink).join("")}</div></div></div>`);
    }
    return out.join("");
  };
  const side = document.createElement("aside");
  side.className = "sidebar";
  side.id = "sidebar";
  // สวิตช์ภาคเรียน (ปิด = ภาค 1 · เปิด = ภาค 2) อยู่บนสุดของเมนู
  const termToggle = (cls = "") => `<button type="button" class="term-toggle ${cls}" role="switch" aria-checked="${me.term === 2}"
      aria-label="ภาคเรียน: ตอนนี้ภาคเรียนที่ ${me.term} — กดเพื่อสลับไปภาคเรียนที่ ${me.term === 1 ? 2 : 1}">
      <span class="tt-label ${me.term === 1 ? "on" : ""}">ภาค 1</span><span class="tt-track" aria-hidden="true"><span class="tt-knob"></span></span><span class="tt-label ${me.term === 2 ? "on" : ""}">ภาค 2</span></button>`;
  side.innerHTML = `
    <div class="term-top"><span class="term-top-title">ภาคเรียน</span>${termToggle()}</div>
    <a class="brand" href="/"><img src="/logo.png" alt=""><div><strong>รายงานผลการเรียน</strong><span>${esc(me.settings.school_name || "โรงเรียนบ้านป่าเด็ง")}</span></div></a>
    <div class="side-ctl">
      <label>บทบาท<select id="roleSel" ${roles.length < 2 ? "disabled" : ""}>${roles.map((r) => `<option value="${r}" ${r === role ? "selected" : ""}>${ROLES[r].label}</option>`).join("")}</select></label>
      <label>ปีการศึกษา<select id="yearSel">${me.years.map((y) => `<option value="${y.id}" ${y.id === me.year.id ? "selected" : ""}>${y.year_be}</option>`).join("")}</select></label>
    </div>
    <nav class="side-nav" id="sideNav" aria-label="เมนู">${drawMenu()}</nav>
    <div class="side-foot"><div class="who-box"><span class="avatar">${esc((me.user.full_name || "?").replace(/^(นางสาว|นาง|นาย|ครู)/, "").trim().slice(0, 1))}</span>
      <span><b>${esc(me.user.full_name)}</b><small id="whoRole">${esc(ROLES[role].label)}</small></span></div>
      ${role === "viewer" ? `<div class="small muted" style="padding:6px 10px">บัญชีผู้ชมภายนอก ดูได้อย่างเดียว · ซ่อนชื่อนักเรียน</div>` : `<a class="nav-item" href="https://system.banpadengschool.ac.th/account.html#devices" target="_blank" rel="noopener" title="ดูและออกจากระบบอุปกรณ์ที่ใช้บัญชีนี้ (เปิดในระบบบริหารโรงเรียน)">${MI.lock}<span>อุปกรณ์และความปลอดภัย</span></a>`}
      <a class="nav-item" href="/manual.html">${MI.doc}<span>คู่มือการใช้งาน</span></a>
      <button class="nav-item" id="logoutBtn">${MI.out}<span>ออกจากระบบ</span></button></div>`;
  const mbar = document.createElement("header");
  mbar.className = "mobilebar";
  mbar.innerHTML = `<button class="icon-btn" id="menuBtn" aria-label="เปิดเมนู" aria-controls="sidebar" aria-expanded="false">${MI.menu}</button>
    <a class="brand" href="/"><img src="/logo.png" alt=""><strong>รายงานผลการเรียน</strong></a>
    <span class="role-chip">${esc(ROLES[role].short)}</span>`;
  const scrim = document.createElement("div");
  scrim.className = "scrim";
  document.body.classList.add("with-sidebar");
  document.body.prepend(scrim);
  document.body.prepend(side);
  document.body.prepend(mbar);
  const setOpen = (open) => { document.body.classList.toggle("nav-open", open); mbar.querySelector("#menuBtn").setAttribute("aria-expanded", String(open)); };
  mbar.querySelector("#menuBtn").onclick = () => setOpen(!document.body.classList.contains("nav-open"));
  scrim.onclick = () => setOpen(false);
  document.addEventListener("keydown", (e) => { if (e.key === "Escape") setOpen(false); });
  side.addEventListener("click", (e) => {
    const head = e.target.closest(".nav-head");
    if (head) { // พับ/กางกลุ่มเมนู (จำสถานะไว้)
      const box = head.parentElement, g = box.dataset.group, open = !box.classList.contains("open"), set = openGroups();
      box.classList.toggle("open", open);
      head.setAttribute("aria-expanded", String(open));
      if (open) set.add(g); else set.delete(g);
      saveGroups(set);
      return;
    }
    if (e.target.closest("a.nav-item")) setOpen(false);
  });
  let appBar = null;
  const redrawMenu = () => { side.querySelector("#sideNav").innerHTML = drawMenu(); appBar?.update(); };
  window.addEventListener("hashchange", redrawMenu);
  side.querySelector("#roleSel").onchange = (e) => {
    if (nav) { soft({ role: e.target.value }); return; }
    try { localStorage.setItem("sr-role", e.target.value); } catch { /* */ }
    const href = roleMenu(e.target.value, me)[0].href;
    // หน้าเดียวกัน (ต่างแค่ #) เบราว์เซอร์จะไม่โหลดใหม่ → ต้องโหลดเองเพื่อวาดเมนูของบทบาทใหม่
    if (href.split("#")[0] === location.pathname) { location.hash = href.split("#")[1] || ""; location.reload(); }
    else location.href = href;
  };
  side.querySelector("#yearSel").onchange = (e) => {
    if (nav) { soft({ year: e.target.value }); return; }
    rememberYear(e.target.value);
    const u = new URL(location.href);
    u.searchParams.set("year", e.target.value);
    location.href = u.pathname === "/course.html" ? "/" : u.toString();
  };
  side.querySelector("#logoutBtn").onclick = logout;
  // กดสวิตช์: เลื่อนปุ่มให้เห็นก่อน แล้วโหลดหน้าเดิมในภาคเรียนใหม่
  const flip = (el) => {
    if (nav) { soft({ term: me.term === 1 ? 2 : 1 }); return; }
    el.setAttribute("aria-checked", String(me.term === 1)); el.classList.add("moving"); setTimeout(() => switchTerm(me.term === 1 ? 2 : 1), 180);
  };
  // อัปเดตสวิตช์ภาคทุกอัน (เมนูซ้าย + แถบบนมือถือ) ให้ตรงกับภาคปัจจุบัน
  const paintTerm = () => {
    for (const el of document.querySelectorAll(".term-toggle")) {
      el.classList.remove("moving");
      el.setAttribute("aria-checked", String(me.term === 2));
      el.setAttribute("aria-label", `ภาคเรียน: ตอนนี้ภาคเรียนที่ ${me.term} — กดเพื่อสลับไปภาคเรียนที่ ${me.term === 1 ? 2 : 1}`);
      const [a, b] = el.querySelectorAll(".tt-label");
      a.classList.toggle("on", me.term === 1); b.classList.toggle("on", me.term === 2);
    }
    if (document.documentElement.dataset.term) document.documentElement.dataset.term = String(me.term);
  };
  // สลับภาค/บทบาท/ปีการศึกษาแบบไม่โหลดทั้งหน้า: เมนูอยู่กับที่ โหลดใหม่เฉพาะเนื้อหา
  let switching = false;
  async function soft({ term, role: newRole, year }) {
    if (switching) return;
    switching = true;
    const roleSel = side.querySelector("#roleSel"), yearSel = side.querySelector("#yearSel");
    try {
      if (!(await nav.leaveOk())) { roleSel.value = role; yearSel.value = String(me.year.id); return; }
      setOpen(false);
      let target = new URL(location.href);
      if (term) {
        me.term = term;
        rememberTerm(term);
        target.searchParams.set("term", term);
        paintTerm();
      }
      if (year) {
        let next;
        try { next = await api(`/api/me?year=${encodeURIComponent(year)}`); } catch (err) { yearSel.value = String(me.year.id); showError(err); return; }
        next.term = me.term; next.role = role;
        me = next;
        rememberYear(me.year.id);
        target.searchParams.set("year", me.year.id);
        if (target.pathname === "/course.html") target = new URL(withYear(roleMenu(role, me)[0].href, me.year.id), location.href);
      }
      if (newRole) {
        role = newRole;
        me.role = role;
        try { localStorage.setItem("sr-role", role); } catch { /* */ }
        target = new URL(roleMenu(role, me)[0].href, location.href);
        side.querySelector("#whoRole").textContent = ROLES[role].label;
        mbar.querySelector(".role-chip").textContent = ROLES[role].short;
      }
      if (newRole || year) {
        tabs = mobileTabs(roleMenu(role, me));
        appBar.setTabs(tabs);
      }
      await nav.go(target.href, { force: true, skipCheck: true, push: !term || !!(newRole || year), dir: 0 });
      redrawMenu();
    } finally { switching = false; }
  }
  mbar.querySelector(".role-chip").insertAdjacentHTML("beforebegin", termToggle("mini"));
  for (const el of document.querySelectorAll(".term-toggle")) el.onclick = () => flip(el);
  tabs = mobileTabs(roleMenu(role, me));
  const nav = frameNav({ side, mbar, redrawMenu, getTerm: () => me.term, getTabs: () => tabs });
  // มือถือ: แถบเมนูล่าง + เมนูเพิ่มเติมแบบ sheet + ปัดสลับแท็บ/ดึงลงรีเฟรช
  appBar = mountAppBar({ tabs, icons: MI, esc, side, setOpen, go: nav?.go, user: me.user.full_name });
  window.__srShell = Object.assign(window.__srShell || {}, { swipe: appBar.swipe }, nav ? { soft } : {});
  gestures({ onSwipe: appBar.swipe, onRefresh: () => location.reload() });
  cardTables();
  // แถบสีบอกภาคเรียนที่กำลังทำงาน (สีเดียวกับการ์ดภาคเรียนในหน้าแรก)
  if (termPage) termBand(me);
  return me;
}

// แถบสีบอกภาคเรียน (ใช้ทั้งหน้าปกติและหน้าใน iframe)
function termBand(me) {
  document.body.classList.add("term-mode");
  const band = document.createElement("div");
  band.className = `term-band t${me.term}`;
  band.id = "termBand";
  const other = me.term === 1 ? 2 : 1;
  band.innerHTML = `<span class="term-dot" aria-hidden="true"></span><span><b>${TERM_LABEL[me.term]}</b> ปีการศึกษา ${esc(me.year.year_be)}${termRange(me, me.term) ? ` <span class="term-dates">(${esc(termRange(me, me.term))})</span>` : ""}
    <span class="term-note">${me.term === 1 ? "กรอกและพิมพ์ข้อมูลของภาคเรียนที่ 1" : "กรอกข้อมูลภาคเรียนที่ 2 · สรุปผลทั้งปี (รวมภาคเรียนที่ 1)"}</span></span>
    <button type="button" class="btn small" data-term="${other}">ไป${TERM_LABEL[other]}</button>`;
  band.querySelector("button").onclick = () => switchTerm(other);
  const main = document.getElementById("main");
  (main || document.body).prepend(band);
}

// ---------- หน้าใน iframe: ไม่วาดเมนู แจ้งหน้าต่างหลักให้เปลี่ยน URL/เมนู/สีภาค ----------
function embedShell(me, termPage) {
  document.body.classList.add("embedded");
  if (termPage) termBand(me);
  const sync = () => HOST.sync(window, { termPage });
  sync();
  gestures({ onSwipe: (dir) => HOST.swipe?.(dir), onRefresh: () => location.reload() });
  cardTables();
  window.addEventListener("hashchange", sync);
  // ลิงก์ไปหน้าอื่นในระบบ → ให้หน้าต่างหลักเปลี่ยนเฉพาะเนื้อหา (URL บนแถบที่อยู่เปลี่ยนตาม)
  document.addEventListener("click", (e) => {
    if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    const a = e.target.closest?.("a[href]");
    if (!a || (a.target && a.target !== "_self") || a.hasAttribute("download")) return;
    const u = new URL(a.href, location.href);
    if (u.origin !== location.origin || /^\/(api|print)\//.test(u.pathname) || /^\/(login|parent)\.html$/.test(u.pathname)) return;
    if (u.pathname + u.search === location.pathname + location.search) return; // เปลี่ยนแค่ # ในหน้าเดิม
    e.preventDefault();
    HOST.go(u.href);
  });
}

// ---------- หน้าต่างหลัก: กดเมนูแล้วโหลดเฉพาะเนื้อหาใน iframe (เมนูซ้ายอยู่กับที่ ไม่กระพริบ) ----------
// หน้าแรกที่เปิดยังแสดงตามปกติ เมื่อไปหน้าอื่นจะซ่อนไว้แล้วแสดง iframe แทน
// iframe ใหม่ซ่อนไว้จนเนื้อหาพร้อม แล้วจึงสลับกับอันเดิม · สลับบทบาท/ปี/ภาค ยังโหลดทั้งหน้า
function frameNav({ side, mbar, redrawMenu, getTerm, getTabs }) {
  // ปิดได้ด้วย localStorage "sr-full-nav" = "1" (กลับไปโหลดทั้งหน้าแบบเดิม — ใช้ในชุดทดสอบหน้าเว็บเดิม)
  try { if (localStorage.getItem("sr-full-nav") === "1") return; } catch { /* */ }
  let frame = null, pending = null;
  const key = (l) => l.pathname + l.search;
  const setTermMode = (on) => {
    if (on) document.documentElement.dataset.term = String(getTerm()); else delete document.documentElement.dataset.term;
    document.body.classList.toggle("term-mode", !!on);
  };
  const fitTop = () => document.documentElement.style.setProperty("--mbar-h", `${mbar.offsetHeight}px`);
  // ทิศทางของการเลื่อนหน้า: ไปแท็บทางขวา = เลื่อนเข้าจากขวา · ย้อนกลับ = จากซ้าย
  const dirFor = (u) => { const tabs = getTabs(), a = tabIndex(tabs, new URL(location.href)), b = tabIndex(tabs, u); return a >= 0 && b >= 0 && b < a ? -1 : 1; };
  const bar = document.createElement("div");
  bar.className = "sr-progress";
  document.body.append(bar);
  window.addEventListener("resize", fitTop);
  // หน้าที่มีข้อมูลรอบันทึก (beforeunload) → ถามก่อนเปลี่ยนหน้า
  const canLeave = async (win) => {
    let busy = false;
    try { const ev = new Event("beforeunload", { cancelable: true }); win.dispatchEvent(ev); busy = ev.defaultPrevented; } catch { /* */ }
    return !busy || confirmBox("ออกจากหน้านี้?", "ยังมีข้อมูลที่กำลังบันทึกหรือยังไม่ได้บันทึก ถ้าออกตอนนี้ข้อมูลนั้นอาจหาย", "ออกจากหน้า", true);
  };
  const reveal = (f) => {
    if (pending !== f) return;
    pending = null;
    bar.classList.remove("run");
    const old = frame;
    frame = f;
    f.classList.remove("loading");
    if (f.dataset.dir === "0" && !matchMedia("(prefers-reduced-motion: reduce)").matches) {
      // สลับภาค/บทบาท/ปี: เนื้อหาใหม่ค่อยๆ ปรากฏแทนของเดิม (ไม่เลื่อน)
      f.classList.add("enter-fade");
      const done = () => { f.classList.remove("enter-fade"); old?.remove(); };
      f.addEventListener("animationend", done, { once: true });
      setTimeout(done, 400);
    } else if (f.dataset.dir && !matchMedia("(prefers-reduced-motion: reduce)").matches) {
      f.classList.add(f.dataset.dir === "-1" ? "enter-back" : "enter");
      const done = () => { f.classList.remove("enter", "enter-back"); old?.remove(); };
      f.addEventListener("animationend", done, { once: true });
      setTimeout(done, 400);
    } else if (old) old.remove();
  };
  // รอให้หน้าใหม่แสดงเนื้อหา (#main ไม่ซ่อน) ก่อนสลับ ไม่เกิน 1.5 วินาที
  const revealWhenReady = (f) => {
    const t0 = performance.now();
    const tick = () => {
      if (pending !== f) return;
      let ready = false;
      try { const m = f.contentDocument?.getElementById("main"); ready = !m || !m.hidden; } catch { ready = true; }
      if (ready || performance.now() - t0 > 1500) reveal(f); else requestAnimationFrame(tick);
    };
    tick();
  };
  async function go(href, { push = true, dir, force = false, skipCheck = false } = {}) {
    const u = new URL(href, location.href);
    if (u.origin !== location.origin) { location.href = u.href; return; }
    const cur = frame ? frame.contentWindow : window;
    if (!force && !pending && key(u) === key(cur.location)) { // หน้าเดิม เปลี่ยนแค่แท็บ (#)
      if (u.hash !== cur.location.hash) cur.location.hash = u.hash;
      return;
    }
    if (!skipCheck && frame && !pending && !(await canLeave(frame.contentWindow))) {
      if (!push) history.pushState(null, "", frame.contentWindow.location.href);
      return;
    }
    if (pending) pending.remove();
    fitTop();
    const f = document.createElement("iframe");
    f.className = "sr-frame loading";
    f.title = "เนื้อหา";
    f.src = u.href;
    f.dataset.dir = String(dir ?? (push ? dirFor(u) : -1));
    pending = f;
    bar.classList.remove("run"); void bar.offsetWidth; bar.classList.add("run");
    f.addEventListener("load", () => setTimeout(() => reveal(f), 1500), { once: true });
    document.body.append(f);
    document.body.classList.add("framed");
    if (push) history.pushState(null, "", u.href); else history.replaceState(null, "", u.href);
    redrawMenu();
  }
  // หน้าใน iframe แจ้งมา (โหลดเสร็จ/เปลี่ยนแท็บ) → ตาม URL ชื่อหน้า เมนู และสีภาค
  function sync(win, { termPage }) {
    const f = [pending, frame].find((x) => x && x.contentWindow === win);
    if (!f) return;
    if (f === pending) revealWhenReady(f);
    else if (pending) return;
    try {
      if (win.location.href !== location.href) history.replaceState(null, "", win.location.href);
      document.title = win.document.title;
    } catch { /* */ }
    setTermMode(termPage);
    redrawMenu();
  }
  window.__srShell = { go, sync };
  window.addEventListener("popstate", () => go(location.href, { push: false }));
  const intercept = (e) => {
    if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    const a = e.target.closest("a[href]");
    if (!a || a.target || !a.matches(".nav-item, .brand")) return;
    e.preventDefault();
    go(a.href);
  };
  side.addEventListener("click", intercept);
  mbar.addEventListener("click", intercept);
  // ออกจากหน้าปัจจุบันได้ไหม (หน้าแรกที่ยังไม่อยู่ใน iframe ก็ตรวจด้วย)
  const leaveOk = () => (pending ? true : canLeave(frame ? frame.contentWindow : window));
  return { go, leaveOk };
}

// แท็บในหน้าที่ใช้ #hash (เมนูซ้ายลิงก์ตรงมาได้)
export function hashTab(allowed, fallback) {
  const h = location.hash.slice(1);
  return allowed.includes(h) ? h : fallback;
}

export async function logout() {
  await api("/api/auth/logout", { method: "POST" }).catch(() => {});
  // session เดียวกับ portal: ออกจากระบบที่นี่ = ออกจาก portal และทุกระบบ
  topLoc().href = "https://system.banpadengschool.ac.th/logout.html";
}

// กล่องยืนยัน/ฟอร์ม
export function dialog({ title, body, okText = "บันทึก", okClass = "primary", cancelText = "ยกเลิก", wide = false, onOpen }) {
  return new Promise((resolve) => {
    const d = document.createElement("dialog");
    if (wide) d.style.width = "min(900px, calc(100% - 24px))";
    d.innerHTML = `<form method="dialog">
      <div class="dlg-head"><h2>${esc(title)}</h2><button class="x" value="cancel" aria-label="ปิด" formnovalidate>×</button></div>
      <div class="dlg-body">${body}</div>
      <div class="dlg-foot">${cancelText ? `<button class="btn" value="cancel" formnovalidate>${esc(cancelText)}</button>` : ""}${okText ? `<button class="btn ${okClass}" value="ok">${esc(okText)}</button>` : ""}</div>
    </form>`;
    document.body.appendChild(d);
    const form = d.querySelector("form");
    let result = null;
    form.addEventListener("submit", (e) => {
      if (e.submitter?.value === "ok") {
        const data = Object.fromEntries(new FormData(form));
        result = { ok: true, data, el: d };
      }
    });
    d.addEventListener("close", () => { resolve(result || { ok: false }); d.remove(); });
    onOpen?.(d);
    d.showModal();
  });
}

export function confirmBox(title, message, okText = "ยืนยัน", danger = false) {
  return dialog({ title, body: `<p>${message}</p>`, okText, okClass: danger ? "danger" : "primary" }).then((r) => r.ok);
}

// แสดงตัวเลขโดยไม่ปัดเศษ: ทศนิยมที่เกิน digits ตำแหน่งถูกตัดทิ้ง (คะแนนในระบบมีไม่เกิน 4 ตำแหน่ง จึงแสดงครบตามจริง)
export function fmt(n, digits = 4) {
  if (n == null || n === "" || !Number.isFinite(Number(n))) return "–";
  const k = 10 ** digits, v = Math.trunc(Number((Number(n) * k).toPrecision(12))) / k;
  return String(Number(v.toPrecision(12)));
}

export function debounce(fn, ms) {
  let t;
  return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); };
}

export const room = (g, r) => `${g}/${r}`;

// ---------- คำอธิบายลอย (tooltip): ใส่ data-tip="ข้อความ" ที่องค์ประกอบใดก็ได้ ----------
// เมาส์ชี้ / โฟกัสด้วยคีย์บอร์ด = แสดง · แตะบนมือถือ = แสดง/ซ่อน · Esc = ซ่อน
let tipEl, tipFor = null, tipAt = 0;
function showTip(target) {
  tipEl ||= Object.assign(document.body.appendChild(document.createElement("div")), { className: "tip-pop", role: "tooltip", id: "tipPop" });
  tipEl.textContent = target.dataset.tip;
  tipEl.hidden = false;
  if (tipFor !== target) tipAt = Date.now();
  tipFor = target;
  target.setAttribute("aria-describedby", "tipPop");
  const r = target.getBoundingClientRect(), w = Math.min(320, window.innerWidth - 16);
  tipEl.style.maxWidth = `${w}px`;
  const tw = tipEl.offsetWidth, th = tipEl.offsetHeight;
  const left = Math.max(8, Math.min(window.innerWidth - tw - 8, r.left + r.width / 2 - tw / 2));
  const below = r.bottom + 8 + th < window.innerHeight;
  tipEl.style.left = `${left + window.scrollX}px`;
  tipEl.style.top = `${(below ? r.bottom + 8 : r.top - th - 8) + window.scrollY}px`;
}
function hideTip() { if (tipEl) tipEl.hidden = true; tipFor?.removeAttribute("aria-describedby"); tipFor = null; }
// เมาส์เท่านั้น (บนจอสัมผัสใช้การแตะแทน เพราะเบราว์เซอร์มือถือจำลอง mouseover ที่ทำให้คำอธิบายปิดเอง)
document.addEventListener("pointerover", (e) => {
  if (e.pointerType !== "mouse") return;
  const t = e.target.closest?.("[data-tip]");
  if (t && t !== tipFor) showTip(t); else if (!t && tipFor) hideTip();
});
document.addEventListener("focusin", (e) => { const t = e.target.closest?.("[data-tip]"); if (t) showTip(t); });
document.addEventListener("focusout", (e) => { if (e.target.closest?.("[data-tip]")) hideTip(); });
document.addEventListener("click", (e) => {
  const t = e.target.closest?.(".tip-btn[data-tip]");
  if (t) { e.preventDefault(); tipFor === t && !tipEl?.hidden && Date.now() - tipAt > 500 ? hideTip() : showTip(t); } // แตะบนมือถือ: mouseover เปิดให้แล้ว ไม่ต้องปิดทันที
  else if (tipFor && !e.target.closest?.("[data-tip]")) hideTip();
});
document.addEventListener("keydown", (e) => { if (e.key === "Escape") hideTip(); });
// เลื่อนหน้าจอ/ตาราง: ย้ายคำอธิบายตามหัวคอลัมน์ (ซ่อนเมื่อหัวคอลัมน์หลุดจอ)
window.addEventListener("scroll", () => {
  if (!tipFor || tipEl?.hidden) return;
  const r = tipFor.getBoundingClientRect();
  if (!tipFor.isConnected || r.bottom < 0 || r.top > window.innerHeight || r.right < 0 || r.left > window.innerWidth) hideTip();
  else showTip(tipFor);
}, { passive: true, capture: true });

// ข้อมูลครูประจำชั้นหลังปิดการกรอก: ดูได้อย่างเดียว + ปุ่มส่งคำขอแก้ไขถึงฝ่ายวัดผล
// state = { open, why: 'open'|'admin'|'grant'|'closed', grant_until, pending } จาก API (edit)
// container = ส่วนที่มีช่องกรอก (ระบบปิดช่องกรอกให้เองทุกครั้งที่วาดใหม่) · requestPath = POST ส่งคำขอ (คืน { edit })
export function editGate(container, state, requestPath) {
  const banner = document.createElement("div");
  container.before(banner);
  let st = state;
  const INPUTS = "td input, td select, .level-select, .cm-field textarea, .num-in";
  const lock = () => {
    if (!st || st.open) return;
    for (const el of container.querySelectorAll(INPUTS)) if (!el.disabled) { el.disabled = true; el.title = st.why === "viewer" ? "ผู้บริหารดูได้อย่างเดียว" : "ปิดการกรอกแล้ว — ส่งคำขอแก้ไขถึงฝ่ายวัดผลก่อน"; }
  };
  const draw = () => {
    banner.hidden = !st || (st.open && st.why !== "grant");
    if (banner.hidden) { banner.innerHTML = ""; return; }
    if (st.open) { banner.className = "note ok"; banner.textContent = `ฝ่ายวัดผลอนุมัติคำขอแก้ไขแล้ว แก้ได้ถึง ${thaiTime(st.grant_until)}`; return; }
    banner.className = "note warn";
    if (st.why === "viewer") { banner.textContent = "ดูและตรวจสอบได้อย่างเดียว — ผู้บริหารแก้ข้อมูลไม่ได้"; return; }
    banner.innerHTML = st.pending
      ? `ปิดการกรอกแล้ว ดูได้อย่างเดียว · ส่งคำขอแก้ไขแล้ว (${esc(thaiTime(st.pending.requested_at))}) รอฝ่ายวัดผลอนุมัติ`
      : `ปิดการกรอกแล้ว ดูได้อย่างเดียว — ถ้าต้องแก้ ให้ส่งคำขอถึงฝ่ายวัดผล <button class="btn small" data-req>ขอแก้ไข</button>`;
    banner.querySelector("[data-req]")?.addEventListener("click", ask);
  };
  async function ask() {
    const r = await dialog({ title: "ขอแก้ไขข้อมูล", okText: "ส่งคำขอ",
      body: `<p class="muted" style="margin-top:0">ฝ่ายวัดผลจะเห็นคำขอนี้ เมื่ออนุมัติแล้วจะแก้ได้ชั่วคราว</p>
        <label class="field">ต้องการแก้อะไร เพราะอะไร<textarea name="reason" required minlength="3" maxlength="500"></textarea></label>` });
    if (!r.ok) return;
    try { st = (await api(requestPath, { method: "POST", body: { reason: r.data.reason } })).edit; draw(); toast("ส่งคำขอแล้ว รอฝ่ายวัดผลอนุมัติ"); }
    catch (err) { showError(err); }
  }
  if (typeof MutationObserver !== "undefined") new MutationObserver(lock).observe(container, { childList: true, subtree: true });
  draw(); lock();
  return { update(s, path) { st = s; if (path) requestPath = path; draw(); lock(); }, get open() { return !st || st.open; } };
}

// เวลาจากฐานข้อมูล (SQLite datetime('now') เป็น UTC) → เวลาไทย เช่น "8 ต.ค. 69 04:25"
export function thaiTime(s, withTime = true) {
  if (!s) return "";
  const str = String(s).replace(" ", "T");
  const d = new Date(/[zZ]|[+-]\d\d:?\d\d$/.test(str) || str.length <= 10 ? str : `${str}Z`);
  if (Number.isNaN(d.getTime())) return String(s);
  return d.toLocaleString("th-TH", { timeZone: "Asia/Bangkok", day: "numeric", month: "short", year: "2-digit", ...(withTime && str.length > 10 ? { hour: "2-digit", minute: "2-digit" } : {}) });
}
