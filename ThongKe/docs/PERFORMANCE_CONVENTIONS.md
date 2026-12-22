# Quy ước code — TỐI ƯU TẢI (bắt buộc đọc trước khi code)

> Chủ dự án chốt 2026-12-08: *"Hãy lưu cách code / coding convention lại, để mỗi lần code nhớ tối ưu workload — dữ liệu đẩy lên
> sẽ rất nhiều. Có thể xem cách phần mềm Lệnh quản lý bảng lệnh sản xuất — đang có vài trăm nghìn vẫn ok."*

**Bối cảnh số liệu:** sau ~1 tuần chạy thật, 6883 đã có ~13.600 chuyến Vận tải / 6.300 phiếu, ~2.200 chuyến Khai thác, Đối chiếu
14.000 dòng. Một năm = **vài trăm nghìn chuyến**. Mọi code mới phải chạy ổn ở quy mô **500.000 chuyến**, không phải quy mô hôm nay.

**Bài học thật (sự cố 2026-12-08, `.factory/context.md` #515):** một lần lưu Khai thác mất **234 giây**. Không phải CSDL chậm mà
là phản ứng dây chuyền: lưu N phiếu → N sự kiện → N lượt "tự duyệt" quét toàn bộ Đối chiếu ngay trên request lưu → N tín hiệu
realtime → MỌI màn đang mở của MỌI người tải lại TOÀN BỘ dữ liệu từ trước tới nay → ~790 yêu cầu/phút đè máy chủ.

---

## 1. Mẫu tham chiếu: bảng Lệnh sản xuất (WebApp/, vài trăm nghìn lệnh vẫn nhanh)

Không có "mẹo" gì đặc biệt — 4 điều cơ bản làm ĐỒNG THỜI:

| Điều | Ở bảng Lệnh | File |
|---|---|---|
| Trang nhỏ, phân trang TẠI MÁY CHỦ | 15 dòng/trang (15/20/50/100), DataGrid `paginationMode="server"`, `filterMode="server"`, `rowCount={total}` | `WebApp/Frontend/src/pages/orders/Orders.tsx`, `WebApp/Backend/utils/pagination.js` |
| Khoảng ngày MẶC ĐỊNH hẹp | mở trang = tháng hiện tại | `Orders.tsx` (`dayjs().startOf("month")`) |
| Chỉ mục đúng cột lọc/sắp | `workingDate`, `status`, `department`, `device`… | `WebApp/Backend/models/Order.js` |
| Lọc chữ → đổi ra danh sách id trước | tìm User/Job khớp bằng truy vấn nhỏ `.lean()` lấy `_id`, rồi `$in` trên bảng lệnh | `WebApp/Backend/routes/order.routes.js` (`buildOrderListQuery`) |

Thêm: giá trị cho ô lọc ⋮ lấy **từ máy chủ** (`GET /orders/column-values`: `distinct` theo đúng bộ lọc đang áp, trừ cột đang mở,
tối đa 2000 giá trị, cờ `truncated`), chỉ gọi khi mở hộp lọc; ô tìm kiếm chờ 350 ms; ghi hàng loạt dùng `bulkWrite`; việc nặng
(tính lại sản lượng) chạy cron + khoá chống chồng lượt.

Điểm YẾU của bảng Lệnh — **không chép**: `countDocuments` chính xác mỗi lần gọi; truy vấn chính thiếu `.lean()`; thiếu chỉ mục
ghép cho thứ tự sắp; trang Điều phối gọi `/orders` không phân trang; realtime invalidate ngay không gộp.

---

## 2. Quy tắc BẮT BUỘC

### A. Đọc dữ liệu (API danh sách)
1. **Không có API danh sách nào trả "tất cả".** Mọi danh sách: phân trang tại máy chủ (`Pageable`, mặc định ≤ 50, tối đa 500) HOẶC
   bắt buộc khoảng ngày có giới hạn (≤ 1 tháng mặc định, ≤ 1 năm tối đa). Endpoint mới mà nhận `fromDate`/`toDate` thì máy chủ phải
   tự chặn khoảng quá rộng.
2. **Lọc, tìm, sắp, đếm làm Ở MÁY CHỦ (SQL)**, không tải về rồi lọc ở trình duyệt. Giá trị cho ô lọc ⋮ của bảng LỚN lấy bằng
   `SELECT DISTINCT … LIMIT` ở máy chủ (như `/orders/column-values`), chỉ khi mở hộp lọc.
3. **Chỉ mục:** mỗi cột xuất hiện trong `WHERE`/`ORDER BY`/`JOIN` của truy vấn danh sách hay truy vấn chạy thường xuyên phải có
   chỉ mục (thêm qua Flyway migration MỚI — không sửa migration đã chạy). Cột thường lọc cùng nhau → chỉ mục ghép theo đúng thứ tự
   (vd `report_date, shift_id`). Trước khi gộp, chạy `EXPLAIN ANALYZE` truy vấn mới trên dữ liệu cỡ thật nếu bảng > 10k dòng.
4. **Chỉ lấy cột cần:** DTO/projection cho danh sách; tránh N+1 (`JOIN FETCH`/`@EntityGraph` hoặc gom id rồi `findAllById`).
   Không trả cả cây entity chỉ để hiện vài cột.
5. **Đếm tổng:** chỉ đếm khi màn cần thật; bảng rất lớn có thể dùng ước lượng hoặc "có trang sau không" (Slice) thay vì COUNT(*).

### B. Ghi dữ liệu
6. **Ghi hàng loạt = MỘT giao dịch, MỘT lượt hậu xử lý.** Không gọi API từng dòng trong vòng lặp ở trình duyệt nếu có thể gom
   thành một API bulk; nếu buộc phải gọi từng dòng thì gọi hàm API thẳng (không qua mutation tự invalidate) và tải lại MỘT lần
   cuối (xem `refreshAfterTripUpdates` ở `TransportFlatEntryModal`).
7. **Sự kiện "đã đổi" chỉ phát MỘT lần mỗi giao dịch** — luôn đi qua `ReconciliationEventPublisher` (đã tự gộp). Không tự
   `publishEvent`/`convertAndSend` rải rác.
8. **Việc nặng KHÔNG chạy trên request của người dùng:** quét toàn bộ (tự duyệt Đối chiếu, tính lại sản lượng tháng, dựng cache)
   chạy trên luồng nền, GỘP lần gọi dồn dập, không chạy chồng (xem `ReconciliationAutoApproveListener.requestRun`). Request chỉ
   ghi dữ liệu của chính nó rồi trả về.
9. **Tính toán gia tăng:** sửa 1 chuyến thì chỉ tính lại phần bị ảnh hưởng (ngày/nhóm của chuyến đó), không quét lại cả tháng/cả
   bảng nếu tránh được.

### C. Giao diện
10. **Khoảng ngày mặc định hẹp** (hôm nay / tuần / tháng hiện tại) cho mọi màn danh sách. "Để trống = tất cả" chỉ dùng cho xuất
    file có xác nhận, không dùng cho màn xem.
11. **Bảng hiện dữ liệu lớn phải phân trang máy chủ hoặc ảo hoá dòng** (chỉ vẽ dòng đang thấy). Không render hàng nghìn `<tr>`.
12. **Realtime: gộp tín hiệu** (`useLiveQueryInvalidation` đã chờ yên 1,5 s, `cancelRefetch:false`). Chỉ invalidate đúng key của màn
    đang mở, ưu tiên tải lại trang đang xem chứ không phải toàn bộ.
13. **Ô tìm kiếm/lọc gõ chữ: debounce ≥ 300 ms.** Truy vấn phụ (gợi ý, kiểm trùng, xem trước) phải có `staleTime`, chỉ chạy khi
    hộp thoại mở, và giới hạn theo khoảng ngày của dữ liệu đang nhập (xem `useSavedTripIndex`).
14. **Không `invalidateQueries` trong vòng lặp**; không để mutation của từng dòng kéo theo tải lại cả danh sách.
15. **Bảng: thao tác trên dòng (tick chọn, tô dòng…) chỉ được vẽ lại ĐÚNG phần đổi** (2026-12-08, chủ dự án: "200 dòng ấn chọn tất
    cả là treo luôn … dùng thuật toán tốt nhất"; đo bản production 200 dòng: chọn tất cả 324 ms → 21 ms, tick một dòng 332 ms →
    16 ms ở Nhập liệu VT; Đối chiếu 239 → 16 ms):
    - **Cột TanStack dựng MỘT lần** — `useMemo(columns)` KHÔNG được phụ thuộc state hay đổi (tập chọn, bản nháp…); dữ liệu động đọc
      qua kho/ref (`metaRef` của Đối chiếu). Cột đổi tham chiếu = React gỡ/lắp lại MỌI ô (lỗi gốc: 5.800 ô mỗi lần tick).
    - **Chọn dòng dùng kho ngoài** `components/table/rowSelection.tsx` (`createSelectionStore`, `selectColumn`,
      `RowSelectCheckbox`, `SelectAllCheckbox`, `useSelectedIds`): ô tick tự đăng ký id; màu dòng đã chọn bằng CSS
      `tr:has(input[data-row-select]:checked)` (tk-skin.css), không qua React.
    - **Dòng thân bảng ghi nhớ** (`MemoTableRow`, `AppBodyRow`, `DesignRow`, `ListRow`): so dữ liệu dòng + những gì ô hiển thị
      (chọn, độ rộng, cột ẩn hiện, STT…). Hàm xử lý của trang truyền qua ref (đối tượng ổn định), không truyền hàm viết tại chỗ.
    - **Không tra cứu O(n) trong ô** (vd `rows.findIndex` cho STT → O(trang × tổng)); dùng bảng băm dựng một lần (`Map`/`WeakMap`).
    - **Ô chỉ hiển thị dùng phần tử tĩnh**, không dùng component tương tác nặng (Radix Checkbox bị khoá…).
16. **Biểu nhập nhiều dòng** (2026-12-08, "chọn 200 dòng ấn chỉnh sửa thì bị treo và giật"):
    - Mở nhiều bản ghi bằng **MỘT yêu cầu gộp** (`POST /…/by-ids`), không gọi `GET /{id}` từng cái.
    - **Chỉ dựng dòng đang thấy** (`components/common/useRowWindow`, > 80 dòng). Tìm ô trong DOM (Enter, nhảy tới lỗi) phải
      cuộn tới dòng trước (`ensureVisible`).
    - **Mỗi dòng ghi nhớ** (`MemoBlock`): `deps` liệt kê đủ mọi thứ phần giao diện đọc.
    - **Dữ liệu dẫn xuất từ danh mục tính một lần** (`useMasterData` bọc `useMemo`); tra mã/tên dùng bảng băm hoặc nhớ kết quả —
      không quét cả danh mục cho từng ô ở mỗi lần vẽ.
    - **Phần chỉ cần khi mở (popover của ô chọn) chỉ dựng khi mở**; danh sách thả xuống vẽ tối đa 500 mục.

### D. Quy trình mỗi lần code
- Trước khi gộp một thay đổi đụng tới đọc/ghi dữ liệu, tự hỏi và ghi vào commit/context: *"Ở 500.000 chuyến, thay đổi này gọi
  bao nhiêu truy vấn, trả bao nhiêu dòng, chạy trên luồng nào, mỗi lần lưu kéo theo bao nhiêu yêu cầu từ các màn khác?"*
- Sau deploy thay đổi có ảnh hưởng tải: xem thời gian thật ở log nginx (`rt=`) và log backend trên gdata (xem
  `docs/LOGGING_AND_BACKUP.md` ở repo gốc) — không chỉ tin test.

---

## 3. Nợ kỹ thuật về tải ĐANG CÓ (đã đo 2026-12-08, chưa sửa)

| # | Chỗ | Vấn đề | Hướng sửa |
|---|---|---|---|
| P1 | Nhập liệu Vận tải / Khai thác (`TransportEntryPage`, `MiningEntryPage`) | ✅ 2026-12-08: (1) tháng hiện tại, ≤ 93 ngày; (2) PHÂN TRANG TẠI MÁY CHỦ như bảng Lệnh — `TripGridService` + `service/grid/*` (POST /transport-reports/grid/trips|fuel|values, /excavation-reports/grid/trips|values); chữ ô do máy chủ tính (`TripGridText`, đổi quy tắc hiển thị sửa Ở ĐÓ); bộ nhớ đệm theo khoảng + phạm vi, vô hiệu theo `ReconciliationRowsCache.version()` | — |
| P2 | Đối chiếu (`GET /api/reconciliation`) | ✅ 2026-12-08: Đối chiếu + Báo chuyến chuẩn mặc định tháng hiện tại, tối đa 93 ngày (máy chủ chặn); bộ nhớ đệm dựng sẵn tháng hiện tại (4.664 dòng 0,6 s thay vì 14.231 dòng 1,5–2 s) | Phân trang/khoảng ngày máy chủ; cache theo ngày thay vì cả bảng |
| P3 | `ReconciliationService.autoApproveMatched` | Quét mọi ngày còn chuyến chờ duyệt sau MỖI thay đổi (đã đưa ra luồng nền + gộp, nhưng vẫn quét rộng) | Chỉ xét các ngày vừa đổi |
| P4 | Chỉ mục | ✅ 2026-12-08 V19: chỉ mục riêng phần chuyến PENDING cho lượt tự duyệt | — |
| P5 | Tự tính sản lượng | Tính lại CẢ tháng sau mỗi lần duyệt | Tính gia tăng theo ngày/nhóm bị ảnh hưởng |
| P6 | Báo cáo thống kê sản lượng (`ProductionReportPage`, `GET /production/results/by-date`) | ✅ 2026-12-22 (mức 1): trước đây tải TOÀN BỘ lịch sử (41.000 dòng × 108 trường = 104 MB JSON, ~5 s, +700 dòng/ngày) rồi lọc/sắp/nhóm cả 41.000 dòng ở trình duyệt. Nay mặc định 7 ngày gần nhất (nút 7 ngày / Tháng này / Tất cả; xoá cả hai ô ngày = tất cả như quyết định 2026-12-10), máy chủ chỉ trả khoảng ngày chọn; `ProductionRowsCache` dựng một lần, nén gzip (~10% dung lượng), vô hiệu khi `ProductionRowsCache.bump()` (ghi/xoá kết quả sản lượng) hoặc quá 2 phút. Đo 7 ngày: 4.562 dòng, 11,5 MB (1,1 MB qua mạng); lần lặp lại 110–150 ms. | MỨC 2 CHƯA LÀM: "Tất cả" vẫn kéo cả lịch sử và lọc/nhóm ở trình duyệt; đúng chuẩn 500.000 chuyến là phân trang + lọc/sắp/nhóm tại máy chủ (như `TripGridService`) — cần máy chủ tính chữ hiển thị 108 cột (`productionReportColumns.ts`) |

**Bài học triển khai 2026-12-22:** ThongKe là Spring Boot 4 → Jackson 3. Muốn tự tuần tự hoá JSON phải tiêm `tools.jackson.databind.json.JsonMapper`; bean `com.fasterxml.jackson.databind.ObjectMapper` KHÔNG tồn tại (lần thứ hai gặp lỗi này, sau 2026-12-04) — test đơn vị không bắt được, `tk_backend` chết khi khởi động sau deploy, `HEALTH_OK` vẫn qua (chỉ kiểm backend Điều phối). Không dùng `ReconciliationRowsCache.version()` làm khoá bộ nhớ đệm cho dữ liệu khác: nó tăng theo mọi lần ghi nên không bao giờ trúng.
