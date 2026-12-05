// Công tắc TÍNH NĂNG CHỐT / KHOÁ DỮ LIỆU. Nguồn giá trị (xem services/dataLockConfig.js):
//   1. admin bật/tắt ở Hệ thống > Khóa dữ liệu (lưu DB, có hiệu lực ngay);
//   2. nếu chưa đặt: biến môi trường ORDER_FREEZE_ENABLED=true (BẬT) — không đặt/giá trị khác = TẮT.
// TẮT = hành vi như bản `main` trước khi có tính năng này: không ghi `frozen` nào vào lệnh/chuyến, không chặn sửa lệnh/chuyến/báo công,
// không phủ bản chụp lên dữ liệu trả về. Các script thủ công (scripts/freeze-completed-orders.js) KHÔNG phụ thuộc công tắc.

const { effectiveEnabled } = require("./dataLockConfig");

const isFreezeEnabled = () => effectiveEnabled();

module.exports = { isFreezeEnabled };
