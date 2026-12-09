import { describe, it, expect } from "vitest";
import { CO_KHI_CONFIG, ENTRY_CONFIGS, ENTRY_TYPE_KEY, KHOAN_CONFIG, SANG_TUYEN_CONFIG, variantConfigOf, type EntryConfig } from "../src/modules/deptentry/entryConfigs";
import {
  asCopy,
  buildColumns,
  canonShift,
  chunk,
  applyComputed,
  applyDerived,
  deriveRequestOf,
  deriveSigOf,
  hasComputed,
  configProblems,
  deriveMapsOf,
  overrideDerived,
  seedDerivedSeen,
  dateOfRow,
  defaultHiddenKeys,
  entryToRow,
  excelCellValue,
  fieldOptions,
  headerLookup,
  isBlankRow,
  isoToDMY,
  newRow,
  optionsOf,
  parseDateLoose,
  parseNumber,
  pastePatch,
  rowFromExcelRecord,
  rowProblems,
  rowToPayload,
  shiftIdOf,
  shiftOptionsOf,
  type RowCtx,
} from "../src/modules/deptentry/entryLogic";

// 2026-12-09 — Nhập liệu phân xưởng: logic thuần (cấu hình → cột, dòng nhập ↔ payload máy chủ, kiểm dòng, đọc dòng Excel)

// cấu hình mẫu một loại (độc lập với trường thật của các màn, để test logic chung không phải sửa mỗi khi đổi trường)
const cfg: EntryConfig = {
  slug: "sang-tuyen",
  name: "Mẫu",
  title: "T",
  tableTitle: "T",
  filePrefix: "mau",
  route: "/x",
  resource: "entry-sang-tuyen",
  fields: [
    { key: "vehicleNo", label: "Số xe", type: "select", source: "vehicles" },
    { key: "cargoType", label: "Chủng loại hàng", type: "select", source: "cargoTypes" },
    { key: "receivingPoint", label: "Nơi nhận tải", type: "select", source: "receivingPoints" },
    { key: "weightTon", label: "Khối lượng (tấn)", type: "number" },
  ],
};
const ctx: RowCtx = {
  shifts: [
    { value: "1", label: "Ca 1" },
    { value: "2", label: "Ca 2" },
  ],
  opts: {
    vehicleNo: [
      { value: "XE01", label: "XE01 - Xe tải 1" },
      { value: "XE02", label: "XE02 - Xe tải 2" },
    ],
    cargoType: [{ value: "THAN", label: "THAN - Than cục" }],
    receivingPoint: [{ value: "V1", label: "V1 - Vỉa 1" }],
  },
};
const okRow = () => newRow(cfg, { year: "2026", month: "12", day: "9", shift: "1", vehicleNo: "XE01", cargoType: "THAN", receivingPoint: "V1", weightTon: "12,5" });

