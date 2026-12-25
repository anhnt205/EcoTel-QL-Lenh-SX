// Kết nối Điều phối → phần mềm Thống kê, nhập từ giao diện Hệ thống > Kết nối Thống kê (cùng mẫu với taiSanKetNoi.js).
// Luồng: bên Thống kê SINH token liên thông (chỉ đọc); admin Điều phối dán token + địa chỉ Thống kê vào màn này. Dùng cho
//  - Tổng quan > Năng suất PXVT: nút "Lấy từ Thống kê" / "So sánh" (GET /api/sheet-reports/productivity/thongke);
//  - Tổng quan > Digital Twin: sản lượng từng xe (GET /api/dispatch-board/twin-thongke).
//
// Lưu ở AppSetting key "thongKeConnection" = { baseUrl, tokenEnc, capNhatLuc }. Token được MÃ HOÁ (AES-256-GCM, khoá dẫn xuất từ JWT_SECRET
// của máy chủ) trước khi vào CSDL và KHÔNG BAO GIỜ trả ra giao diện / ghi log — màn chỉ biết "đã có token hay chưa".
// Ưu tiên: giá trị lưu từ giao diện > biến môi trường (TK_API_BASE_URL). Đổi JWT_SECRET thì token đã lưu không giải mã được → coi như chưa có token.
//
// layTruyCap(req): trả { baseUrl, token } để gọi Thống kê:
//  1) có địa chỉ + token đã lưu → dùng token đó (tài khoản dịch vụ, ai xem được Tổng quan đều dùng được);
//  2) chưa có token mà máy chủ có dịch vụ ký token theo người xem (services/tkToken.js + TK_AUTH_JWT_SECRET — bản có Thống kê chạy cùng hệ thống) → ký cho CHÍNH
//     người đang xem, Thống kê tự kiểm quyền (đúng hành vi trước đây);
//  3) còn lại → lỗi 503 "chưa cấu hình liên thông".

const crypto = require("crypto");
const axios = require("axios");
const { apiRoot } = require("./thongkeProductivity");

const KEY = "thongKeConnection";

const khoaMaHoa = () => {
  const bi = process.env.JWT_SECRET;
  if (!bi) {
    const e = new Error("Máy chủ chưa có JWT_SECRET nên không lưu token an toàn được");
    e.status = 500;
    throw e;
  }
  return crypto.createHash("sha256").update(`thongke-connection:${bi}`).digest();
};

function maHoa(token) {
  const iv = crypto.randomBytes(12);
  const c = crypto.createCipheriv("aes-256-gcm", khoaMaHoa(), iv);
  const enc = Buffer.concat([c.update(String(token), "utf8"), c.final()]);
  return [iv, c.getAuthTag(), enc].map((b) => b.toString("base64")).join(".");
}

function giaiMa(chuoi) {
  try {
    const [iv, tag, enc] = String(chuoi || "").split(".").map((s) => Buffer.from(s, "base64"));
    if (!iv || !tag || !enc) return "";
    const d = crypto.createDecipheriv("aes-256-gcm", khoaMaHoa(), iv);
    d.setAuthTag(tag);
    return Buffer.concat([d.update(enc), d.final()]).toString("utf8");
  } catch (_) {
    return "";
  }
}

/** Chỉ nhận http/https, bỏ dấu / cuối. Trả "" nếu rỗng, null nếu không hợp lệ. */
function chuanHoaUrl(u) {
  const s = String(u || "").trim();
  if (!s) return "";
  try {
    const url = new URL(s);
    if (url.protocol !== "http:" && url.protocol !== "https:") return null;
    return `${url.protocol}//${url.host}${url.pathname.replace(/\/+$/, "")}`;
  } catch (_) {
    return null;
  }
}

async function docDb() {
  const AppSetting = require("../models/AppSetting");
  const doc = await AppSetting.findOne({ key: KEY }).lean();
  return (doc && doc.value) || {};
}

/** Cấu hình hiệu lực (CÓ token — chỉ dùng trong máy chủ). */
async function layCauHinh() {
  const v = await docDb();
  return {
    baseUrl: v.baseUrl || process.env.TK_API_BASE_URL || "",
    token: v.tokenEnc ? giaiMa(v.tokenEnc) : "",
  };
}

