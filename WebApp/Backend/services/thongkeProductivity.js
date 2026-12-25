// Số liệu THỰC HIỆN theo (đơn vị × loại xe) lấy từ phần mềm Thống kê (báo cáo "Quyết toán nhiên liệu":
// GET {TK_API_BASE_URL}/api/production/fuel-settlement?year&month) để màn "Năng suất ca xe PXVT" ở Tổng quan
// (1) hiển thị số của Thống kê thay cho Google Sheet và (2) so sánh lệch giữa hai nguồn. CHỈ ĐỌC, không ghi gì.
//
// Mỗi dòng Thống kê trả về: Tkm đất, Tkm than, Ca xe (số bộ ngày×ca×xe khác nhau) của một (đơn vị, loại xe, phân loại).
// Việc ghép dòng Thống kê với dòng của sheet (PXVT1 ↔ VT1, "CAT773E"+"C" ↔ CAT773E_C…) làm ở giao diện
// (productivityThongke.ts) để người dùng thấy cả dòng không ghép được; ở đây chỉ chuẩn hoá số liệu.
//
// Cấu hình: TK_API_BASE_URL (ví dụ http://tk-backend:8088). Token Thống kê do chính người đang xem ký (cùng cách đăng nhập
// một lần của khung Thống kê), nên Thống kê vẫn tự kiểm quyền xem của người đó.
const axios = require("axios");

const MAX_MONTHS = 12;
const TIMEOUT_MS = 30000;
const CONCURRENCY = 3;

/**
 * Gốc API của Thống kê. Chấp nhận cả hai cách nhập: gốc máy chủ (http://tk:8088 → thêm /api) và gốc API đã có /api ở cuối
 * (http://host:6883/tk-api/api — địa chỉ trang sinh token của Thống kê ghi).
 */
function apiRoot(baseUrl) {
  const b = String(baseUrl || "").trim().replace(/\/+$/, "");
  return /\/api$/i.test(b) ? b : `${b}/api`;
}

/** "2026-12,2026-11" -> [{ key, year, month }] (bỏ trùng, tối đa MAX_MONTHS). Ném Error nếu sai định dạng. */
function parseMonthKeys(raw) {
  const parts = String(raw || "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
  if (parts.length === 0) throw new Error("Thiếu tham số months (dạng 2026-12,2026-11)");
  const out = [];
  for (const key of parts) {
    const m = /^(\d{4})-(0[1-9]|1[0-2])$/.exec(key);
    if (!m) throw new Error(`Tháng không hợp lệ: ${key}`);
    if (!out.some((o) => o.key === key)) out.push({ key, year: Number(m[1]), month: Number(m[2]) });
  }
  if (out.length > MAX_MONTHS) throw new Error(`Tối đa ${MAX_MONTHS} tháng mỗi lần`);
  return out;
}

const num = (v) => {
  const n = Number(v);
  return Number.isFinite(n) ? n : 0;
};
const str = (v) => (v === undefined || v === null ? "" : String(v).trim());

/** Phần `data` của báo cáo Thống kê -> các dòng gọn (chỉ field giao diện cần). */
function normalizeReport(data) {
  const rows = Array.isArray(data?.rows) ? data.rows : [];
  return rows.map((r) => ({
    deptCode: str(r.deptCode),
    deptName: str(r.deptName),
    vehicleKey: str(r.vehicleKey),
    vehicleName: str(r.vehicleName),
    rankGroup: str(r.rankGroup),
    earthTkm: num(r.earthTkm),
    coalTkm: num(r.coalTkm),
    shiftVehicles: num(r.shiftVehicles),
  }));
}

/** Lấy báo cáo của từng tháng, tối đa CONCURRENCY yêu cầu song song. Trả [{ key, rows }] đúng thứ tự `months`. */
async function fetchMonths({ baseUrl, token, months, http = axios }) {
  if (!baseUrl) throw Object.assign(new Error("Chưa cấu hình liên thông Thống kê (TK_API_BASE_URL)"), { status: 503 });
  const url = `${apiRoot(baseUrl)}/production/fuel-settlement`;
  const out = new Array(months.length);
  let next = 0;
  const worker = async () => {
    while (next < months.length) {
      const i = next++;
      const { key, year, month } = months[i];
      try {
        const res = await http.get(url, { params: { year, month }, headers: { Authorization: `Bearer ${token}` }, timeout: TIMEOUT_MS });
        out[i] = { key, rows: normalizeReport(res.data?.data ?? res.data) };
      } catch (err) {
        const status = err.response?.status;
        const detail = err.response?.data?.message || err.message;
        if (status === 401 || status === 403) throw Object.assign(new Error(`Thống kê từ chối quyền xem báo cáo (${status}): ${detail}`), { status: 403 });
        throw Object.assign(new Error(`Không lấy được số liệu Thống kê tháng ${key}: ${detail}`), { status: 502 });
      }
    }
  };
  await Promise.all(Array.from({ length: Math.min(CONCURRENCY, months.length) }, worker));
  return out;
}

const normCode = (v) => str(v).toUpperCase();

/** Dòng Sản lượng nhanh Vận tải (mỗi chuyến một dòng) -> cộng theo mã xe. { MA_XE: { trips, m3, ton, tkm } } */
function aggregateByVehicle(rows) {
  const out = {};
  (Array.isArray(rows) ? rows : []).forEach((r) => {
    const code = normCode(r?.vehicleCode);
    if (!code) return;
    const o = out[code] || (out[code] = { trips: 0, m3: 0, ton: 0, tkm: 0 });
    o.trips += num(r.trips);
    o.m3 += num(r.m3);
    o.ton += num(r.ton);
    o.tkm += num(r.tkm);
  });
  Object.values(out).forEach((o) => {
    o.m3 = Math.round(o.m3 * 100) / 100;
    o.ton = Math.round(o.ton * 100) / 100;
    o.tkm = Math.round(o.tkm * 100) / 100;
  });
  return out;
}

/**
 * Sản lượng TỪNG XE của một ngày, lấy từ Thống kê (GET /api/transport-reports/quick-production — mỗi chuyến một dòng, đã tính m³/tấn/Tkm).
 * Dùng cho màn Digital Twin ở Tổng quan. CHỈ ĐỌC. Trả { MA_XE: { trips, m3, ton, tkm } } theo mã xe (viết hoa).
 */
async function fetchVehicleOutput({ baseUrl, token, date, http = axios }) {
  if (!baseUrl) throw Object.assign(new Error("Chưa cấu hình liên thông Thống kê (TK_API_BASE_URL)"), { status: 503 });
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(date || ""))) throw Object.assign(new Error("Ngày không hợp lệ"), { status: 400 });
  const url = `${apiRoot(baseUrl)}/transport-reports/quick-production`;
  try {
    const res = await http.get(url, { params: { fromDate: date, toDate: date }, headers: { Authorization: `Bearer ${token}` }, timeout: TIMEOUT_MS });
    return aggregateByVehicle((res.data?.data ?? res.data)?.rows);
  } catch (err) {
    const status = err.response?.status;
    const detail = err.response?.data?.message || err.message;
    if (status === 401 || status === 403) throw Object.assign(new Error(`Thống kê từ chối quyền xem sản lượng (${status}): ${detail}`), { status: 403 });
    throw Object.assign(new Error(`Không lấy được sản lượng xe từ Thống kê: ${detail}`), { status: 502 });
  }
}

module.exports = { parseMonthKeys, normalizeReport, fetchMonths, aggregateByVehicle, fetchVehicleOutput, apiRoot, MAX_MONTHS };