describe("cấu hình nhập liệu phân xưởng", () => {
  it("3 cấu hình hợp lệ: khoá trường không trùng / không trùng cột cố định, ô chọn có nguồn", () => {
    for (const c of ENTRY_CONFIGS) {
      expect(configProblems(c), c.slug).toEqual([]);
      for (const v of c.variants ?? []) expect(configProblems(variantConfigOf(c, v.label)), `${c.slug}/${v.id}`).toEqual([]);
    }
    expect(ENTRY_CONFIGS.map((c) => c.slug)).toEqual(["sang-tuyen", "khoan", "co-khi"]);
  });

  it("Sàng tuyển tiêu thụ: loại 'Nhập chuyển tải' đúng thứ tự trường chủ dự án chốt, nguồn danh mục đúng", () => {
    const v = variantConfigOf(SANG_TUYEN_CONFIG, "Nhập chuyển tải");
    expect(v.fields.map((f) => f.label)).toEqual([
      "Máy xúc", "Chủng loại hàng", "Số xe", "Số chuyến", "Khu vực xúc", "Vị trí xuất", "Vị trí nhập",
      "Nhóm kho xuất", "Nhóm kho nhập", "Tầng nhập", "Trừ vơi (m3)", "Trừ vơi (tấn)", "KL qua cân/TĐ (tấn)",
      "Chủng loại xe", "Mô hình", "Tỷ trọng (QA)", "Tỷ trọng (Không QA)", "Tổng m3", "Tổng tấn (QA)", "Tấn (TT)", "Trọng tải TT", "ĐVQL xe", "ĐVQL máy",
    ]);
    const src = Object.fromEntries(v.fields.filter((f) => f.source).map((f) => [f.key, f.source]));
    expect(src).toMatchObject({ fromPoint: "receivingPoints", toPoint: "unloadingPoints", excavator: "excavators", vehicleNo: "vehicles" });
    // 2026-12-09: 3 ô trước là ô gõ chữ, nay chọn từ danh mục Nhóm kho xuất / Nhóm kho nhập / Tầng nhập
    expect(src).toMatchObject({ fromWarehouseGroup: "warehouseExportGroups", toWarehouseGroup: "warehouseImportGroups", toFloor: "importFloors" });
    expect(v.fields.filter((f) => ["fromWarehouseGroup", "toWarehouseGroup", "toFloor"].includes(f.key)).every((f) => f.type === "select")).toBe(true);
    expect(buildColumns(v).slice(0, 4).map((c) => c.label)).toEqual(["Năm", "Tháng", "Ngày", "Ca"]);
    expect(SANG_TUYEN_CONFIG.variants?.map((x) => x.label)).toEqual(["Nhập chuyển tải", "Nhập Than SX & SPNT"]);
    expect(variantConfigOf(SANG_TUYEN_CONFIG, "Nhập Than SX & SPNT").fields.map((f) => f.label)).toEqual([
      "Máy xúc", "Chủng loại hàng", "Số xe", "Số chuyến", "Số cân", "Nơi dỡ tải", "Trừ vơi (m3)", "Trừ vơi (tấn)", "Chủng loại xe", "Mô hình", "Tổng m3", "Tổng tấn (QA)", "ĐVQL xe", "ĐVQL máy",
    ]);
  });

  it("màn nhiều loại: mỗi loại một tab — khoá lưu riêng, ghi tên loại vào data, lọc tab theo entryType", () => {
    const v1 = variantConfigOf(SANG_TUYEN_CONFIG, "Nhập chuyển tải");
    const v2 = variantConfigOf(SANG_TUYEN_CONFIG, "Nhập Than SX & SPNT");
    expect(v1).toBe(variantConfigOf(SANG_TUYEN_CONFIG, "Nhập chuyển tải")); // ổn định → bảng không dựng lại
    expect(v1.storeKey).not.toBe(v2.storeKey);
    expect(variantConfigOf(SANG_TUYEN_CONFIG, "không có")).toBe(v1); // tên lạ → loại đầu
    const row = newRow(v1, { year: "2026", month: "12", day: "9", shift: "1", tripCount: "3", weighedTon: "10,5" });
    expect(rowToPayload(v1, row, { shifts: ctx.shifts, opts: {} }, 5).data).toEqual({ [ENTRY_TYPE_KEY]: "Nhập chuyển tải", tripCount: 3, weighedTon: 10.5 });
    expect(variantConfigOf(KHOAN_CONFIG)).toBe(KHOAN_CONFIG); // màn một loại giữ nguyên
  });

  it("tự điền Nhóm kho / Tầng theo Vị trí: bảng dựng từ danh mục, chỉ điền khi ô nguồn ĐỔI, dòng có sẵn không bị đè", () => {
    const v = variantConfigOf(SANG_TUYEN_CONFIG, "Nhập chuyển tải");
    const maps = deriveMapsOf(v, {
      receivingPoints: [{ id: 1, code: "Cảng - HC", name: "Cảng - HC", warehouseExportGroupId: 7 }, { id: 2, code: "X", name: "X" }],
      warehouseExportGroups: [{ id: 7, code: "Cảng", name: "Cảng" }],
      unloadingPoints: [{ id: 5, code: "Kho Sàng 1", name: "Kho Sàng 1", warehouseImportGroupId: 3, importFloorId: 9 }],
      warehouseImportGroups: [{ id: 3, code: "Sàng 1", name: "Sàng 1" }],
      importFloors: [{ id: 9, code: "Tầng Sàng 1", name: "Tầng Sàng 1" }],
    });
    expect(maps.fromWarehouseGroup.get("cảng - hc")).toBe("Cảng");
    expect(maps.fromWarehouseGroup.has("x")).toBe(false); // chưa gắn nhóm → không điền
    expect(maps.toWarehouseGroup.get("kho sàng 1")).toBe("Sàng 1");
    expect(maps.toFloor.get("kho sàng 1")).toBe("Tầng Sàng 1");

    const seen = new Map<string, string>();
    const existing = newRow(v, { toPoint: "Kho Sàng 1", toWarehouseGroup: "Khác" });
    seedDerivedSeen(v, seen, [existing]);
    expect(applyDerived(v, maps, seen, [existing])).toBeNull(); // dòng đang sửa: không đè giá trị có sẵn
    const edited = { ...existing, toPoint: "Kho Sàng 1 " }; // cùng giá trị sau trim → vẫn không đổi
    expect(applyDerived(v, maps, seen, [edited])).toBeNull();
    const changed = { ...existing, toPoint: "kho sàng 1" };
    const out = applyDerived(v, maps, seen, [changed]);
    expect(out?.[0]).toMatchObject({ toWarehouseGroup: "Sàng 1", toFloor: "Tầng Sàng 1" });
    expect(applyDerived(v, maps, seen, out!)).toBeNull(); // ổn định, không lặp
    // ô đích chỉ đọc: đổi sang vị trí không có nhóm / xoá vị trí thì XOÁ ô đích, không để giá trị cũ
    const unknown = applyDerived(v, maps, seen, [{ ...out![0], toPoint: "Vị trí lạ" }]);
    expect(unknown?.[0]).toMatchObject({ toWarehouseGroup: "", toFloor: "" });
    const cleared = applyDerived(v, maps, seen, [{ ...out![0], toPoint: "" }]);
    expect(cleared?.[0]).toMatchObject({ toWarehouseGroup: "", toFloor: "" });
    const fresh = newRow(v, { fromPoint: "Cảng - HC" }); // dòng mới (dán) có nguồn → điền
    expect(applyDerived(v, maps, new Map(), [fresh])?.[0].fromWarehouseGroup).toBe("Cảng");
    // Excel: giá trị trong file bị bỏ qua, luôn theo Vị trí
    expect(overrideDerived(v, maps, newRow(v, { toPoint: "Kho Sàng 1", toFloor: "Nhập tay" }))).toMatchObject({ toWarehouseGroup: "Sàng 1", toFloor: "Tầng Sàng 1" });
    expect(overrideDerived(v, maps, newRow(v, { toPoint: "Vị trí lạ", toFloor: "Nhập tay" })).toFloor).toBe("");
    // cột suy luận được đánh dấu để biểu hiển thị chỉ đọc
    const flags = Object.fromEntries(buildColumns(v).map((c) => [c.key, !!c.derived]));
    expect(flags).toMatchObject({ fromWarehouseGroup: true, toWarehouseGroup: true, toFloor: true, fromPoint: false, toPoint: false });
  });

  it("Chủng loại xe / ĐVQL xe / ĐVQL máy tự điền theo Số xe, Máy xúc như Vận tải (tên đơn vị, chủng loại xe rồi mới tới vật liệu)", () => {
    const v = variantConfigOf(SANG_TUYEN_CONFIG, "Nhập chuyển tải");
    const maps = deriveMapsOf(v, {
      vehicles: [
        { id: 1, code: "473", name: "Xe 473", departmentName: "PXVT 1", vehicleTypeName: "CAT773E" },
        { id: 2, code: "99", name: "Xe 99", departmentName: "PXVT 2", vehicleTypeName: "", materialName: "Than" },
      ],
      excavators: [{ id: 3, code: "MX1", name: "Máy 1", departmentName: "PXMX" }],
    } as never);
    expect(maps.vehicleType.get("473")).toBe("CAT773E");
    expect(maps.vehicleType.get("99")).toBe("Than"); // không có chủng loại xe → vật liệu (như Vận tải)
    expect(maps.vehicleDept.get("473")).toBe("PXVT 1");
    expect(maps.excavatorDept.get("mx1")).toBe("PXMX");
    const out = applyDerived(v, maps, new Map(), [newRow(v, { vehicleNo: "473", excavator: "MX1" })]);
    expect(out?.[0]).toMatchObject({ vehicleType: "CAT773E", vehicleDept: "PXVT 1", excavatorDept: "PXMX" });
  });

  it("ô máy chủ tính (Mô hình, Tỷ trọng, Tổng): đánh dấu chỉ đọc, chữ ký theo đầu vào, kết quả ghi vào ô và null → trống", () => {
    const v = variantConfigOf(SANG_TUYEN_CONFIG, "Nhập chuyển tải");
    expect(hasComputed(v)).toBe(true);
    expect(hasComputed(KHOAN_CONFIG)).toBe(false);
    const flags = Object.fromEntries(buildColumns(v).map((c) => [c.key, !!c.derived]));
    expect(flags).toMatchObject({ model: true, densityQa: true, densityNoQa: true, totalM3: true, totalTonQa: true, vehicleType: true, loadTt: true, tonTt: true, tripCount: false, deductM3: false });
    const r = newRow(v, { year: "2026", month: "12", day: "10", cargoType: "THAN-A", vehicleNo: "473", tripCount: "8", deductM3: "3,5" });
    expect(deriveRequestOf(r, v)).toMatchObject({ reportDate: "2026-12-10", cargoType: "THAN-A", vehicleNo: "473", tripCount: 8, deduction: 3.5, weighedTon: null });
    // yêu cầu gửi máy chủ: chế độ theo tab (tab Than SX có Số cân), kèm Trừ vơi (tấn) / KL qua cân / Số cân
    expect(deriveRequestOf(newRow(v, { deductTon: "4", weighedTon: "55,5" }), v)).toMatchObject({ mode: "CHUYEN_TAI", deductionTon: 4, weighedTon: 55.5, scaleNo: null });
    const sx = variantConfigOf(SANG_TUYEN_CONFIG, "Nhập Than SX & SPNT");
    expect(deriveRequestOf(newRow(sx, { scaleNo: "77,7", deductTon: "1" }), sx)).toMatchObject({ mode: "THAN_SX", scaleNo: 77.7, deductionTon: 1 });
    expect(deriveSigOf(sx, { ...newRow(sx, { year: "2026", month: "12", day: "10", cargoType: "A" }), deductTon: "1" })).not.toBe(deriveSigOf(sx, newRow(sx, { year: "2026", month: "12", day: "10", cargoType: "A" })));
    expect(deriveSigOf(v, newRow(v, {}))).toBe(""); // dòng trống: không gọi máy chủ
    const sig = deriveSigOf(v, r);
    expect(deriveSigOf(v, { ...r, model: "99", note: "x" })).toBe(sig); // ô đầu ra / ghi chú không đổi chữ ký
    expect(deriveSigOf(v, { ...r, tripCount: "9" })).not.toBe(sig);
    const filled = applyComputed(v, r, { model: 12.5, densityQa: 1.4, densityNoQa: null, totalM3: null, totalTonQa: 100, loadTt: 17.5, tonTt: 140 });
    expect(filled).toMatchObject({ model: "12.5", densityQa: "1.4", densityNoQa: "", totalM3: "", totalTonQa: "100", loadTt: "17.5", tonTt: "140" });
    expect(applyComputed(v, filled, { model: 12.5, densityQa: 1.4, totalTonQa: 100, loadTt: 17.5, tonTt: 140 })).toBe(filled); // không đổi → cùng đối tượng
    expect(applyComputed(v, filled, undefined)).toMatchObject({ model: "", totalTonQa: "" });
  });

  it("ô Chủng loại hàng luôn hiện «mã - tên» kể cả mã trùng tên; nguồn khác vẫn gộp khi trùng", () => {
    const items = [{ code: "Nomin.", name: "Đất nổ mìn" }, { code: "Dat da lan B43", name: "Dat da lan B43" }];
    expect(optionsOf(items, true).map((o) => o.label)).toEqual(["Nomin. - Đất nổ mìn", "Dat da lan B43 - Dat da lan B43"]);
    expect(optionsOf(items).map((o) => o.label)).toEqual(["Nomin. - Đất nổ mìn", "Dat da lan B43"]);
    expect(optionsOf(items, true).map((o) => o.value)).toEqual(["Nomin.", "Dat da lan B43"]); // giá trị lưu vẫn là mã
  });

  it("slug / route / resource khớp thoả thuận với backend và không trùng nhau", () => {
    expect(SANG_TUYEN_CONFIG).toMatchObject({ slug: "sang-tuyen", route: "/nhap-lieu/sang-tuyen-tieu-thu", resource: "entry-sang-tuyen" });
    expect(KHOAN_CONFIG).toMatchObject({ slug: "khoan", route: "/nhap-lieu/khoan", resource: "entry-khoan" });
    expect(CO_KHI_CONFIG).toMatchObject({ slug: "co-khi", route: "/nhap-lieu/co-khi-cau-duong", resource: "entry-co-khi" });
    expect(new Set(ENTRY_CONFIGS.map((c) => c.route)).size).toBe(3);
  });

  it("bắt lỗi cấu hình sai (khoá trùng, trùng cột cố định, ô chọn thiếu nguồn)", () => {
    const bad: EntryConfig = {
      ...cfg,
      fields: [
        { key: "a", label: "A", type: "text" },
        { key: "a", label: "A2", type: "text" },
        { key: "note", label: "N", type: "text" },
        { key: "s", label: "S", type: "select" },
      ],
    };
    expect(configProblems(bad)).toEqual(['khoá "a" bị trùng', 'khoá "note" trùng cột cố định', 'ô chọn "s" thiếu source/options']);
  });
});

