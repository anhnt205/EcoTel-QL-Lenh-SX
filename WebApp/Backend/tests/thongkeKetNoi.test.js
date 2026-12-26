// Kết nối Điều phối → Thống kê (Hệ thống > Kết nối Thống kê): mã hoá token, ưu tiên nguồn, thử kết nối. Không đụng CSDL thật (AppSetting giả).
const store = {};
jest.mock("../models/AppSetting", () => ({
  findOne: ({ key }) => ({ lean: async () => (store[key] ? { key, value: store[key] } : null) }),
  findOneAndUpdate: async ({ key }, { $set }) => {
    store[key] = $set.value;
    return { key, value: $set.value };
  },
}));

const ket = require("../services/thongkeKetNoi");

const SAVED = { ...process.env };
beforeEach(() => {
  Object.keys(store).forEach((k) => delete store[k]);
  process.env = { ...SAVED, JWT_SECRET: "test-secret-xyz" };
  delete process.env.TK_API_BASE_URL;
  delete process.env.TK_AUTH_JWT_SECRET;
});
afterAll(() => {
  process.env = SAVED;
});

describe("chuanHoaUrl", () => {
  test("bỏ / cuối, giữ đường dẫn; chặn giao thức lạ; rỗng → rỗng", () => {
    expect(ket.chuanHoaUrl(" http://tk:8088/ ")).toBe("http://tk:8088");
    expect(ket.chuanHoaUrl("https://a.vn/tk/")).toBe("https://a.vn/tk");
    expect(ket.chuanHoaUrl("ftp://x")).toBeNull();
    expect(ket.chuanHoaUrl("không phải url")).toBeNull();
    expect(ket.chuanHoaUrl("")).toBe("");
  });
});

describe("mã hoá token", () => {
  test("mã hoá rồi giải mã được; đổi JWT_SECRET thì không giải mã được", () => {
    const enc = ket.maHoa("tk_abcdef123456");
    expect(enc).not.toContain("abcdef");
    expect(ket.giaiMa(enc)).toBe("tk_abcdef123456");
    process.env.JWT_SECRET = "doi-khoa";
    expect(ket.giaiMa(enc)).toBe("");
    expect(ket.giaiMa("rác")).toBe("");
  });
});

describe("luu / trangThai", () => {
  test("lưu địa chỉ + token; trạng thái KHÔNG chứa token; token trống giữ nguyên; xoaToken xoá", async () => {
    let t = await ket.luu({ baseUrl: "http://tk:8088/", token: "tk_abcdef123456" }, "u1");
    expect(t).toMatchObject({ baseUrl: "http://tk:8088", coToken: true, nguon: { baseUrl: "giaoDien", token: "giaoDien" } });
    expect(JSON.stringify(t)).not.toContain("abcdef");
    expect(store.thongKeConnection.tokenEnc).toBeTruthy();
    expect(store.thongKeConnection.tokenEnc).not.toContain("abcdef");

    t = await ket.luu({ baseUrl: "http://tk2:8088", token: "" }, "u1"); // token trống: giữ token cũ
    expect(t.coToken).toBe(true);
    expect(t.baseUrl).toBe("http://tk2:8088");

    t = await ket.luu({ xoaToken: true }, "u1");
    expect(t.coToken).toBe(false);
  });

  test("từ chối địa chỉ / token sai định dạng (400)", async () => {
    await expect(ket.luu({ baseUrl: "ftp://x" }, "u")).rejects.toMatchObject({ status: 400 });
    await expect(ket.luu({ token: "ngắn" }, "u")).rejects.toMatchObject({ status: 400 });
    await expect(ket.luu({ token: "co khoang trang dai" }, "u")).rejects.toMatchObject({ status: 400 });
  });

  test("dán nhầm ĐỊA CHỈ vào ô token → 400 nói rõ, không lưu", async () => {
    await expect(ket.luu({ token: "http://14.225.71.145:6883/tk-api/api" }, "u")).rejects.toMatchObject({ status: 400, message: expect.stringContaining("không phải token") });
    expect((await ket.trangThai()).coToken).toBe(false);
  });

  test("địa chỉ rơi về biến môi trường TK_API_BASE_URL khi chưa nhập ở giao diện", async () => {
    process.env.TK_API_BASE_URL = "http://env-tk:8088";
    const t = await ket.trangThai();
    expect(t).toMatchObject({ baseUrl: "http://env-tk:8088", coToken: false, nguon: { baseUrl: "env", token: "chuaCo" } });
  });
});

