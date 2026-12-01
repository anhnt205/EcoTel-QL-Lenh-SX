// Báo cáo "Năng suất ca xe – sản lượng các PXVT" lấy từ Google Sheet (tab TỔNG HỢP) để hiện trên Tổng quan.
//
// Cách lấy: tải bản CSV công khai của tab (link "Bất kỳ ai có đường liên kết" có quyền xem) — KHÔNG cần khoá/token nào,
// nên không có bí mật nào trong code hay cấu hình. Nếu sau này sheet bị đóng chia sẻ, API trả lỗi rõ ràng (không treo).
// Cấu hình (tuỳ chọn, đều không phải bí mật): SHEET_REPORT_ID, SHEET_REPORT_GID, SHEET_REPORT_TTL_SECONDS.
//
// Bộ nhớ đệm trong tiến trình: dữ liệu mới nhất được giữ TTL giây (mặc định 150s < chu kỳ 3 phút của giao diện nên mỗi lần
// giao diện hỏi lại đều nhận số mới), mọi người dùng cùng dùng một lần tải — không tải Google lặp lại theo số người xem.
// Nút "Đồng bộ" gọi get({ force: true }) bỏ qua bộ đệm (có giới hạn tần suất để không bị lạm dụng).

const DEFAULT_SHEET_ID = "1pP3Qmsac-8qjB5ICySvqtLIKQjuoTn9t2Jl0_wDvRx0";
const DEFAULT_GID = "752143621"; // tab "TỔNG HỢP"
const FETCH_TIMEOUT_MS = 15000;
const MAX_CSV_CHARS = 2 * 1024 * 1024;

// Vị trí cột (0-based) của tab TỔNG HỢP -> khoá trả về cho giao diện. Chỉ sửa ở đây nếu sheet đổi cột.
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
    throw new Error('Bố cục tab "TỔNG HỢP" đã thay đổi (không thấy hàng tiêu đề "TT").');
  }

  let title = "";
  for (const r of grid.slice(0, headerAt)) {
    const hit = r.map(clean).find((c) => /BÁO CÁO/i.test(c));
    if (hit) { title = hit; break; }
  }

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
    throw new Error('Không đọc được dòng đơn vị nào trong tab "TỔNG HỢP".');
  }
  return { title, rows };
}

function createSheetReportService({
  fetchImpl = (...args) => fetch(...args),
  now = () => Date.now(),
  sheetId = process.env.SHEET_REPORT_ID || DEFAULT_SHEET_ID,
  gid = process.env.SHEET_REPORT_GID || DEFAULT_GID,
  ttlMs = (Number(process.env.SHEET_REPORT_TTL_SECONDS) > 0 ? Number(process.env.SHEET_REPORT_TTL_SECONDS) : 150) * 1000,
  minSyncIntervalMs = 5000,
} = {}) {
  const csvUrl = `https://docs.google.com/spreadsheets/d/${encodeURIComponent(sheetId)}/export?format=csv&gid=${encodeURIComponent(gid)}`;
  const sheetUrl = `https://docs.google.com/spreadsheets/d/${encodeURIComponent(sheetId)}/edit#gid=${encodeURIComponent(gid)}`;
  let cache = null; // { title, rows, fetchedAtMs }
  let inflight = null;

  async function download() {
    const res = await fetchImpl(csvUrl, {
      redirect: "follow",
      headers: { Accept: "text/csv" },
      signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
    });
    if (!res.ok) throw new Error(`Google Sheet trả lỗi ${res.status}.`);
    const type = String(res.headers.get("content-type") || "");
    if (!/csv|text\/plain/i.test(type)) {
      throw new Error('Google Sheet không cho đọc công khai — hãy chia sẻ "Bất kỳ ai có đường liên kết" (chỉ xem).');
    }
    const text = await res.text();
    if (text.length > MAX_CSV_CHARS) throw new Error("Dữ liệu Google Sheet quá lớn.");
    return { ...parseReport(text), fetchedAtMs: now() };
  }

  const view = (extra = {}) => ({
    title: cache.title,
    rows: cache.rows,
    fetchedAt: new Date(cache.fetchedAtMs).toISOString(),
    ttlSeconds: Math.round(ttlMs / 1000),
    sheetUrl,
    stale: false,
    error: null,
    ...extra,
  });

  /** force=true: bỏ qua bộ đệm (nút Đồng bộ). Lỗi tải mà còn dữ liệu cũ -> trả dữ liệu cũ kèm `stale`/`error`. */
  async function get({ force = false } = {}) {
    const age = cache ? now() - cache.fetchedAtMs : Infinity;
    if (cache && !force && age < ttlMs) return view();
    if (cache && force && age < minSyncIntervalMs) return view({ throttled: true });
    if (!inflight) {
      inflight = download()
        .then((fresh) => { cache = fresh; })
        .finally(() => { inflight = null; });
    }
    try {
      await inflight;
      return view();
    } catch (err) {
      if (cache) return view({ stale: true, error: err.message });
      throw err;
    }
  }

  return { get, csvUrl, sheetUrl };
}

module.exports = { createSheetReportService, parseCsv, parseVnNumber, parseReport };
