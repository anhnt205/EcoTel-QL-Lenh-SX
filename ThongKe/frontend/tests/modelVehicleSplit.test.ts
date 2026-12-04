import { describe, it, expect, vi } from "vitest";

vi.mock("@/config/api.config", () => ({ default: { get: vi.fn() } }));

import { resolveColumn, splitValues, typeCodesOf, typeKeysIn, vehiclesOfType, type ModelVehicle } from "../src/modules/catalog/model/vehicleSplit";

// 2026-12-05 — Mô hình theo SỐ XE: cột chủng loại xe tách ra từng xe
const V: ModelVehicle[] = [
  { code: "14111", typeCode: "HD785" },
  { code: "14112", typeCode: "HD785" },
  { code: "40", typeCode: "CAT777" },
  { code: "99", typeCode: "" },
];

describe("vehicleSplit", () => {
  it("nhận diện cột: số xe trước, rồi chủng loại xe (có xe); lạ → null", () => {
    expect(resolveColumn("14111", V)).toEqual({ kind: "vehicle", code: "14111" });
    expect(resolveColumn("hd785", V)).toEqual({ kind: "type", code: "HD785", vehicles: ["14111", "14112"] });
    expect(resolveColumn("XYZ", V)).toBeNull();
  });

  it("tách cột chủng loại ra từng xe; cột số xe thắng; khoá lạ giữ nguyên", () => {
    expect(splitValues({ HD785: 30, "14112": 33, CAT777: 25, OLD: 1 }, V)).toEqual({ "14111": 30, "14112": 33, "40": 25, OLD: 1 });
  });

  it("chủng loại / khoá chủng loại còn trong bảng", () => {
    expect(typeCodesOf(V)).toEqual(["CAT777", "HD785"]);
    expect(vehiclesOfType(V, "cat777")).toEqual(["40"]);
    expect(typeKeysIn(["HD785", "40", "OLD"], V)).toEqual(["HD785"]);
  });
});