describe("cột theo cấu hình", () => {
  it("thứ tự: Năm, Tháng, Ngày, Ca, các trường, Ghi chú; Năm/Tháng/Ngày/Ca bắt buộc", () => {
    const cols = buildColumns(cfg);
    expect(cols.map((c) => c.key)).toEqual(["year", "month", "day", "shift", "vehicleNo", "cargoType", "receivingPoint", "weightTon", "note"]);
    expect(cols.map((c) => c.kind)).toEqual(["year", "month", "day", "shift", "combo", "combo", "combo", "num", "note"]);
    expect(cols.slice(0, 4).every((c) => c.req)).toBe(true);
    expect(cols.at(-1)?.label).toBe("Ghi chú");
  });

  it("trường defaultHidden ẩn sẵn, trừ trường bắt buộc", () => {
    const c: EntryConfig = {
      ...cfg,
      fields: [
        { key: "a", label: "A", type: "text", defaultHidden: true },
        { key: "b", label: "B", type: "text", defaultHidden: true, required: true },
      ],
    };
    expect(defaultHiddenKeys(c)).toEqual(["a"]);
    expect(buildColumns(c).find((x) => x.key === "b")?.hidden).toBe(false);
  });

  it("lựa chọn ô chọn: giá trị = mã, nhãn = 'mã - tên'; trùng mã chỉ giữ mục đầu; xe thiếu mã lấy số xe", () => {
    expect(optionsOf([{ code: "XE01", name: "Xe 1" }, { code: "XE01", name: "trùng" }, { code: "", vehicleNumber: "29C-1", name: "Xe 2" }, { name: "Chỉ tên" }, { code: "A", name: "A" }])).toEqual([
      { value: "XE01", label: "XE01 - Xe 1" },
      { value: "29C-1", label: "29C-1 - Xe 2" },
      { value: "Chỉ tên", label: "Chỉ tên" },
      { value: "A", label: "A" },
    ]);
    const c: EntryConfig = { ...cfg, fields: [{ key: "k", label: "K", type: "select", options: ["Đạt", "Không đạt"] }, { key: "v", label: "V", type: "select", source: "vehicles" }] };
    expect(fieldOptions(c, { vehicles: [{ value: "X", label: "X" }] })).toEqual({ k: [{ value: "Đạt", label: "Đạt" }, { value: "Không đạt", label: "Không đạt" }], v: [{ value: "X", label: "X" }] });
  });
});

