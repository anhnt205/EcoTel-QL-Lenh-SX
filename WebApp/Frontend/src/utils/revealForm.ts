// Mở biểu mẫu thêm/sửa lệnh: đang thấy biểu mẫu thì giữ nguyên màn hình; chỉ cuộn khi nó nằm ngoài tầm nhìn.
// Thanh menu dính ở đầu trang che phần trên, nên cuộn tới thì phải chừa khoảng cho nó
// (scrollIntoView đưa sát mép trên → ô "Công việc" bị che, chỉ còn thấy hai nút Hủy / Tạo lệnh).
export const STICKY_NAV = 72;
const MIN_VISIBLE = 200;

export const revealForm = (el: HTMLElement | null, win: Window = window): void => {
  if (!el) return;
  const { top } = el.getBoundingClientRect();
  if (top >= STICKY_NAV && top <= win.innerHeight - MIN_VISIBLE) return;
  win.scrollBy({ top: top - STICKY_NAV, behavior: "smooth" });
};
