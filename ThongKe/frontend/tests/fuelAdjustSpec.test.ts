import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { describe, expect, it } from "vitest";
import { MemoryRouter } from "react-router-dom";
import { HSDML_SPEC, HSNL_SPEC, type FuelAdjustSpec } from "../src/modules/catalog/fueladjust/fuelAdjustKeys";
import { FuelAdjustAddModal } from "../src/modules/catalog/fueladjust/FuelAdjustAddModal";

/** HS điều chỉnh NLĐM và HSDML dùng chung một màn — chốt khoá cột lưu ở máy chủ và tiêu đề bảng của từng danh mục. */
const render = (spec: FuelAdjustSpec) =>
  renderToStaticMarkup(
    createElement(QueryClientProvider, { client: new QueryClient() }, createElement(MemoryRouter, null, createElement(FuelAdjustAddModal, { spec, open: true, onClose: () => {}, onSaved: () => {} }))),
  );

describe("cột của HS điều chỉnh NLĐM và HSDML", () => {
  it("HS điều chỉnh NLĐM giữ nguyên 12 cột T<tháng>.<nhóm> + hệ số năm", () => {
    expect(HSNL_SPEC.code).toBe("HS_DIEU_CHINH_NLDM");
    expect(HSNL_SPEC.yearly).toBe(true);
    expect(HSNL_SPEC.values.map((v) => v.columnKey("CS"))).toEqual(Array.from({ length: 12 }, (_, i) => `T${i + 1}.CS`));
    const html = render(HSNL_SPEC);
    expect(html).toContain("Thêm mới HS điều chỉnh NLDM");
    expect(html).toContain("HSNL điều chỉnh (năm)");
    expect(html).toContain("Tháng 12");
  });

  it("HSDML: một hệ số mỗi nhóm khu vực, cột HS.<nhóm> — khớp khoá máy chủ tra lúc tính", () => {
    expect(HSDML_SPEC.code).toBe("HSDML");
    expect(HSDML_SPEC.values.map((v) => [v.columnKey("CS"), v.columnKey("KC")])).toEqual([["HS.CS", "HS.KC"]]);
    const html = render(HSDML_SPEC);
    expect(html).toContain("Thêm mới HSDML");
    expect(html).toContain("Chủng loại xe (NL) + Chất lượng + Phân loại");
    expect(html).not.toContain("Tháng 1");
    expect(html).not.toContain("HSNL điều chỉnh");
  });
});