describe("ca", () => {
  const shifts = [{ id: 7, name: "Ca 2" }, { id: 5, name: 1 }, { id: 9, name: "3" }];
  it("danh mục ca sắp tăng dần, nhãn 'Ca N'; tra id theo '1' hoặc 'Ca 1'", () => {
    expect(shiftOptionsOf(shifts)).toEqual([{ value: "1", label: "Ca 1" }, { value: "2", label: "Ca 2" }, { value: "3", label: "Ca 3" }]);
    expect(shiftIdOf(shifts, "2")).toBe(7);
    expect(shiftIdOf(shifts, "Ca 1")).toBe(5);
    expect(shiftIdOf(shifts, "9")).toBeUndefined();
  });
  it("quy chữ gõ/dán về giá trị ca", () => {
    expect(canonShift(ctx.shifts, "ca 2")).toBe("2");
    expect(canonShift(ctx.shifts, "Ca 1")).toBe("1");
    expect(canonShift(ctx.shifts, "x")).toBe("x");
  });
});

describe("số / ngày", () => {
  it("parseNumber nhận dấu phẩy thập phân kiểu Việt và cả hai dấu", () => {
    expect(parseNumber("12,5")).toBe(12.5);
    expect(parseNumber("12.5")).toBe(12.5);
    expect(parseNumber("1.234,5")).toBe(1234.5);
    expect(parseNumber("1,234.5")).toBe(1234.5);
    expect(parseNumber(" -3 ")).toBe(-3);
    expect(parseNumber("")).toBeNull();
    expect(parseNumber("abc")).toBeNull();
    expect(parseNumber("1,2,3")).toBeNull();
  });
  it("parseDateLoose nhận dd/MM/yyyy, yyyy-MM-dd, số sê-ri Excel; từ chối ngày sai", () => {
    expect(parseDateLoose("9/12/2026")).toBe("2026-12-09");
    expect(parseDateLoose("09-12-2026")).toBe("2026-12-09");
    expect(parseDateLoose("2026-12-09")).toBe("2026-12-09");
    expect(parseDateLoose("45000")).toBe("2023-03-15");
    expect(parseDateLoose("30/02/2026")).toBeNull();
    expect(parseDateLoose("9/12/26")).toBeNull();
    expect(parseDateLoose("abc")).toBeNull();
    expect(isoToDMY("2026-12-09")).toBe("09/12/2026");
  });
  it("dateOfRow ghép Năm/Tháng/Ngày thành ISO, ngày không tồn tại → rỗng", () => {
    expect(dateOfRow({ year: "2026", month: "2", day: "5" })).toBe("2026-02-05");
    expect(dateOfRow({ year: "2026", month: "2", day: "30" })).toBe("");
    expect(dateOfRow({ year: "2026", month: "", day: "5" })).toBe("");
  });
});

