import { describe, expect, it } from "vitest";
import { aliveKey } from "../src/layouts/aliveKey";

describe("khoá giữ sống trang (KeepAliveOutlet)", () => {
  it("mọi báo cáo trong Đầu báo cáo là CÙNG một màn — chọn báo cáo khác không dựng lại danh sách", () => {
    expect(aliveKey("/bao-cao/dau-bao-cao")).toBe("/bao-cao/dau-bao-cao");
    expect(aliveKey("/bao-cao/dau-bao-cao/151")).toBe("/bao-cao/dau-bao-cao");
    expect(aliveKey("/bao-cao/dau-bao-cao/KT-1A")).toBe("/bao-cao/dau-bao-cao");
    expect(aliveKey("/bao-cao/dau-bao-cao/HD9197-1.4")).toBe("/bao-cao/dau-bao-cao");
  });
  it("các trang khác giữ khoá riêng theo đường dẫn", () => {
    expect(aliveKey("/nhap-lieu/van-tai")).toBe("/nhap-lieu/van-tai");
    expect(aliveKey("/bao-cao/thong-ke")).toBe("/bao-cao/thong-ke");
    expect(aliveKey("/bao-cao/dau-bao-cao-khac")).toBe("/bao-cao/dau-bao-cao-khac");
  });
});
