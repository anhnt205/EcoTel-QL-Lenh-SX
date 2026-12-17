// Xuất Excel nhiều lệnh bị 504: chữ ký người ra lệnh được lấy bằng cách backend tự gọi HTTP tới địa chỉ công khai của chính nó
// (API_URL/uploads/get) — từ trong container không với tới IP công khai nên yêu cầu treo mãi, cả file Excel quá 60 giây.
// Các test này giữ cho: (1) không còn gọi vòng; (2) mọi yêu cầu tải ảnh đều có hạn giờ; (3) khoá S3 hiểu cả URL đầy đủ.
const fs = require("fs");
const path = require("path");

const exportSrc = fs.readFileSync(path.join(__dirname, "../routes/export.routes.js"), "utf8");

describe("export.routes.js — ảnh chữ ký", () => {
  test("không còn tự gọi HTTP vòng qua /uploads/get", () => {
    expect(exportSrc).not.toMatch(/uploads\/get/);
    expect(exportSrc).not.toMatch(/process\.env\.API_URL/);
  });

  test("axios dùng trong file có hạn giờ (không treo vô hạn)", () => {
    expect(exportSrc).toMatch(/const axios = require\("axios"\)\.create\(\{ timeout: \d+ \}\)/);
  });
});

describe("uploadImage.toS3Key", () => {
  const { toS3Key } = require("../utils/uploadImage");

  test("giữ nguyên khoá S3 thường", () => {
    expect(toS3Key("signature/1757295.png")).toBe("signature/1757295.png");
  });

  test("URL đầy đủ -> khoá", () => {
    expect(toS3Key("https://dat-nguyenbucket.s3.ap-southeast-2.amazonaws.com/signature/1757295-ab.png")).toBe(
      "signature/1757295-ab.png",
    );
  });

  test("URL có ký tự mã hoá -> giải mã", () => {
    expect(toS3Key("https://b.s3.amazonaws.com/signature/a%20b.png")).toBe("signature/a b.png");
  });

  test("rỗng/null không lỗi", () => {
    expect(toS3Key("")).toBe("");
    expect(toS3Key(null)).toBe("");
  });
});
