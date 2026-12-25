import { describe, it, expect } from "vitest";
import {
  importFloorConfig,
  receivingPointConfig,
  seamGroupConfig,
  unloadingPointConfig,
  warehouseExportGroupConfig,
  warehouseImportGroupConfig,
  pickupPointConfig,
  drillingPointConfig,
} from "../src/modules/catalog/configs";
import { CATALOG_MENU } from "../src/layouts/catalog-menu";
import { ROUTES } from "../src/constants/routes";

// 2026-12-09 — danh mục Nhóm kho xuất / Nhóm kho nhập / Tầng nhập + trường chọn mới ở Nơi nhận tải / Nơi dỡ tải
describe("danh mục kho xuất / kho nhập / tầng nhập", () => {
  it("3 danh mục mới giống Nhóm vỉa: mã, tên, ghi chú; đường dẫn API theo thoả thuận backend", () => {
    const shape = (c: typeof seamGroupConfig) => c.fields.map((f) => [f.key, f.type, !!f.required]);
    for (const c of [warehouseExportGroupConfig, warehouseImportGroupConfig, importFloorConfig]) {
      expect(shape(c)).toEqual(shape(seamGroupConfig));
      expect(c.breadcrumb).toEqual(["Danh mục", "Khai thác"]);
    }
    expect(warehouseExportGroupConfig.basePath).toBe("/warehouse-export-groups");
    expect(warehouseImportGroupConfig.basePath).toBe("/warehouse-import-groups");
    expect(importFloorConfig.basePath).toBe("/import-floors");
    expect(warehouseExportGroupConfig.fields.map((f) => f.label)).toEqual(["Mã nhóm kho xuất", "Nhóm kho xuất", "Ghi chú"]);
    expect(warehouseImportGroupConfig.fields.map((f) => f.label)).toEqual(["Mã nhóm kho nhập", "Nhóm kho nhập", "Ghi chú"]);
    expect(importFloorConfig.fields.map((f) => f.label)).toEqual(["Mã tầng nhập", "Tầng nhập", "Ghi chú"]);
  });

  it("Nơi nhận tải: thêm Nhóm kho xuất sau Nhóm vỉa (giữ Nhóm vỉa)", () => {
    expect(receivingPointConfig.fields.map((f) => f.key)).toEqual(["code", "name", "seamGroupId", "warehouseExportGroupId", "note"]);
    expect(receivingPointConfig.fields.find((f) => f.key === "warehouseExportGroupId")).toMatchObject({ type: "select", optionsPath: "/warehouse-export-groups" });
    expect(receivingPointConfig.title).toBe("Nơi nhận tải / Vị trí xuất");
  });

  it("Nơi dỡ tải: thêm Nhóm kho nhập + Tầng nhập trước Ghi chú; các danh mục dùng chung placeFields không đổi", () => {
    expect(unloadingPointConfig.fields.map((f) => f.key)).toEqual(["code", "name", "warehouseImportGroupId", "importFloorId", "suffix", "note"]);
    expect(unloadingPointConfig.fields.find((f) => f.key === "code")).toMatchObject({ label: "Mã nơi dỡ tải", required: true });
    expect(unloadingPointConfig.fields.find((f) => f.key === "name")).toMatchObject({ label: "Nơi dỡ tải", required: true });
    expect(unloadingPointConfig.fields.find((f) => f.key === "warehouseImportGroupId")).toMatchObject({ type: "select", optionsPath: "/warehouse-import-groups" });
    expect(unloadingPointConfig.fields.find((f) => f.key === "importFloorId")).toMatchObject({ type: "select", optionsPath: "/import-floors" });
    expect(unloadingPointConfig.title).toBe("Nơi dỡ tải / Vị trí nhập");
    expect(pickupPointConfig.fields.map((f) => f.key)).toEqual(["code", "name", "note"]);
    expect(drillingPointConfig.fields.map((f) => f.key)).toEqual(["code", "name", "note"]);
  });

  it("menu Danh mục: 3 màn mới nằm cùng nhóm Vị trí với Nơi nhận tải / Nơi dỡ tải", () => {
    const g = CATALOG_MENU.find((x) => x.items.some((i) => i.to === ROUTES.DANH_MUC.NOI_NHAN_TAI));
    expect(g?.label).toBe("Vị trí");
    const tos = g!.items.map((i) => i.to);
    expect(tos).toEqual(expect.arrayContaining(["/danh-muc/nhom-kho-xuat", "/danh-muc/nhom-kho-nhap", "/danh-muc/tang-nhap", ROUTES.DANH_MUC.NOI_DO_TAI]));
  });
});