describe("layTruyCap", () => {
  test("có địa chỉ + token đã lưu → dùng token đó", async () => {
    await ket.luu({ baseUrl: "http://tk:8088", token: "tk_abcdef123456" }, "u");
    await expect(ket.layTruyCap({})).resolves.toEqual({ baseUrl: "http://tk:8088", token: "tk_abcdef123456" });
  });

  test("chưa dán token và không có dịch vụ ký theo người xem → 503", async () => {
    await ket.luu({ baseUrl: "http://tk:8088" }, "u");
    await expect(ket.layTruyCap({})).rejects.toMatchObject({ status: 503 });
  });

  test("có token nhưng thiếu địa chỉ → 503", async () => {
    await ket.luu({ token: "tk_abcdef123456" }, "u");
    await expect(ket.layTruyCap({})).rejects.toMatchObject({ status: 503 });
  });
});

describe("thu", () => {
  const fakeHttp = (impl) => ({ get: async (url, cfg) => impl(url, cfg) });

  test("gọi fuel-settlement tháng hiện tại bằng token đã lưu, báo số dòng", async () => {
    await ket.luu({ baseUrl: "http://tk:8088", token: "tk_abcdef123456" }, "u");
    const calls = [];
    const r = await ket.thu({ http: fakeHttp((url, cfg) => (calls.push({ url, cfg }), { data: { data: { rows: [1, 2, 3] } } })) });
    expect(r).toEqual({ soDong: 3 });
    expect(calls[0].url).toBe("http://tk:8088/api/production/fuel-settlement");
    expect(calls[0].cfg.headers.Authorization).toBe("Bearer tk_abcdef123456");
    expect(calls[0].cfg.params.month).toBeGreaterThanOrEqual(1);
  });

  test("thiếu địa chỉ / token → 400; Thống kê từ chối → 400; lỗi mạng → 502", async () => {
    await expect(ket.thu()).rejects.toMatchObject({ status: 400 });
    await ket.luu({ baseUrl: "http://tk:8088" }, "u");
    await expect(ket.thu()).rejects.toMatchObject({ status: 400 });
    await ket.luu({ token: "tk_abcdef123456" }, "u");
    const deny = fakeHttp(() => { throw Object.assign(new Error("x"), { response: { status: 401 } }); });
    await expect(ket.thu({ http: deny })).rejects.toMatchObject({ status: 400, message: expect.stringContaining("từ chối token") });
    const down = fakeHttp(() => { throw new Error("ECONNREFUSED"); });
    await expect(ket.thu({ http: down })).rejects.toMatchObject({ status: 502 });
  });

  test("có req mà máy chủ không ký được token theo người xem → vẫn báo 'chưa có token' (400), không phải 503", async () => {
    await ket.luu({ baseUrl: "http://tk:8088" }, "u");
    await expect(ket.thu({ req: { userId: "u1" } })).rejects.toMatchObject({ status: 400, message: expect.stringContaining("Chưa có token") });
  });
});

describe("thu với gốc API có /api", () => {
  test("không thêm /api lần nữa", async () => {
    await ket.luu({ baseUrl: "http://h:6883/tk-api/api", token: "tkx_abcdefghijkl" }, "u");
    const calls = [];
    await ket.thu({ http: { get: async (u) => (calls.push(u), { data: { data: { rows: [] } } }) } });
    expect(calls[0]).toBe("http://h:6883/tk-api/api/production/fuel-settlement");
  });
});
