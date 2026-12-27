-- 2026-12-27 (chủ dự án: "Trình ký sẽ có option Ký theo thứ tự / Ký không theo thứ tự … người trước ký thì người sau mới được ký").
ALTER TABLE public.report_sign_requests ADD COLUMN sequential boolean NOT NULL DEFAULT false;