describe("kiểm từng dòng", () => {
  it("dòng đầy đủ không lỗi", () => {
    expect(rowProblems(cfg, okRow(), ctx)).toEqual([]);
  });
  it("thiếu Ngày/Ca → báo 'thiếu', đánh dấu missing (chỉ báo khi bấm Xác nhận)", () => {
    const p = rowProblems(cfg, newRow(cfg, { year: "2026", month: "12" }), ctx);
    expect(p).toEqual([
      { keys: ["day"], msg: "thiếu Ngày", missing: true },
      { keys: ["shift"], msg: "thiếu Ca", missing: true },
    ]);
  });
  it("giá trị sai báo ngay: số, ngày, mã không có trong danh mục, ca lạ", () => {
    const r = { ...okRow(), day: "31", month: "2", weightTon: "abc", vehicleNo: "ZZ", shift: "9" };
    const msgs = rowProblems(cfg, r, ctx).map((x) => x.msg);
    expect(msgs).toContain("Năm/Tháng/Ngày không hợp lệ (31/2/2026)");
    expect(msgs).toContain("Ca: «9» không có trong danh mục");
    expect(msgs).toContain("Khối lượng (tấn): «abc» không phải số");
    expect(msgs.some((m) => m.startsWith("Số xe: «ZZ» không có trong danh mục"))).toBe(true);
  });
  it("nhận ô chọn theo MÃ hoặc TÊN (không phân biệt hoa thường/dấu)", () => {
    expect(rowProblems(cfg, { ...okRow(), vehicleNo: "xe01" }, ctx)).toEqual([]);
    expect(rowProblems(cfg, { ...okRow(), vehicleNo: "Xe tải 2" }, ctx)).toEqual([]);
  });
  it("trường bắt buộc để trống → thiếu", () => {
    const c: EntryConfig = { ...cfg, fields: [{ key: "x", label: "Số giờ", type: "number", required: true }] };
    expect(rowProblems(c, { ...newRow(c, { year: "2026", month: "1", day: "2", shift: "1" }) }, ctx)).toEqual([{ keys: ["x"], msg: "thiếu Số giờ", missing: true }]);
  });
  it("dòng chưa nhập phần dữ liệu = dòng trống (bỏ qua khi lưu); có Ghi chú thì không trống", () => {
    expect(isBlankRow(cfg, newRow(cfg, { day: "3", shift: "1" }))).toBe(true);
    expect(isBlankRow(cfg, newRow(cfg, { note: "x" }))).toBe(false);
    expect(isBlankRow(cfg, newRow(cfg, { weightTon: "1" }))).toBe(false);
  });
});

