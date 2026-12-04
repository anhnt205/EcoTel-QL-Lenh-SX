-- 2026-12-05 — TRỪ VƠI cho chuyến Khai thác (chủ dự án: "thêm cột Trừ vơi (trừ với Than) sau cột chủng loại hàng").
-- Đơn vị TẤN, chỉ áp cho dòng Than: Tổng tấn = Số chuyến × Mô hình × Tỷ trọng − Trừ vơi; Tổng m3 = Mô hình × Số chuyến − Trừ vơi ÷ Tỷ trọng
-- (QĐ-02). Vận tải đã có cột cùng tên (transport_report_trips.deduction_amount).
ALTER TABLE excavation_report_trips ADD COLUMN IF NOT EXISTS deduction_amount NUMERIC(19, 6);
