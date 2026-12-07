const { matchShiftIds } = require("../services/shiftFilter");

// Shift.name là SỐ (1, 2, 3). Trước đây lọc cột Ca đưa regex vào Shift.find({ name: regex }) → Mongoose
// "Cast to Number failed" → API /api/orders trả 500 (2026-12-07, khi thêm ô lọc Ca trên thanh lọc bảng lệnh).
const fakeShift = (docs) => ({
  find: (cond) => {
    // giả lập đúng hành vi lỗi cũ: nếu ai đó lại đưa điều kiện vào name thì test phải bắt được
    if (cond && Object.keys(cond).length) throw new Error("không được lọc name trong Mongo (Shift.name là số)");
    return { lean: async () => docs };
  },
});
const SHIFTS = [
  { _id: "s1", name: 1 },
  { _id: "s2", name: 2 },
  { _id: "s3", name: 3 },
];

describe("lọc lệnh theo Ca (tên ca kiểu số)", () => {
  test("tick 1 ca (shift__in=[\"1\"])", async () => {
    expect(await matchShiftIds(fakeShift(SHIFTS), /^(?:1)$/i)).toEqual(["s1"]);
  });

  test("tick nhiều ca (shift__in=[\"1\",\"3\"])", async () => {
    expect(await matchShiftIds(fakeShift(SHIFTS), /^(?:1|3)$/i)).toEqual(["s1", "s3"]);
  });

  test("gõ chứa chuỗi (shift=2)", async () => {
    expect(await matchShiftIds(fakeShift(SHIFTS), /2/i)).toEqual(["s2"]);
  });

  test("bỏ tick hết (regex không khớp gì) → không ca nào", async () => {
    expect(await matchShiftIds(fakeShift(SHIFTS), /^(?:(?!))$/i)).toEqual([]);
  });

  test("regex có cờ g vẫn khớp đúng mọi ca (không dính lastIndex)", async () => {
    expect(await matchShiftIds(fakeShift(SHIFTS), /\d/g)).toEqual(["s1", "s2", "s3"]);
  });
});
