-- 2026-12-09 (chủ dự án: 3 menu Nhập liệu mới "giống Nhập liệu Vận tải": Sàng tuyển tiêu thụ, Khoan, Cơ khí cầu đường — chưa chốt
-- danh sách trường, sẽ đổi sau): MỘT bảng + MỘT API chung cho cả 3; dữ liệu từng trường nằm trong cột JSON `data` → đổi/thêm trường
-- chỉ sửa cấu hình giao diện, KHÔNG cần migration. `kind` = SANG_TUYEN | KHOAN | CO_KHI (xem enum DeptEntryKind).
-- Quy ước tải (docs/PERFORMANCE_CONVENTIONS.md): mọi truy vấn danh sách bắt buộc có kind + khoảng ngày (≤ 93 ngày) → hai chỉ mục dưới.
CREATE SEQUENCE IF NOT EXISTS public.dept_entry_seq START WITH 1 INCREMENT BY 50 NO MINVALUE NO MAXVALUE CACHE 1;

CREATE TABLE IF NOT EXISTS public.dept_entries (
    id bigint NOT NULL,
    kind character varying(30) NOT NULL,
    report_date date NOT NULL,
    shift_id bigint,
    note text,
    data jsonb DEFAULT '{}'::jsonb NOT NULL,
    created_by_id bigint,
    created_by_name character varying(255),
    created_at timestamp(6) without time zone,
    updated_at timestamp(6) without time zone,
    CONSTRAINT dept_entries_pkey PRIMARY KEY (id),
    CONSTRAINT fk_dept_entry_shift FOREIGN KEY (shift_id) REFERENCES public.shifts(id)
);

CREATE INDEX IF NOT EXISTS idx_dept_entry_kind_date ON public.dept_entries (kind, report_date);
CREATE INDEX IF NOT EXISTS idx_dept_entry_kind_date_shift ON public.dept_entries (kind, report_date, shift_id);