/** Trạng thái cho giao diện (KHÔNG có token). */
async function trangThai() {
  const v = await docDb();
  const token = v.tokenEnc ? giaiMa(v.tokenEnc) : "";
  const c = await layCauHinh();
  let theoNguoiXem = false; // bản chạy cùng Thống kê: chưa dán token vẫn ký được token theo người xem
  try {
    require.resolve("./tkToken");
    theoNguoiXem = !!process.env.TK_AUTH_JWT_SECRET;
  } catch (_) {
    /* bản chưa có tkToken */
  }
  return {
    baseUrl: c.baseUrl,
    coToken: !!token,
    nguon: {
      baseUrl: v.baseUrl ? "giaoDien" : process.env.TK_API_BASE_URL ? "env" : "chuaCo",
      token: token ? "giaoDien" : "chuaCo",
    },
    theoNguoiXem,
    capNhatLuc: v.capNhatLuc || null,
  };
}

/** Lưu kết nối. Trường không gửi (undefined) giữ nguyên; token rỗng/không gửi = giữ token cũ; xoaToken=true để xoá. */
async function luu({ baseUrl, token, xoaToken }, userId) {
  const AppSetting = require("../models/AppSetting");
  const cu = await docDb();
  const moi = { ...cu };
  if (baseUrl !== undefined) {
    const u = chuanHoaUrl(baseUrl);
    if (u === null) {
      const e = new Error("Địa chỉ phải bắt đầu bằng http:// hoặc https://");
      e.status = 400;
      throw e;
    }
    moi.baseUrl = u;
  }
  if (xoaToken === true) delete moi.tokenEnc;
  else if (token !== undefined && String(token).trim()) {
    const t = String(token).trim();
    if (t.length < 8 || t.length > 2048 || /\s/.test(t)) {
      const e = new Error("Token không hợp lệ (8–2048 ký tự, không có khoảng trắng)");
      e.status = 400;
      throw e;
    }
    moi.tokenEnc = maHoa(t);
  }
  moi.capNhatLuc = new Date().toISOString();
  await AppSetting.findOneAndUpdate({ key: KEY }, { $set: { value: moi, updatedBy: userId } }, { upsert: true, new: true, setDefaultsOnInsert: true });
  return trangThai();
}

const loi = (status, message) => Object.assign(new Error(message), { status });

/** Địa chỉ + token để gọi Thống kê cho yêu cầu `req` (xem đầu file). */
async function layTruyCap(req) {
  const c = await layCauHinh();
  if (c.baseUrl && c.token) return { baseUrl: c.baseUrl, token: c.token };

  let tk = null;
  try {
    tk = require("./tkToken");
  } catch (_) {
    tk = null;
  }
  const secret = process.env.TK_AUTH_JWT_SECRET;
  if (tk && secret && c.baseUrl) {
    const { DEPARTMENT_ACCESS_POPULATE } = require("./permissions");
    const User = require("../models/User");
    const actor = (await User.findById(req.userId).populate(DEPARTMENT_ACCESS_POPULATE).populate("position")) || req.user;
    if (actor && actor.active === false) throw loi(403, "Tài khoản đang Tạm dừng — không được dùng phần mềm Thống kê.");
    if (actor && actor.role !== "admin" && actor.thongKeAccess !== true) {
      throw loi(403, "Tài khoản chưa được bật quyền dùng phần mềm Thống kê. Liên hệ quản trị.");
    }
    if (!tk.canAccessThongKe(actor)) throw loi(403, "Tài khoản không có quyền dùng phần mềm Thống kê");
    return { baseUrl: c.baseUrl, token: tk.signTkToken(actor, secret).token };
  }
  throw loi(503, "Chưa cấu hình liên thông Thống kê trên máy chủ này (Hệ thống > Kết nối Thống kê: nhập địa chỉ và token do Thống kê sinh)");
}

/** Thử kết nối bằng đúng địa chỉ + token đã lưu: gọi báo cáo của tháng hiện tại, chỉ báo số dòng (không ghi gì). */
async function thu({ http = axios } = {}) {
  const c = await layCauHinh();
  if (!c.baseUrl) throw loi(400, "Chưa có địa chỉ Thống kê");
  if (!c.token) throw loi(400, "Chưa có token — dán token do Thống kê sinh rồi lưu trước");
  const now = new Date();
  try {
    const res = await http.get(`${apiRoot(c.baseUrl)}/production/fuel-settlement`, {
      params: { year: now.getFullYear(), month: now.getMonth() + 1 },
      headers: { Authorization: `Bearer ${c.token}` },
      timeout: 20000,
    });
    const rows = (res.data?.data ?? res.data)?.rows;
    return { soDong: Array.isArray(rows) ? rows.length : 0 };
  } catch (err) {
    const st = err.response?.status;
    if (st === 401 || st === 403) throw loi(400, `Thống kê từ chối token (${st}) — kiểm tra lại token hoặc quyền của token`);
    throw loi(502, `Không gọi được Thống kê: ${err.response?.data?.message || err.message}`);
  }
}

