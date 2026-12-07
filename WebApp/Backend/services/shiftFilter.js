// Lọc lệnh theo Ca: Shift.name lưu KIỂU SỐ (1, 2, 3) nên không thể đưa regex vào truy vấn Mongo
// (Mongoose báo "Cast to Number failed" → API 500). Số ca rất ít → lấy hết rồi so tên dạng chuỗi bằng regex của bộ lọc.
// regex rỗng/null = không có điều kiện → trả mọi ca.
async function matchShiftIds(Shift, regex) {
  const all = await Shift.find({}, { _id: 1, name: 1 }).lean();
  if (!regex) return all.map((s) => s._id);
  return all
    .filter((s) => {
      regex.lastIndex = 0;
      return regex.test(String(s.name ?? ""));
    })
    .map((s) => s._id);
}

module.exports = { matchShiftIds };