describe("dòng ↔ payload máy chủ", () => {
  it("tạo mới: ô chọn lưu MÃ, số là số, ô trống bỏ khỏi data, Ghi chú trống bỏ", () => {
    const r = { ...okRow(), vehicleNo: "xe tải 1", cargoType: "", receivingPoint: "v1" };
    expect(rowToPayload(cfg, r, ctx, 5)).toEqual({ reportDate: "2026-12-09", shiftId: 5, data: { vehicleNo: "XE01", receivingPoint: "V1", weightTon: 12.5 } });
    expect(rowToPayload(cfg, { ...r, note: "  ghi chú " }, ctx, 5).note).toBe("ghi chú");
  });
  it("sửa (PUT): ô trống gửi null để xoá giá trị cũ, Ghi chú luôn gửi", () => {
    const r = { ...okRow(), cargoType: "", weightTon: "" };
    const p = rowToPayload(cfg, r, ctx, 5, true);
    expect(p.data).toEqual({ vehicleNo: "XE01", cargoType: null, receivingPoint: "V1", weightTon: null });
    expect(p.note).toBe("");
  });
  it("ô tích luôn là true/false; ô ngày đổi về ISO", () => {
    const c: EntryConfig = { ...cfg, fields: [{ key: "ok", label: "Đạt", type: "checkbox" }, { key: "d", label: "Hạn", type: "date" }] };
    const r = newRow(c, { year: "2026", month: "1", day: "2", shift: "1", ok: "1", d: "5/1/2026" });
    expect(rowToPayload(c, r, { opts: {}, shifts: ctx.shifts }, 1).data).toEqual({ ok: true, d: "2026-01-05" });
    expect(rowToPayload(c, { ...r, ok: "", d: "" }, { opts: {}, shifts: ctx.shifts }, 1).data).toEqual({ ok: false });
  });
  it("bản ghi máy chủ → dòng → payload giữ nguyên nội dung (Sửa không làm mất dữ liệu)", () => {
    const e = { id: 77, reportDate: "2026-12-09", shiftId: 5, shiftName: "Ca 1", note: "n", data: { vehicleNo: "XE02", weightTon: 3.25, extra: "x" } };
    const row = entryToRow(cfg, e);
    expect(row).toMatchObject({ _entryId: "77", year: "2026", month: "12", day: "9", shift: "1", note: "n", vehicleNo: "XE02", weightTon: "3.25", cargoType: "" });
    expect(rowToPayload(cfg, row, ctx, 5, true)).toEqual({
      reportDate: "2026-12-09",
      shiftId: 5,
      note: "n",
      data: { vehicleNo: "XE02", cargoType: null, receivingPoint: null, weightTon: 3.25 },
    });
  });
  it("sao chép bỏ mã bản ghi và đổi mã dòng", () => {
    const row = entryToRow(cfg, { id: 1, reportDate: "2026-12-09", shiftName: "Ca 2", data: {} });
    const copy = asCopy(row);
    expect(copy._entryId).toBeUndefined();
    expect(copy._id).not.toBe(row._id);
    expect(copy.shift).toBe("2");
  });
  it("chia lô", () => {
    expect(chunk([1, 2, 3, 4, 5], 2)).toEqual([[1, 2], [3, 4], [5]]);
    expect(chunk([], 3)).toEqual([]);
  });
});

