import { describe, expect, it } from "vitest";
import { errorKind, groupErrors } from "../src/modules/dataentry/components/importErrorsDialog";

describe("Hộp xem đủ lỗi nạp Excel — gộp theo loại", () => {
  it("bỏ số dòng, nội dung trong nháy và đuôi '(cả … dòng của phiếu chưa cập nhật)'", () => {
    expect(errorKind("Dòng 24: Nâng tải bình quân không phải số: 'Roda' (cả 3 dòng của phiếu chưa cập nhật)")).toBe("Nâng tải bình quân không phải số: '…'");
    expect(errorKind("Dòng 39: Không tìm thấy Máy xúc 'P19.' (cả 2 dòng của phiếu chưa cập nhật)")).toBe("Không tìm thấy Máy xúc '…'");
  });
  it("đếm từng loại, nhiều nhất trước", () => {
    const g = groupErrors([
      "Dòng 2: Thời gian không hợp lệ: '1/mm/2026' (định dạng dd/MM/yyyy)",
      "Dòng 24: Nâng tải bình quân không phải số: 'Roda'",
      "Dòng 26: Nâng tải bình quân không phải số: 'Roda'",
    ]);
    expect(g[0]).toEqual({ kind: "Nâng tải bình quân không phải số: '…'", count: 2 });
    expect(g).toHaveLength(2);
  });
});
