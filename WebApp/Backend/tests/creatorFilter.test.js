const { creatorLabel, matchCreatorIds } = require("../services/creatorFilter");
const { escapeRegex, safeRegex } = require("../utils/escapeRegex");

const fakeUser = (docs) => ({ find: () => ({ lean: async () => docs }) });
const USERS = [
  { _id: "u1", salaryCode: "12345", fullName: "Nguyễn Văn A" },
  { _id: "u2", salaryCode: "67890", fullName: "Trần Thị B" },
  { _id: "u3", fullName: "Admin" }, // không có số thẻ
];
// giống rxF() trong order.routes.js: tick chọn → ^(?:a|b)$
const ticked = (vals) => new RegExp(`^(?:${vals.length ? vals.map(escapeRegex).join("|") : "(?!)"})$`, "i");

describe("lọc cột Người ra lệnh theo số thẻ lương", () => {
  test("nhãn dạng 'thẻ - tên', thiếu số thẻ thì chỉ tên", () => {
    expect(creatorLabel(USERS[0])).toBe("12345 - Nguyễn Văn A");
    expect(creatorLabel(USERS[2])).toBe("Admin");
    expect(creatorLabel({ salaryCode: " 999 ", fullName: "" })).toBe("999");
  });

  test("tick chọn theo nhãn 'thẻ - tên'", async () => {
    expect(await matchCreatorIds(fakeUser(USERS), ticked(["12345 - Nguyễn Văn A", "Admin"]))).toEqual(["u1", "u3"]);
  });

  test("giá trị cũ chỉ có họ tên vẫn lọc được", async () => {
    expect(await matchCreatorIds(fakeUser(USERS), ticked(["Trần Thị B"]))).toEqual(["u2"]);
  });

  test("gõ số thẻ lương (chứa chuỗi)", async () => {
    expect(await matchCreatorIds(fakeUser(USERS), safeRegex("678"))).toEqual(["u2"]);
  });

  test("gõ tên vẫn tìm được", async () => {
    expect(await matchCreatorIds(fakeUser(USERS), safeRegex("nguyễn"))).toEqual(["u1"]);
  });

  test("bỏ tick hết → không ai", async () => {
    expect(await matchCreatorIds(fakeUser(USERS), ticked([]))).toEqual([]);
  });
});