// ---------------------------------------------------------------------------------------------------------------------------------------------
// SINH / THU HỒI token liên thông của Thống kê NGAY TẠI màn này (2026-12-26, chủ dự án: "Sinh token để ở đây không để ở danh mục" — token cấp cho
// Điều phối hoặc Tài sản lấy để kết nối). Chỉ bản Điều phối chạy CÙNG Thống kê (có tkToken + TK_AUTH_JWT_SECRET): Điều phối ký token theo
// CHÍNH admin đang đăng nhập rồi gọi API quản lý token của Thống kê (/system-settings/integration-tokens — Thống kê tự kiểm quyền users:a).
// Token rõ chỉ đi qua đúng phản hồi lúc sinh; không ghi log.

const DUONG_TOKEN = "/system-settings/integration-tokens";

async function goiQuanLyToken(req, { method = "get", path = "", data } = {}, { http = axios } = {}) {
  let tk = null;
  try {
    tk = require("./tkToken");
  } catch (_) {
    tk = null;
  }
  const secret = process.env.TK_AUTH_JWT_SECRET;
  const c = await layCauHinh();
  if (!tk || !secret) throw loi(503, "Máy chủ Điều phối này không chạy cùng Thống kê nên không sinh token tại đây được");
  if (!c.baseUrl) throw loi(400, "Chưa có địa chỉ API Thống kê — nhập địa chỉ rồi Lưu kết nối trước");
  const { DEPARTMENT_ACCESS_POPULATE } = require("./permissions");
  const User = require("../models/User");
  const actor = (await User.findById(req.userId).populate(DEPARTMENT_ACCESS_POPULATE).populate("position")) || req.user;
  if (!actor || actor.role !== "admin") throw loi(403, "Chỉ quản trị được sinh / thu hồi token Thống kê");
  const { token } = tk.signTkToken(actor, secret);
  try {
    const res = await http.request({
      method,
      url: `${apiRoot(c.baseUrl)}${DUONG_TOKEN}${path}`,
      data,
      headers: { Authorization: `Bearer ${token}` },
      timeout: 20000,
    });
    return res.data?.data ?? res.data;
  } catch (err) {
    const st = err.response?.status;
    const msg = err.response?.data?.message;
    if (st === 400 || st === 404) throw loi(st, msg || "Thống kê từ chối yêu cầu");
    if (st === 401 || st === 403) throw loi(502, `Thống kê từ chối quyền quản trị (${st}) — địa chỉ API có đúng là Thống kê chạy cùng máy chủ này không?`);
    throw loi(502, `Không gọi được Thống kê: ${msg || err.message}`);
  }
}

/** Danh sách token liên thông Thống kê đã sinh (không có token rõ). */
const dsToken = (req, deps) => goiQuanLyToken(req, { method: "get" }, deps);

/**
 * Sinh token mới. `dungChoDieuPhoi`: lưu luôn token (mã hoá) làm token kết nối của chính Điều phối này. Trả { info, token } — token rõ
 * chỉ có trong phản hồi này để admin chép cho bên khác (vd Tài sản).
 */
async function sinhToken(req, { ten, soNgay, thuHoiCu, dungChoDieuPhoi } = {}, deps) {
  const kq = await goiQuanLyToken(
    req,
    { method: "post", data: { name: ten, expiresInDays: soNgay == null || soNgay === "" ? null : Number(soNgay), revokeOthers: thuHoiCu === true } },
    deps,
  );
  if (!kq?.token) throw loi(502, "Thống kê không trả token");
  if (dungChoDieuPhoi === true) await luu({ token: kq.token }, req.user?._id || req.user?.id);
  return { info: kq.info, token: kq.token, daLuuChoDieuPhoi: dungChoDieuPhoi === true };
}

const thuHoiToken = (req, id, deps) => {
  if (!/^\d{1,18}$/.test(String(id))) throw loi(400, "Mã token không hợp lệ");
  return goiQuanLyToken(req, { method: "delete", path: `/${id}` }, deps);
};

module.exports = { layCauHinh, trangThai, luu, layTruyCap, thu, chuanHoaUrl, maHoa, giaiMa, dsToken, sinhToken, thuHoiToken };
