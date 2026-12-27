import { describe, expect, test } from "vitest";
import { clampZoom, fitPageZoom, fitWidthZoom, pageAt, pageCount, pageScrollTop, sheetFor } from "../src/modules/sign/pages";

describe("khung xem tờ báo cáo trình ký", () => {
  test("khổ giấy theo bề ngang tờ, giống lúc In", () => {
    expect(sheetFor(600)).toEqual({ width: 718, pageHeight: 1047 });
    expect(sheetFor(1000)).toEqual({ width: 1047, pageHeight: 718 });
    const wide = sheetFor(1396); // rộng hơn khổ ngang: in thu còn 75% => giữ bề ngang, trang cao lên theo tỉ lệ
    expect(wide.width).toBe(1396);
    expect(wide.pageHeight).toBeGreaterThan(950);
  });

  test("số trang, thu phóng vừa bề ngang / vừa trang", () => {
    const sheet = sheetFor(1000);
    expect(pageCount(100, sheet.pageHeight)).toBe(1);
    expect(pageCount(718, sheet.pageHeight)).toBe(1);
    expect(pageCount(1500, sheet.pageHeight)).toBe(3);
    expect(fitWidthZoom(2000, sheet)).toBe(1); // không phóng quá 100%
    expect(fitWidthZoom(590, sheet)).toBeCloseTo((590 - 32) / (1047 + 76), 5);
    expect(fitPageZoom(2000, 429, sheet)).toBeCloseTo((429 - 32) / (718 + 76), 5);
    expect(clampZoom(9)).toBe(2);
    expect(clampZoom(0)).toBe(0.25);
  });

  test("cuộn tới trang và nhận ra trang đang xem", () => {
    const sheet = sheetFor(1000);
    const content = 16 + 38 * 2 + 718 * 3 + 16;
    expect(pageScrollTop(1, sheet, 1)).toBe(0);
    for (const page of [1, 2]) expect(pageAt(pageScrollTop(page, sheet, 1), 500, content, sheet, 1, 3)).toBe(page);
    expect(pageAt(content - 500, 500, content, sheet, 1, 3)).toBe(3); // cuộn tới đáy là trang cuối
    expect(pageAt(0, 5000, content, sheet, 1, 3)).toBe(1);
  });
});
