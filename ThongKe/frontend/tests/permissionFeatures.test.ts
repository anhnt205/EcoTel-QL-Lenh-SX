import { existsSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { flattenPermissionFeatures } from "@/constants/permission-features";

const JAVA = "../backend/src/main/java/com/ecotel/thong_ke_cao_son/security/PermissionResources.java";

describe("danh mục phân quyền", () => {
  // mọi quyền backend có đều phải có dòng trên màn phân quyền — thiếu thì không cấp được quyền đó (chỉ chạy khi thấy mã nguồn backend)
  it.skipIf(!existsSync(JAVA))("mọi resource của PermissionResources.ALL đều có nhãn và ngược lại", () => {
    const src = readFileSync(JAVA, "utf8");
    const body = src.slice(src.indexOf("List.of("), src.indexOf(");", src.indexOf("List.of(")));
    const all = [...body.replace(/\/\/.*$/gm, "").matchAll(/"([a-z-]+)"/g)].map((m) => m[1]);
    const labelled = new Set(flattenPermissionFeatures().map((f) => f.resource));
    expect(all.filter((r) => !labelled.has(r))).toEqual([]);
    expect([...labelled].filter((r) => !all.includes(r))).toEqual([]);
  });
  it("không có dòng trùng tên trong cùng một resource", () => {
    const seen = new Set<string>();
    for (const f of flattenPermissionFeatures()) {
      const k = `${f.resource}|${f.label}`;
      expect(seen.has(k)).toBe(false);
      seen.add(k);
    }
  });
});
