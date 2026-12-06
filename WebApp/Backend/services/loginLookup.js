// Tìm tài khoản khi đăng nhập. Bàn phím điện thoại hay TỰ VIẾT HOA chữ đầu ("Sttt_thoa7339" thay vì "sttt_thoa7339")
// hoặc thêm khoảng trắng cuối -> trước đây báo "Không tìm thấy người dùng" (2026-12-06: một người thử 6 lần).
// Thứ tự: khớp ĐÚNG như cũ trước; không thấy thì khớp không phân biệt hoa/thường, CHỈ nhận khi đúng 1 tài khoản
// (tên trùng nhau khi bỏ hoa/thường thì không đoán — giữ "Không tìm thấy" như cũ).
const escapeRegex = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/**
 * @param {import('mongoose').Model} User
 * @param {*} username giá trị người dùng gửi lên
 * @param {(q: import('mongoose').Query) => import('mongoose').Query} [decorate] thêm populate...
 */
async function findUserForLogin(User, rawUsername, decorate = (q) => q) {
  // chỉ nhận chuỗi/số — không cho truy vấn kiểu đối tượng ({"$ne": null} đăng nhập vào tài khoản bất kỳ)
  if (typeof rawUsername !== "string" && typeof rawUsername !== "number") return null;
  const username = String(rawUsername);
  const exact = await decorate(User.findOne({ username }));
  if (exact) return exact;
  const name = username.trim();
  if (!name) return null;
  const candidates = await decorate(User.find({ username: new RegExp(`^${escapeRegex(name)}$`, "i") }).limit(2));
  return candidates.length === 1 ? candidates[0] : null;
}

module.exports = { findUserForLogin, escapeRegex };
