-- 2026-12-19 (chủ dự án, qua phiên Lệnh): "Đọc báo cáo ở bảng 5 và tạo lên báo cáo ở mục Báo cáo, trình bày dạng thư mục như phần mềm thống kê".
-- Hợp đồng 9197/HĐ-TCS-KH (Cao Sơn - Vũ Nguyên), Phụ lục, Bảng 5 "Danh mục biểu mẫu báo cáo", Hạng mục 1: Nâng cấp giao ca nhận lệnh.
-- 13 đầu báo cáo, 2 thư mục (group_name). Bố cục / nguồn số liệu của từng mã nằm ở giao diện (modules/report/contract/contractReports.ts).
-- note = Đơn vị lập → nơi nhận | Tần suất | Nội dung chính | Chức năng (CN) theo hợp đồng. An toàn chạy lại.
INSERT INTO public.report_heads (id, code, name, group_name, note, created_at, updated_at)
SELECT nextval('public.report_head_seq'), v.code, v.name, v.grp, v.note, now(), now()
FROM (VALUES
    (1, 'HD9197-1.1', '1.1 Báo cáo thiết bị hoạt động đầu ca', 'I. Biểu mẫu báo cáo của Phòng Điều khiển sản xuất (P.ĐKSX)',
        'P.ĐKSX → BLĐ | Ca | Danh sách thiết bị huy động, thiết bị nghỉ/bảo dưỡng đầu ca theo đơn vị | CN 6.1'),
    (2, 'HD9197-1.2', '1.2 Lệnh sản xuất và điều phối thiết bị theo ca', 'I. Biểu mẫu báo cáo của Phòng Điều khiển sản xuất (P.ĐKSX)',
        'P.ĐKSX → công trường, phân xưởng, lái xe | Ca | Số lệnh, đơn vị, thiết bị, tuyến, bãi nhận tải, nhiệm vụ, khối lượng giao | CN 3.1, 3.2'),
    (3, 'HD9197-1.3', '1.3 Báo cáo đối soát số liệu 03 nguồn và xử lý sai lệch', 'I. Biểu mẫu báo cáo của Phòng Điều khiển sản xuất (P.ĐKSX)',
        'P.KTTK, P.ĐKSX → BLĐ | Ca, ngày | Chênh lệch % theo chuyến, mức sai lệch (xanh/vàng/đỏ), nguồn chuẩn, nhật ký chỉnh sửa, số liệu đã khóa | CN 4.1-4.7'),
    (4, 'HD9197-1.4', '1.4 Báo cáo sản lượng xúc theo máy xúc, ca, so sánh KH-TH', 'I. Biểu mẫu báo cáo của Phòng Điều khiển sản xuất (P.ĐKSX)',
        'P.KTTK → P.ĐKSX, BLĐ | Ngày, tháng | Sản lượng xúc theo từng máy xúc, ca; so sánh KH-TH; biểu đồ | CN 6.2'),
    (5, 'HD9197-1.5', '1.5 Báo cáo sản lượng khoan', 'I. Biểu mẫu báo cáo của Phòng Điều khiển sản xuất (P.ĐKSX)',
        'P.KTTK → P.ĐKSX | Ngày, tháng | Mét khoan, thời gian khoan, hiệu suất theo máy khoan, ca | CN 6.3'),
    (6, 'HD9197-1.6', '1.6 Báo cáo sản lượng than sàng tuyển và tiêu thụ', 'I. Biểu mẫu báo cáo của Phòng Điều khiển sản xuất (P.ĐKSX)',
        'P.KTTK → P.ĐKSX, BLĐ | Ngày, tháng | Sản lượng than qua sàng tuyển, sản lượng tiêu thụ theo kỳ | CN 6.4'),
    (7, 'HD9197-1.7', '1.7 Báo cáo thống kê sản xuất tổng hợp', 'I. Biểu mẫu báo cáo của Phòng Điều khiển sản xuất (P.ĐKSX)',
        'P.KTTK → BLĐ | Ngày, ca, tháng, quý, năm | Tổng hợp sản lượng, giờ hoạt động, hiệu suất thiết bị theo mẫu biểu; xuất Excel/PDF | CN 6.6, 6.7'),
    (8, 'HD9197-1.8', '1.8 Báo cáo sự cố, dừng máy', 'I. Biểu mẫu báo cáo của Phòng Điều khiển sản xuất (P.ĐKSX)',
        'P.ĐKSX → BLĐ, P.CĐ-VT | Ngày, tháng | Số lần sự cố, tổng thời gian dừng máy, tần suất lỗi theo thiết bị | CN 5.1-5.3'),
    (9, 'HD9197-2.1', '2.1 Phiếu giao ca, nhận lệnh', 'II. Biểu mẫu báo cáo của công trường, phân xưởng',
        'Quản đốc, lái xe → P.ĐKSX | Ca | Lệnh nhận, người nhận, thời điểm nhận, tình trạng thiết bị nhận ca, ghi chú | CN 3.4'),
    (10, 'HD9197-2.2', '2.2 Báo cáo chuyến, sản lượng của đơn vị', 'II. Biểu mẫu báo cáo của công trường, phân xưởng',
        'Quản đốc → P.ĐKSX, P.KTTK | Ca, ngày | Số chuyến, khối lượng/dung tích, mét khoan, nhiên liệu đã cấp theo thiết bị | CN 3.5, 3.6, 6.5'),
    (11, 'HD9197-2.3', '2.3 Báo cáo giờ hoạt động của thiết bị', 'II. Biểu mẫu báo cáo của công trường, phân xưởng',
        'Quản đốc → P.ĐKSX | Ca, ngày, tháng | Giờ đầu-cuối ca, giờ hoạt động, giờ lũy kế | CN 3.8'),
    (12, 'HD9197-2.4', '2.4 Báo cáo tiêu hao nhiên liệu so với định mức', 'II. Biểu mẫu báo cáo của công trường, phân xưởng',
        'Quản đốc → P.ĐKSX | Ngày, tháng | Nhiên liệu thực tế, định mức, chênh lệch, cảnh báo vượt định mức | CN 2.2, 2.4'),
    (13, 'HD9197-2.5', '2.5 Báo cáo sự cố, hỏng hóc', 'II. Biểu mẫu báo cáo của công trường, phân xưởng',
        'Lái xe, quản đốc → P.ĐKSX | Khi phát sinh | Thiết bị, thời điểm, loại sự cố, nguyên nhân, biện pháp khắc phục | CN 5.1, 5.2')
) AS v(ord, code, name, grp, note)
WHERE NOT EXISTS (SELECT 1 FROM public.report_heads h WHERE h.code = v.code)
ORDER BY v.ord;
