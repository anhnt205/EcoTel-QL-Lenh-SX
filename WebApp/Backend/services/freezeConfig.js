// Công tắc TÍNH NĂNG CHỐT LỆNH (đọc env mỗi lần gọi, đổi env rồi khởi động lại backend là có hiệu lực).
//
//   ORDER_FREEZE_ENABLED=true   BẬT: chụp thông tin khi lệnh hoàn thành, hiển thị theo bản chụp, khoá sửa/mở lại lệnh
//                               đã hoàn thành sau 48 giờ (409), bộ quét chốt bù mỗi 10 phút.
//   (không đặt / giá trị khác)  TẮT (MẶC ĐỊNH): hành vi như bản `main` trước khi có tính năng này — không ghi `frozen`
//                               nào vào lệnh/chuyến, không chặn sửa lệnh, không phủ bản chụp lên dữ liệu trả về.
//
// Mặc định TẮT để nâng cấp bản đang chạy thật không đụng vào dữ liệu cũ và luồng app Mobile; chỉ bật khi đã kiểm
// thử trên bản sao dữ liệu thật. Các script thủ công (scripts/freeze-completed-orders.js) KHÔNG phụ thuộc công tắc
// vì là thao tác có chủ ý của người vận hành.

const isFreezeEnabled = () => /^(1|true|yes|on)$/i.test(String(process.env.ORDER_FREEZE_ENABLED || "").trim());

module.exports = { isFreezeEnabled };
