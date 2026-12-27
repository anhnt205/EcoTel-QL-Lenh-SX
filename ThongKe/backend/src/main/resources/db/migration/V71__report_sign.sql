-- 2026-12-27 (chủ dự án): trình ký báo cáo — "Thêm button trình duyệt … người được gửi ký sẽ nhận được báo cáo ở phần ký duyệt … ấn ký sẽ xem
-- biên bản và ký. Thêm chữ ký vào chỗ danh mục quản lý cán bộ nhân viên".
CREATE SEQUENCE public.report_sign_request_seq START WITH 1 INCREMENT BY 50;
CREATE SEQUENCE public.report_sign_task_seq START WITH 1 INCREMENT BY 50;

CREATE TABLE public.report_sign_requests (
    id              bigint PRIMARY KEY,
    title           varchar(300) NOT NULL,
    status          varchar(20)  NOT NULL,
    created_by_sub  bigint       NOT NULL,
    created_by_name varchar(200),
    created_at      timestamp    NOT NULL,
    completed_at    timestamp
);
CREATE INDEX idx_report_sign_requests_creator ON public.report_sign_requests (created_by_sub, created_at DESC);

-- Nội dung tờ báo cáo lúc trình (bất biến: người ký ký đúng cái người trình đã xem). Tách bảng để danh sách không phải tải nội dung nặng.
CREATE TABLE public.report_sign_contents (
    request_id bigint PRIMARY KEY REFERENCES public.report_sign_requests (id) ON DELETE CASCADE,
    html       text NOT NULL
);

CREATE TABLE public.report_sign_tasks (
    id              bigint PRIMARY KEY,
    request_id      bigint       NOT NULL REFERENCES public.report_sign_requests (id) ON DELETE CASCADE,
    ord             int          NOT NULL,
    title           varchar(300),
    signer_sub      bigint       NOT NULL,
    signer_name     varchar(200) NOT NULL,
    signer_position varchar(200),
    status          varchar(20)  NOT NULL,
    acted_at        timestamp,
    note            varchar(500),
    signature       text
);
CREATE INDEX idx_report_sign_tasks_signer ON public.report_sign_tasks (signer_sub, status);
CREATE INDEX idx_report_sign_tasks_request ON public.report_sign_tasks (request_id);

-- Ảnh chữ ký của cán bộ (khoá = _id tài khoản Điều phối; signer_sub = số trong token Điều phối để tra khi ký)
CREATE TABLE public.user_signatures (
    mongo_id   varchar(40) PRIMARY KEY,
    signer_sub bigint    NOT NULL,
    image      text      NOT NULL,
    updated_at timestamp NOT NULL,
    updated_by varchar(200)
);
CREATE INDEX idx_user_signatures_sub ON public.user_signatures (signer_sub);
