// Nhận lỗi JavaScript từ trình duyệt web (Frontend src/utils/clientErrorReporter.ts) và ghi vào log "[WEB-ERR]"
// để tra lại khi người dùng báo "web bị lỗi". Không cần đăng nhập (lỗi có thể xảy ra ở trang đăng nhập); giới hạn
// kích thước + số lỗi mỗi lần gửi; bộ giới hạn tần suất chung của /api vẫn áp dụng. Không bao giờ trả lỗi cho trình duyệt.
const express = require("express");
const router = express.Router();

const str = (v, n) => (v === undefined || v === null ? "" : String(v)).slice(0, n);

router.post("/", (req, res) => {
  try {
    const body = req.body || {};
    const items = (Array.isArray(body.errors) ? body.errors : [body]).slice(0, 10);
    for (const e of items) {
      if (!e || typeof e !== "object") continue;
      req.logger.log("warn", `[WEB-ERR] ${str(e.message, 300)}`, {
        kind: "client-error",
        page: str(e.page, 300),
        source: str(e.source, 300),
        stack: str(e.stack, 1500),
        user: str(e.user, 60),
        count: Number(e.count) || 1,
        build: str(e.build, 40),
        ua: str(req.headers["user-agent"], 200),
      });
    }
  } catch (err) {
    // bỏ qua: ghi log lỗi không được làm hỏng gì
  }
  res.status(204).end();
});

module.exports = router;
