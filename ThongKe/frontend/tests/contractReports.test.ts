import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { contractByCode, contractByKey, CONTRACT_REPORTS } from "../src/modules/report/contract/contractReports";

const backend = resolve(__dirname, "../../backend/src/main");
const migration = readFileSync(resolve(backend, "resources/db/migration/V45__report_heads_hd9197_bang5.sql"), "utf8");
const pivot = readFileSync(resolve(backend, "java/com/ecotel/thong_ke_cao_son/service/PivotBuilderService.java"), "utf8");
const ids = (re: RegExp) => new Set([...pivot.matchAll(re)].map((m) => m[1]));
const DIMS = ids(/new Dim\("([A-Za-z0-9]+)"/g);
const MEASURES = ids(/new Measure\("([A-Za-z0-9]+)"/g);

describe("Bảng 5 HĐ 9197 — 13 biểu mẫu báo cáo", () => {
  it("đủ 13 mã, khớp đúng các mã migration V45 tạo, khoá lưu không trùng", () => {
    const sqlCodes = [...migration.matchAll(/'(HD9197-\d\.\d)'/g)].map((m) => m[1]);
    expect(sqlCodes).toHaveLength(13);
    expect(CONTRACT_REPORTS.map((r) => r.code)).toEqual(sqlCodes);
    expect(new Set(CONTRACT_REPORTS.map((r) => r.key)).size).toBe(13);
  });

  it("8 biểu ở thư mục I (P.ĐKSX), 5 biểu ở thư mục II (công trường, phân xưởng)", () => {
    expect(migration.match(/'I\. Biểu mẫu báo cáo của Phòng Điều khiển sản xuất \(P\.ĐKSX\)'/g)).toHaveLength(8);
    expect(migration.match(/'II\. Biểu mẫu báo cáo của công trường, phân xưởng'/g)).toHaveLength(5);
  });

  it("biểu dựng sẵn chỉ dùng trường / cột số mà máy chủ Báo cáo động có (không gửi trường lạ)", () => {
    expect(DIMS.size).toBeGreaterThan(10);
    for (const r of CONTRACT_REPORTS.filter((x) => x.kind === "dynamic")) {
      const l = r.layout!;
      for (const d of [...l.rows, ...Object.keys(l.filters)]) expect(DIMS, `${r.code}: ${d}`).toContain(d);
      for (const m of l.measures) expect(MEASURES, `${r.code}: ${m}`).toContain(m);
    }
  });

  it("biểu chưa có dữ liệu chỉ có khung cột và ghi rõ phần thiếu; mỗi biểu đều nói nguồn số liệu", () => {
    for (const r of CONTRACT_REPORTS) {
      expect(r.source.length).toBeGreaterThan(0);
      if (r.kind === "template") {
        expect(r.columns!.length).toBeGreaterThan(2);
        expect(r.missing).toBeTruthy();
      }
      if (r.kind === "embed") expect(r.embed).toBeTruthy();
    }
  });

  it("tra theo mã không phân biệt hoa thường / khoảng trắng, tra theo khoá", () => {
    expect(contractByCode(" hd9197-1.4 ")?.key).toBe("hd9197-1-4");
    expect(contractByKey("hd9197-2-4")?.embed).toBe("nhienLieu");
    expect(contractByCode("SOAT-CD")).toBeUndefined();
  });
});
