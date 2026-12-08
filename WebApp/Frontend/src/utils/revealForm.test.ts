import { revealForm, STICKY_NAV } from "./revealForm";

const run = (top: number, innerHeight = 700) => {
  const calls: any[] = [];
  const el = { getBoundingClientRect: () => ({ top }) } as unknown as HTMLElement;
  revealForm(el, { innerHeight, scrollBy: (o: any) => calls.push(o) } as unknown as Window);
  return calls;
};

describe("revealForm", () => {
  it("biểu mẫu đang trong tầm nhìn thì không cuộn (hết nhảy màn khi bấm Tạo lệnh)", () => {
    expect(run(354)).toEqual([]);
  });
  it("biểu mẫu ở phía trên (bấm Sửa từ cuối bảng) thì cuộn tới, chừa chỗ cho thanh menu", () => {
    expect(run(-500)).toEqual([{ top: -500 - STICKY_NAV, behavior: "smooth" }]);
  });
  it("biểu mẫu gần mép dưới thì cuộn lên để thấy", () => {
    expect(run(650)).toEqual([{ top: 650 - STICKY_NAV, behavior: "smooth" }]);
  });
});
