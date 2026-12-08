// 2026-12-09: chưa cấu hình S3 thì /uploads trả lời ngay, không để thư viện AWS dò khoá ~9 giây
const bucket = process.env.S3_BUCKET_NAME;
const reply = () => {
  const res = {};
  res.status = jest.fn(() => res);
  res.json = jest.fn(() => res);
  return res;
};

describe("uploads khi chưa cấu hình kho ảnh", () => {
  beforeAll(() => {
    process.env.S3_BUCKET_NAME = "";
  });
  afterAll(() => {
    if (bucket === undefined) delete process.env.S3_BUCKET_NAME;
    else process.env.S3_BUCKET_NAME = bucket;
  });

  it("lấy / tải ảnh trả 404 ngay; chỗ xuất Excel nhận lỗi ngay", async () => {
    const uploads = require("../utils/uploadImage");
    for (const handler of [uploads.getDownloadUrl, uploads.getPresignedUrl]) {
      const res = reply();
      await handler({ query: { key: "avatar/a.webp" }, logger: { error: jest.fn() } }, res);
      expect(res.status).toHaveBeenCalledWith(404);
    }
    await expect(uploads.getSignedDownloadUrl("avatar/a.webp")).rejects.toThrow("S3_BUCKET_NAME");
  });
});
