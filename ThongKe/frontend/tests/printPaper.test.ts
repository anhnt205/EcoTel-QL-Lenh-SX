import { describe, expect, it } from "vitest";
import { A4_LANDSCAPE_PX, A4_PORTRAIT_PX, printLayout } from "../src/lib/printPaper";

/** Nút In các báo cáo (2026-12-23): chọn khổ giấy + tỉ lệ thu theo bề ngang tờ để không mất cột bên phải. */
describe("printLayout — khổ giấy khi in tờ báo cáo", () => {
  it("tờ hẹp in khổ dọc, không thu nhỏ", () => {
    expect(printLayout(700)).toEqual({ landscape: false, zoom: 1 });
    expect(printLayout(A4_PORTRAIT_PX)).toEqual({ landscape: false, zoom: 1 });
  });

  it("tờ rộng hơn khổ dọc in khổ ngang; vừa khổ ngang thì không thu", () => {
    expect(printLayout(900)).toEqual({ landscape: true, zoom: 1 });
    expect(printLayout(A4_LANDSCAPE_PX)).toEqual({ landscape: true, zoom: 1 });
  });

  it("tờ rộng hơn khổ ngang thu nhỏ vừa bề ngang trang (không tràn)", () => {
    const { landscape, zoom } = printLayout(2094);
    expect(landscape).toBe(true);
    expect(zoom).toBe(0.5);
    expect(2094 * zoom).toBeLessThanOrEqual(A4_LANDSCAPE_PX);
  });

  it("tờ cực rộng không thu dưới 30%; bề ngang không đo được coi như khổ dọc", () => {
    expect(printLayout(20000).zoom).toBe(0.3);
    expect(printLayout(0)).toEqual({ landscape: false, zoom: 1 });
    expect(printLayout(Number.NaN)).toEqual({ landscape: false, zoom: 1 });
  });
});