describe("dán và Excel", () => {
  const cols = buildColumns(cfg);
  const col = (k: string) => cols.find((c) => c.key === k)!;
  it("dán: ca, ô chọn theo mã/tên, số, ngày", () => {
    expect(pastePatch(col("shift"), "Ca 2", ctx)).toEqual({ shift: "2" });
    expect(pastePatch(col("vehicleNo"), "xe01", ctx, ctx.opts.vehicleNo)).toEqual({ vehicleNo: "XE01" });
    expect(pastePatch(col("day"), "09", ctx)).toEqual({ day: "9" });
    expect(pastePatch(col("weightTon"), "1,5", ctx)).toEqual({ weightTon: "1,5" });
    const d: EntryConfig = { ...cfg, fields: [{ key: "d", label: "D", type: "date" }, { key: "c", label: "C", type: "checkbox" }] };
    expect(pastePatch(buildColumns(d).find((x) => x.key === "d")!, "5/1/2026", ctx)).toEqual({ d: "05/01/2026" });
    expect(pastePatch(buildColumns(d).find((x) => x.key === "c")!, "Có", ctx)).toEqual({ c: "1" });
    expect(pastePatch(buildColumns(d).find((x) => x.key === "c")!, "không", ctx)).toEqual({ c: "" });
  });

  it("đọc dòng Excel theo TIÊU ĐỀ (không theo vị trí), bỏ qua cột lạ, số/ngày kiểu Excel", () => {
    const lookup = headerLookup(cfg);
    const { row, any } = rowFromExcelRecord(cfg, { "Ghi chú": "ok", Ngày: 9, Tháng: 12, Năm: 2026, Ca: "Ca 1", "Khối lượng (tấn)": 12.5, "Số xe": "xe tải 1", "Cột lạ": "bỏ", "Chủng loại hàng": "" }, lookup, ctx);
    expect(any).toBe(true);
    expect(row).toMatchObject({ year: "2026", month: "12", day: "9", shift: "1", vehicleNo: "XE01", weightTon: "12.5", note: "ok", cargoType: "" });
    expect(rowProblems(cfg, row, ctx)).toEqual([]);
  });
  it("tiêu đề bỏ dấu / có dấu * vẫn nhận; dòng toàn ô trống = bỏ qua", () => {
    const lookup = headerLookup(cfg);
    expect(rowFromExcelRecord(cfg, { "NAM *": 2026, "ngay": 1 }, lookup, ctx).row).toMatchObject({ year: "2026", day: "1" });
    expect(rowFromExcelRecord(cfg, { Năm: "", Ngày: "", "Cột lạ": "x" }, lookup, ctx).any).toBe(false);
  });

  it("xuất Excel: số lấy giá trị thật, năm/tháng/ngày là số, còn lại là chữ máy chủ tính", () => {
    expect(excelCellValue(col("weightTon"), { weightTon: "12,5" }, { weightTon: 12.5 })).toBe(12.5);
    expect(excelCellValue(col("weightTon"), { weightTon: "1.234,5" }, {})).toBe(1234.5);
    expect(excelCellValue(col("year"), { year: "2026" }, undefined)).toBe(2026);
    expect(excelCellValue(col("vehicleNo"), { vehicleNo: "XE01" }, undefined)).toBe("XE01");
    expect(excelCellValue(col("note"), undefined, undefined)).toBe("");
  });
});

