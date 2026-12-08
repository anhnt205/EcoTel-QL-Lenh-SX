# Sổ nguyên nhân gây CHẬM / TREO giao diện — bài học dùng chung cho các sản phẩm

Nguồn: Thống kê Cao Sơn (React 19 + TanStack Table/Query + Radix, Spring Boot + PostgreSQL), 2026-12-08/09.
Triệu chứng người dùng báo: "200 dòng ấn chọn tất cả là treo luôn", "chọn 200 dòng ấn chỉnh sửa thì bị treo và giật".
Số đo: bản build production, trang 200 dòng, dữ liệu giả (trừ chỗ ghi "6883" = máy chủ thật).

## A. Bảng danh sách

| # | Nguyên nhân | Cách phát hiện | Cách sửa | Đo được |
|---|---|---|---|---|
| A1 | `useMemo(columns)` phụ thuộc tập chọn → mỗi lần tick, React coi mọi ô là component mới, **gỡ ra lắp lại 200 × 29 = 5.800 ô** | Tick MỘT ô chậm ngang chọn tất cả | Cột dựng một lần; dữ liệu động đọc qua kho/ref | chọn tất cả 324 → 21 ms, tick 332 → 16 ms |
| A2 | Tập chọn là state ở trang → cả trang + mọi dòng vẽ lại | Profiler: mọi dòng render khi tick | Kho chọn ngoài (`useSyncExternalStore`), mỗi ô tick đăng ký id của mình; tô dòng bằng CSS `:has(:checked)`; dòng ghi nhớ | Đối chiếu 239 → 16 ms |
| A3 | Tra O(n) trong ô (`rows.findIndex` cho STT) → O(trang × tổng) | grep `findIndex|indexOf|find` trong `cell:` | Bảng băm dựng một lần (`Map`/`WeakMap`) | — |
| A4 | Component tương tác nặng cho ô chỉ để xem (Radix Checkbox khoá) | Nhiều primitive mỗi dòng | Phần tử tĩnh | — |

## B. Biểu nhập nhiều dòng (200 dòng × 38 ô)

| # | Nguyên nhân | Cách sửa |
|---|---|---|
| B1 | **N+1 phía giao diện**: mở Chỉnh sửa gọi `GET /{id}` cho từng phiếu (200 yêu cầu, trình duyệt chạy ~6 song song) | Một API gộp `POST /…/by-ids` (6883: 148 ms) |
| B2 | Dựng toàn bộ ~7.600 ô | Chỉ dựng dòng đang thấy (>80 dòng) |
| B3 | Gõ một phím → mọi dòng vẽ lại | Mỗi dòng ghi nhớ theo đúng thứ nó đọc |
| B4 | Hook danh mục tạo **mảng mới ở mỗi lần vẽ** (3.500 nhân viên, 600 xe) → cột đổi → mọi ô combo vẽ lại + tính lại | `useMemo` theo dữ liệu máy chủ; hàm tra nhớ kết quả |
| B5 | Ô combo (kể cả đang ĐÓNG) mỗi lần vẽ: chuẩn hoá bỏ dấu + lọc cả danh sách | Chỉ lọc khi mở; bảng tra theo giá trị; nhớ `normalize`; danh sách vẽ tối đa 500 |
| B6 | Mỗi ô combo mang sẵn bộ Popover (Radix) | Chỉ dựng Popover khi mở |
| B7 | Gửi lại **mọi dòng** cho máy chủ tính thử sau mỗi lần ngừng gõ | Chỉ gửi dòng vừa đổi (nhớ theo đầu vào) |
| B8 | Thông báo "Đang tải" hiện cả khi tải 100 ms | Chỉ hiện nếu > 400 ms |

Kết quả B: mở form ≥1,5 s → 0,2–0,3 s; gõ 175–430 ms → ~15 ms.

## C. Bẫy gặp phải KHI tối ưu (phải kiểm tra bằng thao tác thật, test/tsc không bắt)

1. Ảo hoá dòng trong Dialog: Dialog dựng nội dung muộn một nhịp → bộ nghe cuộn gắn bằng `useRef` không bao giờ gắn → cuộn chỉ thấy
   trắng. Dùng ref dạng hàm (state) cho phần tử cuộn.
2. Đưa portal vào BÊN TRONG phần tử có `onClick`: sự kiện lan theo cây React → bấm chọn một mục lại mở danh sách.
3. CSS `!important` cùng độ ưu tiên với sọc chẵn/lẻ đè mất màu dòng; bộ tối ưu CSS bỏ `:nth-child(n)`.
4. Ghi chú trong JSX thiếu `{ }` hiện thành chữ trên giao diện.
5. Ảo hoá làm hỏng các thao tác tìm ô trong DOM (Enter xuống dòng, nhảy tới lỗi) → phải cuộn tới dòng trước.

## D. Còn chậm, chưa làm (6883, log nginx 6 giờ)

- Tab Sản lượng 0,7–1,1 s; Dashboard tới 1,9 s: máy chủ tính từng chuyến mỗi lần xem → cần bộ nhớ đệm vô hiệu đúng lúc.
- Lưu hàng loạt KT 1,2–1,6 s.
- 13 danh mục `staleTime: 0` tải lại mỗi lần mở trang/form (nhẹ, chạy nền).
- 2026-12-09 — rê/lăn chuột bảng Đối chiếu giật: nguyên nhân `tr:hover td { filter: brightness() }` (mỗi lần chuột sang dòng phải dựng lại lớp vẽ). Dùng đổi `background`, không `filter`/`transition` trên ô bảng lớn.
- 2026-12-09 — ảo hoá dòng KHÔNG phải lúc nào cũng nhanh hơn: bảng Đối chiếu mỗi dòng ~30 ô tốn ~25 ms dựng mới (CPU×4), lăn chuột giật hơn giữ đủ 200 dòng. Đo trước khi áp.
- 2026-12-09 — gói khởi động nặng vì thư viện lớn bị import tĩnh (`xlsx`) và một trang không tải lười: thư viện chỉ dùng khi bấm nút phải `await import()`; mọi route `lazy()`.
- 2026-12-09 — tệp tĩnh Điều phối không có `Cache-Control` → mỗi lần vào tải lại; tệp có băm trong tên cache 1 năm, `index.html` no-cache.
- 2026-12-09 — thiếu cấu hình dịch vụ ngoài (S3) phải trả lỗi NGAY, không để SDK thử lại ~9 giây.

## E. Quy ước áp cho sản phẩm khác

Xem `PERFORMANCE_CONVENTIONS.md` (mục 15, 16) cùng thư mục. Tóm tắt khi review một màn có bảng/form lớn:
1. Chọn một dòng thì bao nhiêu component vẽ lại? (phải là 1)
2. Mở N bản ghi gọi bao nhiêu yêu cầu? (phải là 1)
3. Bảng/form N dòng có dựng đủ N dòng không? (>80 thì ảo hoá hoặc phân trang)
4. Có gì tính lại ở MỖI lần vẽ trên toàn danh mục không?
5. Đo trên bản build production với danh mục cỡ thật, và bấm thử thật.
