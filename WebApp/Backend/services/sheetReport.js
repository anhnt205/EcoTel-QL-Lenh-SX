// Báo cáo "Năng suất ca xe – sản lượng các PXVT" lấy từ Google Sheet để hiện trên Tổng quan:
//   - tab TỔNG HỢP = tháng đang chạy (lũy kế đến thời điểm báo cáo);
//   - các tab "THÁNG n" = các tháng đã chốt (cùng bố cục) -> màn "Tổng hợp các tháng" (so sánh + cộng dồn).
//
// Cách lấy: tải bản CSV công khai của tab (link "Bất kỳ ai có đường liên kết" có quyền xem) — KHÔNG cần khoá/token nào,
// nên không có bí mật nào trong code hay cấu hình. Nếu sau này sheet bị đóng chia sẻ, API trả lỗi rõ ràng (không treo).
// Danh sách tab được TỰ DÒ từ trang xem công khai của sheet (nên tab "THÁNG 12"... thêm sau tự có mặt); dò lỗi thì dùng
// danh sách đã dò lần trước hoặc danh sách mặc định bên dưới.
// Cấu hình (tuỳ chọn, đều không phải bí mật): SHEET_REPORT_ID, SHEET_REPORT_GID (tab tháng đang chạy),
// SHEET_REPORT_TTL_SECONDS, SHEET_REPORT_MONTH_TTL_SECONDS.
//
// Bộ nhớ đệm trong tiến trình: tháng đang chạy giữ TTL giây (mặc định 150s < chu kỳ 3 phút của giao diện nên mỗi lần
// giao diện hỏi lại đều nhận số mới); các tháng đã chốt hiếm đổi nên giữ lâu hơn (mặc định 10 phút). Mọi người dùng cùng
// dùng một lần tải — không tải Google lặp lại theo số người xem. Nút "Đồng bộ" gọi get({ force: true }) bỏ qua bộ đệm
// (có giới hạn tần suất để không bị lạm dụng).

const DEFAULT_SHEET_ID = "1pP3Qmsac-8qjB5ICySvqtLIKQjuoTn9t2Jl0_wDvRx0";
const DEFAULT_GID = "752143621"; // tab "TỔNG HỢP" = tháng đang chạy
// Dùng khi chưa dò được danh sách tab (tab THÁNG 10 / 9 / 8 đã có lúc viết)
const FALLBACK_MONTH_TABS = [
  { name: "THÁNG 10", gid: "1463428103" },
  { name: "THÁNG 9", gid: "23528183" },
  { name: "THÁNG 8", gid: "543858999" },
];
const FETCH_TIMEOUT_MS = 15000;
const MAX_CSV_CHARS = 2 * 1024 * 1024;
const TAB_LIST_TTL_MS = 60 * 60 * 1000;

// Vị trí cột (0-based) của các tab (cùng bố cục) -> khoá trả về cho giao diện. Chỉ sửa ở đây nếu sheet đổi cột.
const TEXT_COLUMNS = { tt: 0, name: 1, cls: 3, note: 23, survey: 24 };
const NUMBER_COLUMNS = {
  staff: 2,
  caPlan: 4, caAct: 5, caPct: 6,
  planCoal: 7, planSoil: 8, planTotal: 9,
  actCoal: 10, actSoil: 11, actTotal: 12, outPct: 13,
  prodNorm: 14, prodAct: 15, prodPct: 16,
  distPlan: 17, distAct: 18,
  fuelNorm: 19, fuelAct: 20, fuelDiff: 21, fuelRate: 22,
  fuelRateNorm: 25, fuelDiffPct: 26,
};

/** Tách CSV (RFC 4180): có trích dẫn "…", dấu phẩy và xuống dòng trong ô. */
function parseCsv(text) {
  const rows = [];
  let row = [];
  let cell = "";
  let quoted = false;
  const src = String(text || "").replace(/^﻿/, "");
  for (let i = 0; i < src.length; i++) {
    const ch = src[i];
    if (quoted) {
      if (ch === '"') {
        if (src[i + 1] === '"') { cell += '"'; i++; } else quoted = false;
      } else cell += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === ",") { row.push(cell); cell = ""; }
    else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && src[i + 1] === "\n") i++;
      row.push(cell); cell = "";
      rows.push(row); row = [];
    } else cell += ch;
  }
  if (cell !== "" || row.length) { row.push(cell); rows.push(row); }
  return rows;
}

/** Số theo kiểu Việt Nam của sheet: "1.234.567" -> 1234567, "88,3" -> 88.3, "-" hoặc trống -> null. */
function parseVnNumber(raw) {
  const t = String(raw ?? "").replace(/\s+/g, "").replace(/%$/, "");
  if (!t || t === "-" || !/^-?[\d.]*(,\d+)?$/.test(t) || !/\d/.test(t)) return null;
  const n = Number(t.replace(/\./g, "").replace(",", "."));
  return Number.isFinite(n) ? n : null;
}

const clean = (v) => String(v ?? "").replace(/\s+/g, " ").trim();