describe("buildProductionPivot (tab Sản lượng)", () => {
  it("gom Máy xúc → Ca với dòng tổng theo Ca, theo Máy xúc và Tổng cộng", async () => {
    const { buildProductionPivot } = await import("../src/modules/deptentry/entryLogic");
    const l = (excavator: string, shift: number | null, cargo: string, from: string, to: string, tonQa: number | null) => ({ excavator, shift, cargoType: cargo, fromPoint: from, toPoint: to, tonQa, entries: 1 });
    const rows = buildProductionPivot([
      l("V12.", 2, "Than A", "ĐB", "Bãi 33", 390.915),
      l("V12.", 1, "Than A", "ĐB", "Tuyến KC", 1303.05),
      l("V12.", 1, "Than A", "ĐB", "Bãi 33", 513.555),
      l("V10.", 1, "Than B", "Bãi 33", "KC2", null),
    ]);
    expect(rows.map((r) => r.kind)).toEqual(["detail", "shift", "excavator", "detail", "detail", "shift", "detail", "shift", "excavator", "grand"]);
    expect(rows[0].excavatorLabel).toBe("V10.");
    expect(rows[2]).toMatchObject({ excavatorLabel: "V10. Total", ton: 0 });
    expect(rows[3]).toMatchObject({ excavatorLabel: "V12.", shiftLabel: "1", toPoint: "Bãi 33" }); // sắp theo vị trí nhập
    expect(rows[5]).toMatchObject({ shiftLabel: "1 Total", ton: 1816.605 });
    expect(rows[8]).toMatchObject({ excavatorLabel: "V12. Total", ton: 2207.52 });
    expect(rows[9]).toMatchObject({ excavatorLabel: "Tổng cộng", ton: 2207.52 });
  });
  it("không có dòng → rỗng", async () => {
    const { buildProductionPivot } = await import("../src/modules/deptentry/entryLogic");
    expect(buildProductionPivot([])).toEqual([]);
  });
});
