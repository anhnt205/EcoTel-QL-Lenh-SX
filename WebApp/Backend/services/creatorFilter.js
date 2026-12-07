/**
 * Cột "Người ra lệnh" ở bảng Lệnh sản xuất hiển thị dạng "số thẻ lương - họ tên" (2026-12-07, chủ dự án:
 * "cho tìm kiếm bằng số thẻ lương nữa, hiển thị dạng thẻ lương - tên người ra lệnh").
 * Frontend dựng cùng nhãn này (Orders.tsx `creatorLabel`) — hai nơi phải giữ cùng một dạng để tick chọn khớp.
 */
function creatorLabel(u) {
  const code = String(u?.salaryCode ?? "").trim();
  const name = String(u?.fullName ?? "").trim();
  return code && name ? `${code} - ${name}` : code || name;
}

/**
 * Id các người dùng khớp bộ lọc cột Người ra lệnh.
 * - Tick chọn (createdBy__in, regex neo ^…$): khớp đúng nhãn "thẻ - tên"; giá trị cũ chỉ có họ tên vẫn khớp theo họ tên.
 * - Gõ chứa chuỗi (createdBy=…): nhãn chứa cả số thẻ lẫn họ tên nên gõ số thẻ hay tên đều ra.
 */
async function matchCreatorIds(User, regex) {
  const all = await User.find({}, { _id: 1, fullName: 1, salaryCode: 1 }).lean();
  if (!regex) return all.map((u) => u._id);
  const hit = (t) => {
    regex.lastIndex = 0;
    return regex.test(String(t ?? ""));
  };
  return all.filter((u) => hit(creatorLabel(u)) || hit(u.fullName)).map((u) => u._id);
}

module.exports = { creatorLabel, matchCreatorIds };