/** Chuyển bảng CSV thô thành báo cáo có cấu trúc; ném lỗi nếu bố cục sheet không còn đúng. */
function parseReport(csvText) {
  const grid = parseCsv(csvText);
  const headerAt = grid.findIndex((r) => clean(r[0]) === "TT");
  const indexAt = grid.findIndex((r, i) => i > headerAt && clean(r[0]) === "a");
  if (headerAt < 0 || indexAt < 0) {
    throw new Error('Bố cục tab đã thay đổi (không thấy hàng tiêu đề "TT").');
  }

  // Khối tiêu đề phía trên bảng, giữ đúng như sheet: đơn vị (trái), quốc hiệu - tiêu ngữ (phải), tên báo cáo (giữa) và
  // dòng phụ "(Lũy kế thực hiện      ngày)" (giữ nguyên khoảng trống để điền ngày).
  let title = "";
  let subtitle = "";
  const left = [];
  const right = [];
  grid.slice(0, headerAt).forEach((r) => {
    r.forEach((raw, col) => {
      const text = clean(raw);
      if (!text) return;
      if (/BÁO CÁO/i.test(text)) { if (!title) title = text; }
      else if (/^\(.*\)$/.test(String(raw).trim())) { if (!subtitle) subtitle = String(raw).trim(); }
      else if (col <= 6) left.push(text);
      else if (col >= 12) right.push(text);
    });
  });
  const header = { left, right, title, subtitle };

  const rows = [];
  for (const r of grid.slice(indexAt + 1)) {
    const tt = clean(r[TEXT_COLUMNS.tt]);
    const name = clean(r[TEXT_COLUMNS.name]);
    if (!tt && !name) {
      if (rows.length) break; // hết vùng dữ liệu
      continue;
    }
    const level = /^tổng$/i.test(name) && !tt ? "total" : /^[IVXL]+$/.test(tt) ? "group" : /^\d+$/.test(tt) ? "item" : null;
    if (!level) continue;
    const out = { level };
    for (const [key, col] of Object.entries(TEXT_COLUMNS)) out[key] = clean(r[col]);
    for (const [key, col] of Object.entries(NUMBER_COLUMNS)) out[key] = parseVnNumber(r[col]);
    rows.push(out);
  }
  if (!rows.some((r) => r.level === "group")) {
    throw new Error("Không đọc được dòng đơn vị nào trong tab.");
  }
  return { title, header, rows };
}

/** "BÁO CÁO … THÁNG 11 NĂM 2026" -> { year: 2026, month: 11 }; không thấy -> null. */
function monthFromTitle(title) {
  const m = /TH[ÁA]NG\s*(\d{1,2})\s*N[ĂA]M\s*(\d{4})/i.exec(String(title || ""));
  if (!m) return null;
  const month = Number(m[1]);
  const year = Number(m[2]);
  return month >= 1 && month <= 12 ? { year, month } : null;
}

/** Danh sách tab { name, gid } từ trang xem công khai của sheet (…/htmlview). Không đọc được -> []. */
function parseTabList(html) {
  const out = [];
  const re = /items\.push\(\{name:\s*"((?:[^"\\]|\\.)*)",\s*pageUrl:\s*"[^"]*?gid=(\d+)/g;
  let m;
  while ((m = re.exec(String(html || "")))) {
    let name = m[1];
    try { name = JSON.parse(`"${m[1]}"`); } catch (_) { /* giữ nguyên */ }
    out.push({ name: clean(name), gid: m[2] });
  }
  return out;
}

/** Tab "THÁNG n" (tháng đã chốt) trong danh sách tab. */
const isMonthTab = (name) => /^TH[ÁA]NG\s*\d{1,2}$/i.test(clean(name));

