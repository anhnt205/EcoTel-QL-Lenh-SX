// Kết nối Điều phối → Quản lý tài sản (QL-TAISAN), nhập từ giao diện Hệ thống > Đồng bộ Tài sản.
// Luồng: bên Tài sản SINH token (khoá dịch vụ SERVICE_KEY_DPMM); admin Điều phối dán token + địa chỉ + mã công ty vào màn này.
//
// Lưu ở AppSetting key "taiSanConnection" = { baseUrl, idCongTy, tokenEnc }. Token được MÃ HOÁ (AES-256-GCM, khoá dẫn xuất từ JWT_SECRET
// của máy chủ) trước khi vào CSDL và KHÔNG BAO GIỜ trả ra giao diện / ghi log — màn chỉ biết "đã có token hay chưa".
// Ưu tiên: giá trị lưu từ giao diện > biến môi trường (TAISAN_API_BASE_URL / TAISAN_ID_CONG_TY / TAISAN_SERVICE_KEY).
// Đổi JWT_SECRET thì token đã lưu không giải mã được → coi như chưa có token (admin dán lại).

const crypto = require("crypto");

const KEY = "taiSanConnection";

const khoaMaHoa = () => {
  const bi = process.env.JWT_SECRET;
  if (!bi) {
    const e = new Error("Máy chủ chưa có JWT_SECRET nên không lưu token an toàn được");
    e.status = 500;
    throw e;
  }
  return crypto.createHash("sha256").update(`taisan-connection:${bi}`).digest();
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

/** Chỉ nhận http/https, bỏ dấu / cuối. Trả chuỗi rỗng nếu không hợp lệ. */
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

/** Cấu hình hiệu lực dùng để gọi (CÓ token — chỉ dùng trong máy chủ). */
async function layCauHinh() {
  const v = await docDb();
  const token = v.tokenEnc ? giaiMa(v.tokenEnc) : "";
  return {
    baseUrl: v.baseUrl || process.env.TAISAN_API_BASE_URL || "",
    idCongTy: v.idCongTy || process.env.TAISAN_ID_CONG_TY || "",
    token: token || process.env.TAISAN_SERVICE_KEY || "",
  };
}

/** Trạng thái cho giao diện (KHÔNG có token). */
async function trangThai() {
  const v = await docDb();
  const token = v.tokenEnc ? giaiMa(v.tokenEnc) : "";
  const c = await layCauHinh();
  return {
    baseUrl: c.baseUrl,
    idCongTy: c.idCongTy,
    coToken: !!c.token,
    nguon: {
      baseUrl: v.baseUrl ? "giaoDien" : process.env.TAISAN_API_BASE_URL ? "env" : "chuaCo",
      idCongTy: v.idCongTy ? "giaoDien" : process.env.TAISAN_ID_CONG_TY ? "env" : "chuaCo",
      token: token ? "giaoDien" : process.env.TAISAN_SERVICE_KEY ? "env" : "chuaCo",
    },
    capNhatLuc: v.capNhatLuc || null,
  };
}

/**
 * Lưu kết nối. Trường không gửi lên (undefined) giữ nguyên; token rỗng/không gửi = giữ token cũ; xoaToken=true để xoá.
 */
async function luu({ baseUrl, idCongTy, token, xoaToken }, userId) {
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
  if (idCongTy !== undefined) moi.idCongTy = String(idCongTy || "").trim().slice(0, 100);
  if (xoaToken === true) delete moi.tokenEnc;
  else if (token !== undefined && String(token).trim()) {
    const t = String(token).trim();
    if (t.length < 8 || t.length > 512 || /\s/.test(t)) {
      const e = new Error("Token không hợp lệ (8–512 ký tự, không có khoảng trắng)");
      e.status = 400;
      throw e;
    }
    moi.tokenEnc = maHoa(t);
  }
  moi.capNhatLuc = new Date().toISOString();
  await AppSetting.findOneAndUpdate({ key: KEY }, { $set: { value: moi, updatedBy: userId } }, { upsert: true, new: true, setDefaultsOnInsert: true });
  return trangThai();
}

module.exports = { layCauHinh, trangThai, luu, chuanHoaUrl, maHoa, giaiMa };
