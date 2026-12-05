// Tính lại sản lượng (m³, tấn, Tkm, tấn vận chuyển) cho MỘT THÁNG — đúng hàm cron 14:00 dùng (utils/cron.js
// update_production_report), vốn chỉ tính tháng hiện tại. Dùng khi vừa nhập bổ sung danh mục Cung độ / mô hình xe / tỷ
// trọng cho tháng trước, hoặc sau khi đổi công thức (2026-12-06: cung độ gần nhất khi kỳ chưa nhập + tấn vận chuyển).
//   node scripts/recalc-production.js --month=2026-11
// Trong container: docker exec <container-backend> node scripts/recalc-production.js --month=2026-11
// Lưu ý: require utils/cron cũng đăng ký lịch cron trong tiến trình này; tiến trình thoát ngay khi tính xong.
const dotenv = require("dotenv");
dotenv.config();
const mongoose = require("mongoose");

const arg = process.argv.find((a) => a.startsWith("--month="));
const month = arg ? arg.split("=")[1] : "";
if (!/^\d{4}-\d{2}$/.test(month)) {
  console.error("Cần --month=YYYY-MM");
  process.exit(1);
}

(async () => {
  try {
    await mongoose.connect(process.env.MONGODB_URI);
    const { getOrders, update_production_report } = require("../utils/cron");
    const [y, m] = month.split("-").map(Number);
    // workingDate lưu 00:00Z của ngày làm việc
    const query = { workingDate: { $gte: new Date(Date.UTC(y, m - 1, 1)), $lt: new Date(Date.UTC(y, m, 1)) } };
    const t0 = Date.now();
    const orders = await getOrders(query);
    console.log(`Tháng ${month}: ${orders.length} lệnh (xe/xúc/khoan) — bắt đầu tính lại...`);
    await update_production_report(orders);
    console.log(`Xong sau ${Math.round((Date.now() - t0) / 1000)}s`);
    await mongoose.disconnect();
    process.exit(0);
  } catch (err) {
    console.error("Lỗi:", err);
    process.exit(1);
  }
})();
