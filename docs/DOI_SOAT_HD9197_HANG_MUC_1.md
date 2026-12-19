# Đối soát Hợp đồng 9197/HĐ-TCS-KH — Hạng mục 1 (Nâng cấp giao ca nhận lệnh, EcoSoftLSX.2026)

Ngày lập: 2026-12-19. Nguồn: Phụ lục hợp đồng, Bảng 1 (36 chức năng) và Bảng 5 (13 biểu mẫu báo cáo).
Phương pháp: **đọc mã nguồn + tài liệu + git log**, chưa chạy thử app, chưa chụp màn hình thật. Cần kiểm lại bằng chạy thật trước khi gửi khách.

Tổng hợp: **11 đáp ứng đủ — 23 đáp ứng một phần — 2 chưa có** (trên 36 chức năng).
Viết tắt: DP = `WebApp` (Node/Mongo), TK = `ThongKe` (Java/Postgres, mở trong DP qua `/tk/*`), MB = `MobileApp`.

| STT | Chức năng | Kết luận | Màn hình / bằng chứng chính | Khoảng trống |
|---|---|---|---|---|
| 1.1 | Danh mục ô tô, máy xúc, khoan, gạt | ĐỦ | DP `/vehicles`, `/machines`; TK Danh mục › Thiết bị; chặn trùng mã | DP `PUT /devices/:id` không kiểm trùng mã |
| 1.2 | Bãi nhận tải, tuyến, cung độ | MỘT PHẦN | `/locations`, `/travelLog`; TK Danh mục › Vị trí | Chưa có danh mục "Tuyến" riêng |
| 1.3 | Ca, đơn vị, tổ đội | MỘT PHẦN | `/shifts`, `/departments` | Chưa có cấp "tổ đội" |
| 1.4 | Nhân sự nhập liệu, người nhận tải | MỘT PHẦN | `/users`, `/system` › Phân quyền | Chưa có vai trò/danh mục "người nhận tải" |
| 2.1 | Ngưỡng % sai lệch + nguyên nhân | CHƯA CÓ | — | Toàn bộ; đối soát hiện so khớp tuyệt đối |
| 2.2 | Định mức nhiên liệu, đề xuất/phê duyệt | MỘT PHẦN | TK Danh mục › Định mức nhiên liệu | Chưa có luồng đề xuất → BLĐ phê duyệt |
| 2.3 | Định ngạch, kế hoạch sản lượng theo ca/đơn vị | MỘT PHẦN | TK "Định mức ca theo máy xúc" | Chưa nhập KH theo ca/đơn vị trong hệ thống |
| 2.4 | Giám sát định mức, cảnh báo vượt | MỘT PHẦN | TK Báo cáo › Quyết toán nhiên liệu | Có so sánh + màu đỏ; chưa cảnh báo chủ động |
| 3.1 | Lập, giao lệnh theo ca | ĐỦ | DP `/orders`; `createdAt` = thời điểm giao; FCM | — |
| 3.2 | Điều phối thiết bị – tuyến – bãi | MỘT PHẦN | `/orders` sửa/chuyển ca | Chưa gợi ý theo trạng thái TB; lưu vết chỉ khi đổi trạng thái |
| 3.3 | Trạng thái thiết bị thời gian thực | MỘT PHẦN | `/` Tổng quan, Bảng điều hành | Làm mới 1–2 phút (không đẩy realtime); chưa GPS thật |
| 3.4 | Giao ca, nhận lệnh, xác nhận | MỘT PHẦN | MB "Nhận lệnh", `scanWork`, `/orderByUsers` | Chưa định vị (lat/lng = 0, kiểm khoảng cách đang tắt) |
| 3.5 | LX khai báo chuyến, sản lượng, nhiên liệu | ĐỦ | MB DS chuyến, Báo sản lượng; Hive offline | Chưa chạy thử Mobile |
| 3.6 | Bộ phận nhận tải ghi nhận | MỘT PHẦN | TK Nhập liệu Sàng tuyển tiêu thụ | Chưa gắn từng chuyến, chưa vào đối soát |
| 3.7 | Sản lượng điều hành (nguồn thứ 3) | MỘT PHẦN | TK Nhập liệu Khai thác / Cơ khí cầu đường | Chưa có màn riêng của phòng điều khiển |
| 3.8 | Giờ hoạt động, giờ lũy kế | MỘT PHẦN | DP Xem báo công (giờ lũy kế) | Giờ lũy kế là số đồng hồ nhập tay, chưa tự cộng |
| 4.1 | Đối soát B1: lưu độc lập 03 nguồn | MỘT PHẦN | TK `/nhap-lieu/doi-chieu` | Mới 2 nguồn (Vận tải, Khai thác) |
| 4.2 | B2: tổng hợp theo lệnh/TB/chuyến/ca | MỘT PHẦN | TK vehicle-summary | Không theo "lệnh" |
| 4.3 | B3: đối soát tự động, phân loại mức | MỘT PHẦN | TK `isMatched` (Khớp/Chưa khớp) | Chưa tính % sai lệch, chưa có ngưỡng |
| 4.4 | B4: cảnh báo màu xanh/vàng/đỏ | MỘT PHẦN | TK Đối chiếu (tô màu theo trạng thái) | Màu theo quy trình, chưa theo mức % lệch |
| 4.5 | B5: xử lý sai lệch, chọn nguồn chuẩn, lưu vết | MỘT PHẦN | TK sửa, yêu cầu sửa, lịch sử | Chưa có thao tác "chọn nguồn chuẩn" rõ ràng |
| 4.6 | B6: xác nhận, khóa số liệu | ĐỦ | TK Kỳ báo cáo / Khoá sổ; DP `/system` Khóa dữ liệu | — |
| 4.7 | B7: phân bổ sản lượng | ĐỦ | TK Thống kê sản lượng (pivot theo máy xúc/ca/đơn vị) | Chưa có cấp "tổ" |
| 5.1 | Ghi nhận, cảnh báo sự cố | MỘT PHẦN | Báo công "Hỏng + lý do", trạng thái lệnh cảnh báo | Chưa có thực thể "sự cố", chưa cảnh báo BLĐ |
| 5.2 | Nguyên nhân, biện pháp, lịch sử xử lý | MỘT PHẦN | `noteRepair`, `ReportHistory` | Thiếu biện pháp khắc phục, vòng đời xử lý |
| 5.3 | Thống kê sự cố, dừng máy | CHƯA CÓ | — | Toàn bộ |
| 6.1 | BC thiết bị hoạt động đầu ca | MỘT PHẦN | Tổng quan "MÁY & XE" | Báo cáo hợp đồng chưa nối dữ liệu |
| 6.2 | BC sản lượng xúc, KH–TH, biểu đồ | MỘT PHẦN | `HD9197-1.4`, Bảng điều hành | Chưa có KH, so sánh KH–TH, biểu đồ |
| 6.3 | BC sản lượng khoan | ĐỦ | TK Nhập liệu Khoan, `HD9197-1.5` | Nhập tay trên TK, không nhận từ app |
| 6.4 | BC than sàng tuyển & tiêu thụ | ĐỦ | TK Nhập liệu Sàng tuyển, Thẻ kho than | Chưa kiểm số liệu thật |
| 6.5 | BC sản lượng các đơn vị | ĐỦ | `HD9197-2.2`, Thống kê sản lượng | — |
| 6.6 | BC thống kê ngày/ca/tháng/quý/năm, Excel/PDF | MỘT PHẦN | `HD9197-1.7` | PDF chỉ qua in trình duyệt; thiếu giờ hoạt động, hiệu suất |
| 6.7 | Dashboard điều hành, KPI | ĐỦ | TK Dashboard; DP Tổng quan | Chưa KPI sự cố/giờ máy |
| 7.1 | Người dùng, phân quyền | ĐỦ | `/system` Phân quyền | — |
| 7.2 | Nhật ký truy cập, truy vết | MỘT PHẦN | Log `[REQ]` vào Loki; History/Audit nghiệp vụ | Không có màn xem; giữ 48 giờ |
| 7.3 | Sao lưu, khôi phục | ĐỦ (Mongo) | `ktv_backup` mongodump, S3, đã thử khôi phục 06/12 | Chưa thấy backup định kỳ cho Postgres Thống kê |

## Ghi chú
- Không có file hợp đồng/tờ trình trong repo; `Requirement.md` chỉ là chỗ giữ chỗ.
- Bảng 5: 13 đầu báo cáo `HD9197-1.1..2.5` đã tạo trong Thống kê (commit f4ba5dea, migration V45); phần "Chưa có" của từng báo cáo nằm trong `ThongKe/frontend/src/modules/report/contract/contractReports.ts`. Chủ dự án đã yêu cầu chuyển thành mục menu riêng "Báo cáo thống kê" (đang làm ở phiên Thống kê Báo cáo).
- Ảnh chụp cũ (bản sao dữ liệu 11/12, dữ liệu giả) ở `exports/HDSD/_nguon/img/`.