function createSheetReportService({
  fetchImpl = (...args) => fetch(...args),
  now = () => Date.now(),
  sheetId = process.env.SHEET_REPORT_ID || DEFAULT_SHEET_ID,
  gid = process.env.SHEET_REPORT_GID || DEFAULT_GID,
  ttlMs = (Number(process.env.SHEET_REPORT_TTL_SECONDS) > 0 ? Number(process.env.SHEET_REPORT_TTL_SECONDS) : 150) * 1000,
  monthTtlMs = (Number(process.env.SHEET_REPORT_MONTH_TTL_SECONDS) > 0 ? Number(process.env.SHEET_REPORT_MONTH_TTL_SECONDS) : 600) * 1000,
  minSyncIntervalMs = 5000,
  includeMonths = true,
} = {}) {
  const base = `https://docs.google.com/spreadsheets/d/${encodeURIComponent(sheetId)}`;
  const csvUrlOf = (g) => `${base}/export?format=csv&gid=${encodeURIComponent(g)}`;
  const csvUrl = csvUrlOf(gid);
  const sheetUrl = `${base}/edit#gid=${encodeURIComponent(gid)}`;
  let current = null; // { title, rows, fetchedAtMs }
  const monthTabs = new Map(); // gid -> { name, gid, title, rows, fetchedAtMs }
  let tabList = null; // { tabs, atMs }
  let monthErrors = [];
  let inflight = null;

  const fetchText = async (url, expect) => {
    const res = await fetchImpl(url, {
      redirect: "follow",
      headers: { Accept: expect === "csv" ? "text/csv" : "text/html" },
      signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
    });
    if (!res.ok) throw new Error(`Google Sheet trả lỗi ${res.status}.`);
    const type = String(res.headers.get("content-type") || "");
    if (expect === "csv" && !/csv|text\/plain/i.test(type)) {
      throw new Error('Google Sheet không cho đọc công khai — hãy chia sẻ "Bất kỳ ai có đường liên kết" (chỉ xem).');
    }
    const text = await res.text();
    if (text.length > MAX_CSV_CHARS) throw new Error("Dữ liệu Google Sheet quá lớn.");
    return text;
  };

  const loadTab = async (g) => ({ ...parseReport(await fetchText(csvUrlOf(g), "csv")), fetchedAtMs: now() });

  /** Danh sách tab THÁNG n: dò từ trang công khai (cache 1 giờ), lỗi thì dùng lần dò trước / danh sách mặc định. */
  const discoverMonthTabs = async (force) => {
    if (tabList && !force && now() - tabList.atMs < TAB_LIST_TTL_MS) return tabList.tabs;
    let tabs = null;
    try {
      const found = parseTabList(await fetchText(`${base}/htmlview`, "html")).filter((t) => isMonthTab(t.name));
      if (found.length) tabs = found;
    } catch (_) { /* dùng dự phòng */ }
    tabs = tabs || (tabList && tabList.tabs) || FALLBACK_MONTH_TABS;
    tabList = { tabs, atMs: now() };
    return tabs;
  };

  async function refresh(force) {
    const age = current ? now() - current.fetchedAtMs : Infinity;
    if (!current || force || age >= ttlMs) current = await loadTab(gid); // tháng đang chạy: bắt buộc (lỗi -> ném ra)
    if (!includeMonths) return;
    let tabs;
    try { tabs = await discoverMonthTabs(force); } catch (_) { tabs = FALLBACK_MONTH_TABS; }
    const errors = [];
    await Promise.all(tabs.map(async (t) => {
      const have = monthTabs.get(t.gid);
      if (have && !force && now() - have.fetchedAtMs < monthTtlMs) return;
      try {
        monthTabs.set(t.gid, { ...t, ...(await loadTab(t.gid)) });
      } catch (err) {
        errors.push({ name: t.name, message: err.message }); // tab lỗi: giữ bản cũ (nếu có), không làm hỏng cả báo cáo
      }
    }));
    monthErrors = errors;
  }

  /** Các tháng (mới nhất trước): tab TỔNG HỢP là tháng đang chạy; tab THÁNG n trùng tháng đó bị bỏ. */
  const monthsView = () => {
    const out = [];
    const seen = new Set();
    const add = (name, g, tab, isCurrent) => {
      const ym = monthFromTitle(tab.title);
      if (!ym) return;
      const key = `${ym.year}-${String(ym.month).padStart(2, "0")}`;
      if (seen.has(key)) return;
      seen.add(key);
      out.push({ key, year: ym.year, month: ym.month, label: `Tháng ${ym.month}/${ym.year}`, name, gid: g, title: tab.title, header: tab.header, rows: tab.rows, current: isCurrent });
    };
    if (current) add("TỔNG HỢP", gid, current, true);
    for (const t of monthTabs.values()) add(t.name, t.gid, t, false);
    return out.sort((a, b) => (a.key < b.key ? 1 : -1));
  };

  const view = (extra = {}) => ({
    title: current.title,
    header: current.header,
    rows: current.rows,
    months: includeMonths ? monthsView() : [],
    monthErrors: includeMonths ? monthErrors : [],
    fetchedAt: new Date(current.fetchedAtMs).toISOString(),
    ttlSeconds: Math.round(ttlMs / 1000),
    sheetUrl,
    stale: false,
    error: null,
    ...extra,
  });

  /** force=true: bỏ qua bộ đệm (nút Đồng bộ). Lỗi tải mà còn dữ liệu cũ -> trả dữ liệu cũ kèm `stale`/`error`. */
  async function get({ force = false } = {}) {
    const age = current ? now() - current.fetchedAtMs : Infinity;
    const monthsFresh = !includeMonths || (monthTabs.size > 0 && [...monthTabs.values()].every((t) => now() - t.fetchedAtMs < monthTtlMs));
    if (current && !force && age < ttlMs && monthsFresh) return view();
    if (current && force && age < minSyncIntervalMs) return view({ throttled: true });
    if (!inflight) {
      inflight = refresh(force).finally(() => { inflight = null; });
    }
    try {
      await inflight;
      return view();
    } catch (err) {
      if (current) return view({ stale: true, error: err.message });
      throw err;
    }
  }

  return { get, csvUrl, sheetUrl };
}

module.exports = { createSheetReportService, parseCsv, parseVnNumber, parseReport, parseTabList, monthFromTitle, isMonthTab };
