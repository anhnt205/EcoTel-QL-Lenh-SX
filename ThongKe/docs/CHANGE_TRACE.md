# CHANGE_TRACE — nhật ký lưu vết thay đổi (module Thống kê)

Mục đích: mỗi thay đổi truy ngược được **yêu cầu của chủ dự án → thay đổi → file → cách đã kiểm → phạm vi ảnh hưởng**, để sau này biết "vì sao có đoạn code này"
và khi sửa chỗ A không vô tình làm hỏng chỗ B (xem CLAUDE.md gốc, mục "Regression discipline"). Bản tóm tắt theo thứ tự thời gian nằm ở
`projects/DIEU-PHOI-MM/.factory/context.md` (mục #250–#270). **Quy ước: mỗi lần sửa lớn, thêm một dòng vào bảng dưới và một mục vào context.md.**

> Trạng thái chung (2026-11-27): tất cả thay đổi dưới đây **CHƯA commit** (nhánh `dev`, nhiều file chưa theo dõi); đã build + triển khai lên
> http://192.168.1.130:6903/thong-ke/ (compose project `dieu-phoi-mm`). **Chưa kiểm trên màn hình đăng nhập thật** (cần tài khoản thử) — xem mục "Việc còn mở".

## 1. Bảng truy vết

| # | Yêu cầu (lời chủ dự án, rút gọn) | Thay đổi | File chính | Cách kiểm | Ảnh hưởng chỗ khác |
|---|---|---|---|---|---|
| 250 | Rà mọi danh mục có nút tải lên/xuống Excel: tải ra dữ liệu đã có + tiêu đề như tạo mới + ô chọn lấy từ danh mục | Viết lại Excel bằng ExcelJS (ô chọn thả xuống ở sheet ẩn `DanhMuc`), cột ID để cập nhật; thêm Excel cho Mô hình | `lib/excelBook.ts`, `catalog/catalogExcel.ts`, `model/modelExcel.ts`, `matrix/matrixExcel.ts`, `fuelnorm/fuelNormExcelImport.ts`, trang danh mục | Build + lockfile `--frozen-lockfile` | Mọi danh mục có nút Excel; thêm phụ thuộc `exceljs` (pnpm-lock) |
| 251 | Mọi ô chọn dạng "mã - tên" | `refLabel` dùng chung | `design/refLookup.ts` + các modal chọn danh mục | Build | Hiển thị nhãn ở nhiều modal |
| 252–253 | Nhập liệu thông minh STD: máy xúc "P16." báo chưa có trong danh mục; máy xúc xác định theo chủng loại máy | Sửa truy vấn thiết bị: `categoryName` khớp **chủng loại máy** (trước: tên loại thiết bị, luôn rỗng vì loại chỉ còn "Xe"/"Máy") | `backend …/repository/DeviceRepository.java` | SQL: 87 máy có chủng loại "Máy xúc"; backend khởi động khoẻ (Hibernate kiểm JPQL) | **4 nơi gọi cùng tham số**: form STD, báo cáo Áp dụng khu vực, Nhập liệu (danh sách máy xúc), trang Máy |
| 254, 257 | Tách khoá dựa vào danh mục (nhóm vỉa có `_`/dấu cách), hậu tố nhiều đoạn `BK_dthai`, ô khoá gõ tay được, nút tạo mục thiếu ngay dưới dòng lỗi, tích cột khoá | Tách khoá theo cụm token dài nhất khớp danh mục | `std/stdQuickParse.ts` (logic), `std/StdQuickImportDialog.tsx` (UI) | **Test tự động** `tests/stdQuickParse.test.ts` (13) | Chỉ cửa sổ nhập thông minh STD |
| 255 | Bản nháp chỉ hiện ở danh mục đang nhập dở | `DraftIndicator` lọc theo đường dẫn trang | `lib/useDraft.tsx` | Build | Nút nháp ở layout chung (mọi trang) |
| 258 | Chưa thấy bản nháp ở STD; rà hết danh mục | Nháp Sửa/Sao chép cho STD + tên nháp | `std/SurveyStandardAddModal.tsx`, `SurveyStandardListPage.tsx` | Build; rà code từng modal | Chỉ STD |
| 259 | Bảng xem hiển thị theo thứ tự nhập | Tải `id,ASC`; `byInputOrder`/`groupKeepOrder`; nhóm cột ĐMNL theo `sortOrder` | `design/keepOrder.ts`, `CatalogDesignPage.tsx`, `CatalogPage.tsx`, `density/*`, `model/*`, `std/*`, `fuelnorm/fuelNormKeys.ts` | **Test** `tests/keepOrder.test.ts`; build | **Danh mục thường đổi chiều mặc định** (dòng mới ở cuối); `groupColumnsByVehicleSuffix` dùng bởi 5 màn ĐMNL |
| 260–266 | Nhập liệu thông minh cho Khai thác/Vận tải; form Tạo mới nhiều dòng theo đúng thứ tự cột; nhiên liệu theo đầu xe/máy | Bảng phẳng nhiều dòng, gom phiếu khi lưu, dán nhiều dòng tự thêm dòng, menu ⋯ sao chép, Enter xuống dòng | `dataentry/components/TransportFlatEntryModal.tsx`, `MiningFlatEntryModal.tsx`, `shared/smartEntryLogic.ts`, `BatchEntryModal.tsx`, 2 store | **Test** `tests/smartEntryLogic.test.ts` (10); build | Chế độ **Thêm mới** của 2 trang; chế độ **Sửa** vẫn form phiếu cũ (không đổi) |
| 267–268 | Enter xuống dòng; dán báo "Bảng không có nút Thêm dòng" | Có bộ xử lý dán/Enter **toàn cục** (`lib/gridKeyboard.ts`) chạy trước → tắt cho 2 bảng bằng `data-grid-paste="off"` | 2 modal phẳng | Đọc code `gridKeyboard.ts` | Bảng mới có nút "Thêm dòng" tên khác phải gắn `data-grid-paste="off"` hoặc `data-grid-add-row` |
| 269 | Nhân viên/Đơn vị theo thẻ lương trống; Chủng loại xe theo số xe; không lặp số nhiên liệu ở dòng sau | `fetchUsers` tải hết các trang (trước: 1000/3231 người mới nhất); Chủng loại xe lấy `vehicleTypeName`; ô dùng chung ở dòng sau để trống | `services/masterDataService.ts`, `hooks/useMasterData.ts` | SQL: 8904/8910 có trong DB; 255/255 xe có chủng loại, 0 xe có vật liệu | `getOperatorDetails`/`getVehicleDetails` dùng ở form phiếu cũ (Sửa) — chỉ hiển thị, không gửi lên máy chủ |
| 270 | Nhóm hàng theo chủng loại hàng; chủng loại hàng nhập bằng MÃ (Nomin.) | Ô Chủng loại hàng hiện "mã - tên", nhập/dán mã quy về tên; thêm cột Nhóm hàng cuối bảng Vận tải | 2 modal phẳng, `smartEntryLogic.ts`, `shared/floorGroup.ts` | **Test** `tests/floorGroup.test.ts` (6) | Form lưu theo TÊN chủng loại (không đổi) |
| 271 | Chưa dán được ở cột Năm | Ô chọn (Năm/Tháng/Ngày/Ca) không nhận sự kiện dán → bắt dán ở cấp tài liệu khi con trỏ trong bảng | 2 modal phẳng | Build | Chỉ 2 bảng nhập |
| 272 | Lưu báo "Khu vực xúc CS không tồn tại"; chuyển thành tra theo MÃ | Khu vực xúc, Nơi nhận/dỡ tải, Nơi chất tải, Chủng loại hàng: giá trị ô = MÃ, nhãn "mã - tên"; khi lưu đổi mã → tên (phần lưu cũ tra theo tên) | `shared/smartEntryLogic.ts` (`codeOptions`/`findByCode`/`nameOfCode`), 2 modal phẳng | **Test** (4 ca mới: CS→Cao Sơn, Nomin.→Đất nổ mìn…) | Chỉ form Tạo mới + nhập thông minh; form Sửa cũ không đổi |
| 273 | Thẻ lương bị lỗi (ô chứa họ tên); số thẻ lấy từ danh mục nhân viên | `resolveBadge`: số thẻ / tên đăng nhập / "số thẻ - họ tên" / họ tên DUY NHẤT → số thẻ; họ tên trùng → không đoán | `shared/smartEntryLogic.ts`, 2 modal phẳng | **Test** (4 ca) | Chỉ form Tạo mới |
| 274 | **Lưu là nháp, Báo chuyến mới gửi** | Trạng thái mới `DRAFT` (Chưa báo): tạo/sửa/nhập Excel đều = nháp; `PUT /api/{excavation,transport}-reports/trips/submit` chuyển DRAFT → PENDING; Đối chiếu (`findForReconciliation`) bỏ qua DRAFT; migration **V4** sửa CHECK trạng thái; nút "Báo chuyến" ở 2 trang (chọn dòng, hoặc tất cả chuyến Chưa báo đang hiển thị); nút lưu đổi "Lưu nháp" | backend: `ApprovalStatus`, 2 service, 2 controller, 2 repository, 2 Excel importer, `V4__trip_status_draft.sql`; frontend: `types/thong-ke.ts`, `EntryStatusFilter`, `ApprovalStatusBadge`, `EntryPageHeader`, `hooks/useSubmitTrips.ts`, `shared/submitTrips.ts`, 2 trang, `ModalFooterActions` | **Test** `tests/submitTrips.test.ts` (4); SQL: V4 áp dụng, CHECK có DRAFT | **Thay đổi quy trình**: chuyến lưu xong KHÔNG vào Đối chiếu cho tới khi Báo chuyến; sửa chuyến đã báo → về nháp, phải báo lại; dữ liệu cũ giữ nguyên trạng thái; tính sản lượng vẫn chỉ dùng APPROVED |
| 275 | STD cập nhật theo tháng/năm | Form chọn Tháng + Năm (mặc định ngày 1 → ngày cuối tháng; đổi tháng/năm dời ngày mọi dòng; sao chép sang tháng kế tiếp); danh sách + nháp nhóm theo "YYYY-MM" | `std/SurveyStandardAddModal.tsx`, `SurveyStandardListPage.tsx`, `SurveyStandardYearTable.tsx` | Build | Dữ liệu cũ khai cả năm nằm ở dòng Tháng 1 (cột Thời gian hiện khoảng ngày) |
| 276 | Dán từ cột Năm; cho phép để trống nhiên liệu | Năm/Tháng/Ngày/Ca thành ô gõ có gợi ý (ô chọn không nhận dán); nhiên liệu trống gửi `null` (không thành 0), schema không bắt buộc | 2 modal phẳng, `schemas/thong-ke.schema.ts`, 2 service | Build; backend/CSDL đã cho phép null | Áp dụng cả form Sửa cũ (cùng schema) |

## 2. Phân tích ảnh hưởng — các hàm/thành phần DÙNG CHUNG đã đụng

| Thành phần | Nơi gọi (đã rà) | Kết luận |
|---|---|---|
| `DeviceRepository.search` (`categoryName`) | `DeviceService.getAll` (4 nơi front gọi với "Máy xúc"), `DeviceProductionAttributesService` (truyền `null`) | Chỉ làm đúng lại bộ lọc; các nơi khác không truyền tham số |
| `fetchUsers` | `useMasterData` (Khai thác, Vận tải, form phiếu) | Trả đủ người dùng; chậm hơn ~2 lần gọi thêm khi mở form |
| `getVehicleDetails` | stores Khai thác/Vận tải, form phiếu cũ, 2 form phẳng | Chủng loại xe chỉ để hiển thị |
| `groupColumnsByVehicleSuffix` | `FuelNormYearTable`, `FuelNormYearsPage`, `FuelNormOverviewPage`, `FuelNormAddPage`, `FuelNormInterpolationPanel` | Chỉ đổi thứ tự nhóm (thứ tự nhập); không đổi dữ liệu |
| `CatalogDesignPage` / `CatalogPage` tải `id,ASC` | Mọi danh mục thường | Đổi chiều hiển thị mặc định (chủ dự án yêu cầu) |
| `DraftIndicator` | `main-layout.tsx` | Chỉ lọc hiển thị |
| `CatalogQuickImportDialog` | Mọi danh mục thường + 2 form phẳng | Không sửa logic lõi (chỉ thêm đối số dùng lại) |

## 3. Kết quả kiểm thử (2026-11-27)

- **Build sạch frontend** (`tsc -b && vite build`, `pnpm --frozen-lockfile`): PASS.
- **Lint** `oxlint src`: 0 lỗi, 24 cảnh báo kiểu code (không do thay đổi này gây ra chức năng).
- **Test tự động logic thuần** (`bash tests/run.sh` — container tạm, không sửa `package.json`): **36/36 PASS** — công thức Nhóm tầng nhận tải (khớp số thật −125→−135, −180→−180), tách khoá STD (13 trường hợp thật), gom phiếu Vận tải/Khai thác, nhiên liệu theo đầu xe, thứ tự nhập.
  Đã thử **làm sai cố ý** ba chỗ (công thức nhóm tầng, tách hậu tố…) → test báo đỏ: test có hiệu lực.
- **Test backend**: 211/211 PASS (xem mục 4) — chạy lại sau thay đổi Báo chuyến (DRAFT): vẫn 211/211 PASS.
- **Kiểm SQL**: 87 máy có chủng loại "Máy xúc"; người dùng 8904/8910 tồn tại (id 364/369) — bị loại bởi `size:1000` cũ; 255/255 xe có chủng loại xe.

## 4. Test backend

`mvn test` (trừ `ThongKeCaoSonApplicationTests` cần CSDL thật): **211 test, 0 lỗi, BUILD SUCCESS** (2026-11-27).

## 5. Việc còn mở / rủi ro đã biết

1. **Chưa kiểm trực tiếp trên giao diện đăng nhập** các luồng: dán nhiều dòng, lưu phiếu, Enter, menu ⋯, nháp, thứ tự bảng, Excel — cần tài khoản thử.
2. **Nút "Báo chuyến"** (yêu cầu mới) chưa làm: hệ thống chỉ có trạng thái PENDING/APPROVED/REVISION_REQUESTED, mọi bản ghi lưu xong vào Đối chiếu ngay; tách bước "báo" cần thêm trạng thái nháp — chờ chủ dự án chốt.
3. **Lỗi lệch cột Excel xuất/nhập phía máy chủ** (Nhập liệu Khai thác/Vận tải: `ExcavationReportExcelImporter`, `TransportReportExcelImporter` đọc theo vị trí cố định) — vẫn chưa sửa.
4. Nháp Sửa/Sao chép còn thiếu ở Hệ số điều chỉnh NLĐM, Năng suất xe, Định mức nhiên liệu.
5. Form phẳng chưa có nháp (localStorage); thứ tự cột Khai thác do suy từ Excel xuất, chưa được chủ dự án chốt.
6. Test chưa phủ phần giao diện (React) — chỉ phủ logic thuần; chưa có Vitest trong `package.json` (chạy qua container tạm).

## 6. #282 (2026-11-27) Duyệt xong tự tính sản lượng — "bỏ logic kỳ" (tạm)

| Yêu cầu | Nguyên nhân thật | Thay đổi | File |
|---|---|---|---|
| "Thống kê sản lượng không tính chuyến sau duyệt" | (1) Listener chỉ tìm kỳ ĐÃ KHAI (`report_periods` trống → không làm gì); (2) gọi chế độ nghiêm ngặt QĐ-16 (còn 1 chuyến chưa duyệt → không tính); (3) chạy AFTER_COMMIT không mở giao dịch mới → ghi có thể không xuống CSDL | Tháng chưa khai kỳ → tự tạo kỳ = cả tháng (QĐ-15 `ensureMonthHasPeriod`); tính `onlyApproved=true` (QĐ-25); mỗi bước trong `REQUIRES_NEW` | `service/production/ProductionAutoRecalculateListener.java` |
| Chuyến đã duyệt TRƯỚC bản sửa | Sự kiện duyệt đã qua | Lúc khởi động: tính bù các kỳ có chuyến ĐÃ DUYỆT mà CHƯA có kết quả (không ghi đè kỳ đã có kết quả) | `service/production/ProductionStartupCatchUp.java` (mới), `TransportReportTripRepository.findDistinctApprovedReportDates`, `ProductionResultRepository.existsByReportPeriod_Id` |
| Lỗi "Lưới MO_HINH chưa có phiên bản" | Engine chỉ tra lưới MO_HINH CŨ; danh mục Mô hình mới (`model_periods`, có Khu vực xúc, khoá = mã Chủng loại xe trần — đổi 2026-11-26) chưa được engine đọc | Ưu tiên `ModelPeriodService.findEffective(hàng, khu vực, ngày)` + giá trị theo mã Chủng loại xe (không phân biệt hoa/thường); không có bản mới mới rơi về lưới cũ; thiếu thì báo lỗi rõ | `service/production/TripBaseCalculator.java` |

Ảnh hưởng: nút "Tính lại kỳ" thủ công không đổi (vẫn gọi controller như cũ). Kỳ đã chốt vẫn bỏ qua. `TripBaseCalculator` có thêm 1 phụ thuộc — test cũ truyền `null` (đi đường lưới cũ như trước).
Kiểm: backend **213/213 PASS** (thêm 2 test: tự tạo kỳ + tính phần đã duyệt; bộ lọc tính bù không ghi đè). Chạy thật trên CSDL local: tự tạo kỳ 11/2026 (id 102), tra Mô hình OK (CAT777D/B.TRON/CS = 10,8); còn chặn bởi DỮ LIỆU: **STD Đất SX thiếu khoá `10._-195_P11._CS` và `10._0_P11._CS`** (QĐ-04: thiếu STD phải báo lỗi, không lấy 0) → kỳ đánh dấu "lỗi thời", khai bổ sung STD rồi bấm "Tính lại kỳ" (hoặc duyệt tiếp) là ra số.

## 7. #283 (2026-11-27) Sản lượng lên được để demo

- **BUG thật — tính xong nhưng không lưu**: log "Tính sản lượng kỳ…: 3 chuyến" rồi `UnexpectedRollbackException: Transaction silently rolled back because it has been marked as rollback-only`. Nguyên nhân: lưới `HS_DIEU_CHINH_NLDM` chưa khai → `MatrixCatalogService.getGridAt` (`@Transactional`) ném lỗi qua proxy → giao dịch tính bị đánh dấu huỷ dù engine BẮT lỗi đó để để trống nhiên liệu (QĐ-25). Sửa: `getGridAt`, `requireCell` thêm `noRollbackFor = RuntimeException.class` (hàm chỉ đọc). File: `service/MatrixCatalogService.java`. Ảnh hưởng: chỉ 2 hàm đọc; controller GET lưới không đổi hành vi. Cũng là nguyên nhân nút "Tính lại kỳ ­– chỉ phần đã duyệt" cũ có thể không lưu khi thiếu lưới.
- **DỮ LIỆU TẠM (CSDL local)**: 2 dòng STD Đất SX id 951 (`10._-195_P11._CS`), 1001 (`10._0_P11._CS`), hiệu lực 01–30/11/2026, chép số từ `10._-180_P11._CS` (id 758), ghi chú "DỮ LIỆU TẠM". Xoá khi có số thật: `delete from survey_standards where id in (951,1001);`
- Kết quả: kỳ 11/2026 (id 102) có 3 dòng `production_results` ngày 01/11 (Đất SX: 10,80 / 97,20 / 10,80 m3), hết cờ stale. Backend 213/213 PASS.

## 8. (#289, 2026-11-30) Sản lượng KHÔNG còn phụ thuộc Kỳ báo cáo — "xoá hết logic kỳ"

Chủ dự án: "xoá hết logic kỳ"; "kỳ nghĩa là khi họ muốn xuất báo cáo theo khoảng thời gian nào thì sẽ set kỳ và pm tự
động lấy số liệu theo khoảng thời gian ấy"; "sau này tôi sẽ verify phần kỳ sau, hiện tại tôi muốn xây dựng số liệu lên
đã"; "tôi sẽ viết lại logic lấy sản lượng báo cáo sau".

Triệu chứng: không xoá được Kỳ báo cáo 11/2026 (id 102) — lỗi khoá ngoại `production_results` → `report_periods`
(kỳ do hệ thống tự tạo ở #282, đang có 3 dòng sản lượng). Xoá xong kỳ còn tự quay lại (tự tạo kỳ cả tháng).

Sửa:
- **Tự tính theo THÁNG, không kỳ**: `ProductionCalculationService.calculateMonth(YearMonth)` — cùng công thức, chỉ chuyến
  đã duyệt (QĐ-25), kết quả `report_period_id` trống, hệ số Áp trắc địa ghi `calc_month`; xoá MỌI kết quả có ngày sản
  xuất trong tháng trước khi ghi. Đường tính theo kỳ (`calculatePeriod`) giữ nguyên nhưng không màn nào gọi.
- `ProductionAutoRecalculateListener`: duyệt xong → tính các THÁNG chứa ngày duyệt; KHÔNG tạo/tìm kỳ, không bị kỳ đã
  chốt chặn. `ProductionStartupCatchUp`: tính tháng có chuyến đã duyệt mà CHƯA có kết quả theo tháng (kể cả tháng chỉ có
  kết quả cũ gắn kỳ).
- GỠ tự tạo "kỳ = cả tháng" (`ReportPeriodService.ensureMonthHasPeriod`, QĐ-15 2026-09-08) — kể cả ở `getByMonth`.
- Xoá kỳ: xoá kèm sản lượng, hệ số, vết chốt/mở khoá của kỳ rồi mới xoá kỳ; kỳ đã chốt vẫn phải mở khoá trước. Sửa
  luôn lỗi xoá NHIỀU kỳ bỏ qua kiểm tra kỳ đã chốt.
- Áp trắc địa (`AreaApplicationReportService.getMonth`) đọc hệ số theo `calc_month`; tháng chưa có thì đọc dữ liệu cũ gắn kỳ.
- Migration `V5__production_without_period.sql`: bỏ NOT NULL `report_period_id` (2 bảng), thêm `survey_coefficients.calc_month`.

Kiểm: 214/214 test backend PASS (thêm test calculateMonth, xoá kỳ kèm dữ liệu, xoá nhiều chặn kỳ chốt; viết lại test
listener). Deploy 6903: V5 áp dụng OK; tính bù tháng 11 DỪNG vì thiếu STD `10._-195_P11._CS`, `10._0_P11._CS` (2 dòng
STD TẠM id 951/1001 đã không còn trong CSDL) → 3 dòng sản lượng cũ vẫn gắn kỳ 102. Chưa kiểm qua giao diện/API xoá kỳ
(không có token Thống kê).

## 9. (#290, 2026-11-30) Bỏ duyệt tay — cặp khớp TỰ DUYỆT, tự tính sản lượng

Chủ dự án: "bỏ phần duyệt ở nhập liệu vận tải và nhập liệu khai thác, phần đối chiếu hiển thị sai lệch là được, chuyến
nào không sai lệch sẽ tự động được tính sản lượng ở phần thống kê sản lượng".

- Backend `ReconciliationService.autoApproveMatched()` + `ReconciliationAutoApproveListener` (sau MỌI
  `ReconciliationChangedEvent` — báo chuyến/sửa/gửi lại — và lúc khởi động): cặp Vận tải–Khai thác cả hai bên ĐÃ BÁO
  (PENDING), ghép CHẮC CHẮN (không mơ hồ) và KHỚP (Loại hàng, Số chuyến, Roda) → quyết định APPROVED (ghi chú "Tự
  động: …"), hai chuyến APPROVED, phát `publishApproved` → sản lượng tháng đó tự tính (#289). Cặp lệch/mơ hồ/1 bên/đang
  chờ sửa/hai quyết định xung đột → giữ nguyên ở Đối chiếu.
- `saveDecisions`: cặp ĐÃ duyệt bị yêu cầu sửa cũng phát tính lại tháng → chuyến lệch rời khỏi sản lượng.
- FE Đối chiếu: bỏ nút Duyệt (từng dòng + hàng loạt); mặc định mở thẻ SAI LỆCH; thẻ "ĐÃ DUYỆT" → "ĐÃ TÍNH SẢN LƯỢNG",
  "CHỜ ĐỐI SOÁT" → "CHƯA KHỚP". Vẫn còn Sửa / Yêu cầu sửa / Xoá.
- FE Nhập liệu: trạng thái "Đã duyệt" → "Khớp", "Chờ duyệt" → "Đang đối chiếu"; thông báo chặn sửa/xoá đổi lời theo.
  Chuyến đã khớp vẫn KHÔNG sửa trực tiếp được ở Nhập liệu (giữ quy tắc 2026-09-09) — cần Yêu cầu sửa ở Đối chiếu.

Kiểm: 219/219 test backend PASS (thêm `ReconciliationAutoApproveTest` 5 ca). Build FE+BE, deploy 6903 OK; lúc khởi
động không có cặp KHỚP mới nào để duyệt (01/11: 3 cặp đã duyệt từ trước, còn lại lệch/thiếu 1 bên). Chưa kiểm giao diện
bằng trình duyệt (không đăng nhập được).

## 10. (#294, 2026-11-30) Bỏ "Báo chuyến"; Báo chuyến hiện 2 bên; cho sửa chuyến đã khớp; KHOÁ SỔ hằng tháng

Chủ dự án: "Nhập liệu khai thác và Nhập liệu vận tải bỏ nút Báo chuyến, user muốn khi nhập vào thì 2 bên sẽ nhìn thấy
số liệu của nhau ở phần Báo chuyến"; "cho phép user chỉnh sửa, và phần hệ thống sẽ cài đặt đến ngày nào đó hàng tháng
thì sẽ khoá không cho chỉnh sửa nữa".

- Lưu chuyến (thêm/sửa, cả nhập Excel) = PENDING ngay (bỏ NHÁP); migration `V6__no_draft_trips.sql` chuyển chuyến NHÁP
  cũ sang PENDING (6903: 29 chuyến Vận tải). FE bỏ nút "Báo chuyến", bỏ lọc "Chưa báo", nút lưu "Lưu (F5)".
- Trang Báo chuyến (`StandardTripReportPage`): hiện MỌI chuyến (bỏ lọc APPROVED), hai nhóm cột Vận tải / Khai thác
  (Loại hàng, Số chuyến, Mức tải, Thẻ lương), ô lệch tô đỏ, "chưa nhập" khi thiếu một bên; trạng thái theo CẢ HAI bên;
  xuất Excel đủ hai bên. Mỗi đơn vị thấy dòng có ít nhất một bên thuộc đơn vị mình (canSeeRow đã có) → thấy bên kia.
- Cho sửa/xoá chuyến ĐÃ KHỚP (bỏ chốt 2026-09-09) ở Nhập liệu và Đối chiếu: cặp được MỞ LẠI
  (`ReconciliationService.reopenPair`: hai bên về PENDING, phát tính lại sản lượng) → khớp lại thì tự duyệt lại.
- KHOÁ SỔ: `EditLockService` + bảng `system_settings` (`V7__system_settings.sql`), khoá `edit_lock_day` = D (1..28,
  trống = không khoá). Tháng M sửa được tới HẾT ngày D tháng M+1, sau đó mọi thêm/sửa/xoá chuyến tháng M bị từ chối (áp
  cho mọi người). API `/api/system-settings/edit-lock` (quyền report-periods). Trang "Khoá sổ hằng tháng"
  (`/danh-muc/khoa-so`) trong nhóm Đơn vị/Danh mục Hệ thống, menu Điều phối dùng module `tk-report-periods`.

Kiểm: 223/223 test backend PASS (thêm `EditLockServiceTest`). Build 4 dịch vụ + deploy 6903 OK, V6/V7 áp dụng. CHƯA
kiểm giao diện/API bằng tài khoản thật (không có token Thống kê).

## 11. (#296, 2026-11-30) Chốt luồng Nhập liệu → Đối chiếu → Báo chuyến/Thống kê sản lượng

Chủ dự án: "Nhập liệu Khai thác do NV kinh tế các CTKT nhập, Nhập liệu vận tải do NV kinh tế các PXVT nhập, sau khi
nhập dữ liệu sẽ đổ về Đối chiếu (hiển thị chung theo đầu xe… cả 2 nhìn được dữ liệu của nhau)"; "2 bên nhìn thấy sai
lệch và chỉnh sửa từ đây, khớp thì tự động nhảy vào Báo chuyến và Thống kê sản lượng, áp số liệu/công thức để tính".

- Báo chuyến: trở lại CHỈ chuyến ĐÃ KHỚP (đảo phần "hiện mọi chuyến" của mục 10; giữ cột hai bên cạnh nhau).
- `GET /api/reconciliation/my-side`: bên của người đăng nhập theo mã đơn vị — PXVT… → TRANSPORT, CTKT…/KT<số>… →
  EXCAVATION, còn lại hoặc xem toàn bộ (fullDataScope) → ALL (`ReconciliationService.sideOfDepartmentCode`, có test).
- Đối chiếu tự chọn vai trò theo đơn vị (hiện nhãn "Bạn đang đối chiếu bên: …"); nút "Xem như" chỉ còn cho người xem
  toàn bộ. `authStore.AppUser` đọc thêm `departmentId`, `fullDataScope` từ token — trước đây thiếu nên bộ lọc "chỉ sửa
  dòng đơn vị mình" ở giao diện không có tác dụng (máy chủ vẫn chặn đúng theo đơn vị).
- Đã có từ trước, không đổi: ghép theo ngày/ca/xe/máy xúc; mỗi đơn vị thấy dòng có ít nhất 1 bên của mình (thấy luôn
  bên kia); khớp → tự duyệt → tự tính sản lượng tháng.

Kiểm: 224/224 test backend PASS. Build + deploy Thống kê 6903 OK. Chưa kiểm bằng tài khoản PXVT/CTKT thật.

## 12. (#297, 2026-11-30) Đối chiếu theo PHÂN QUYỀN (bỏ "đóng vai"); Báo chuyến tự cập nhật; tài khoản Tạm dừng không vào Thống kê

Chủ dự án: "sửa ở đối chiếu hoặc nhập liệu, ai nhập thì được sửa, và tự động đồng bộ ngược lại, báo chuyến hiện chuyến
khớp"; "bỏ dòng đóng vai đi, giờ bạn theo phân quyền đi"; "ở phần nhân viên, tôi active tài khoản nào thì tài khoản đó
mới vào được PM thống kê này".

- Đối chiếu: BỎ hẳn thanh chọn vai trò (và API `my-side` của mục 11). Vai trò lấy theo quyền trong token: Sửa ở Nhập
  liệu Vận tải (`transport-reports:u`) → sửa cột Vận tải; Sửa ở Nhập liệu Khai thác (`excavation-reports:u`) → sửa cột
  Khai thác; có cả hai/không có → chế độ Thống kê (xem, yêu cầu sửa). Máy chủ (`ReconciliationService.updateTrips`) chặn
  sửa bên không có quyền Sửa tương ứng + phạm vi đơn vị như cũ.
- Đồng bộ hai chiều: Nhập liệu và Đối chiếu sửa CÙNG bản ghi chuyến (không có bản sao); Nhập liệu + Đối chiếu đã tự cập
  nhật qua WebSocket — thêm cho trang Báo chuyến (`useReconciliationLiveUpdates`).
- Báo chuyến: chỉ chuyến đã khớp (giữ như mục 11).
- Điều phối `GET /auth/tk-token`: tài khoản `active=false` (Tạm dừng ở danh mục Cán bộ nhân viên) → 403, không vào được
  Thống kê kể cả khi phiên Điều phối còn hạn. (Đăng nhập Điều phối/SSO đã chặn Tạm dừng từ trước.) Hiện 3.248/3.248 tài
  khoản trên 6903 đang Hoạt động (mặc định khi tạo/nhập Excel).

Kiểm: Điều phối jest 200/200, Thống kê 223/223 PASS; build 4 dịch vụ + deploy 6903 OK. Chưa kiểm UI bằng tài khoản thật.

## 13. (#298, 2026-11-30) Nút bật/tắt "Dùng Thống kê"; chỉ dùng tài khoản Điều phối; bỏ cột Phân quyền; bảo vệ admin

Chủ dự án: "cho nút tắt bật"; "tài khoản sẽ giống như tài khoản điều phối"; "phần mềm thống kê sẽ dựa vào chức vụ để
phân quyền"; "xóa giúp tôi cột phân quyền, lưu ý là đối với admin không được xóa account nhé, để phân quyền cao nhất".

- Điều phối `User.thongKeAccess` (mặc định TẮT) + `PUT /api/permissions/users/:id/thong-ke-access` (chỉ admin; trường
  này bị lọc khỏi mọi API CRUD khác). `GET /auth/tk-token`: chặn tài khoản Tạm dừng VÀ tài khoản chưa bật (trừ admin).
  Danh mục Cán bộ nhân viên: cột "Dùng Thống kê" có ô bật/tắt (admin), admin hiện "Luôn có".
- Thống kê chỉ dùng tài khoản Điều phối: `app.auth.local-login-enabled` (env `AUTH_LOCAL_LOGIN`, compose gộp đặt
  "false") → `/api/auth/login`, `/refresh-local` trả 403 (đã kiểm sống qua `/tk-api/api/auth/...`). FE Thống kê mở thẳng
  `/thong-ke/...` (không nhúng) → chuyển sang Điều phối `/tk/...` thay vì hiện form đăng nhập riêng.
- Quyền Thống kê vẫn suy từ Phòng ban → Chức vụ → Tài khoản của Điều phối (`toTkPermissions`) — không đổi.
- Cán bộ nhân viên: bỏ cột "Phân quyền" và ô "Vai trò (quyền cơ bản)"; PUT /users/update bỏ qua `role`; tài khoản
  admin không xoá/tạm dừng được (máy chủ 400). Vá: `POST /auth/register` (không cần đăng nhập) không còn gán được
  role=admin. (Nhập Excel cột "Quyền" vẫn còn — trang chỉ admin dùng.)

Kiểm: Điều phối jest 202/202, Thống kê 223/223 PASS; deploy 6903 OK (localhost 200; địa chỉ LAN 192.168.1.130:6903 hết
thời gian chờ từ chính máy này — mạng/tường lửa, không do bản deploy). Chưa kiểm UI bằng tài khoản thật.

## 14. (#300, 2026-11-30) Nhập liệu bỏ trạng thái; Thống kê chỉ xem ở Đối chiếu; "Tải trọng" → "Roda"

Chủ dự án: "Bảng Nhập liệu đâu còn trạng thái đối chiếu/khớp/cần sửa"; "Nhân viên phòng Thống kê sẽ chỉ vào nhìn thôi
chứ không thao tác duyệt nữa"; "Tải trọng của 2 bảng Nhập liệu > Roda".

- Nhập liệu Vận tải/Khai thác: bỏ cột "Trạng thái" ở 4 bảng (chuyến + nhiên liệu) và bộ lọc trạng thái.
- Đối chiếu, chế độ Thống kê (người có cả hai/không có quyền Sửa nhập liệu): cột thao tác chỉ còn nhãn Khớp / Chưa khớp /
  Cần sửa; bỏ nút Yêu cầu sửa, Xoá và "Yêu cầu sửa (n)" hàng loạt. (API duyệt/yêu cầu sửa vẫn cần quyền
  `reconciliation:a`, chỉ admin có.)
- Cột "Tải trọng" → "Roda" ở 2 bảng chuyến + nhãn form nhập (MiningBatchEntryModal, TransportHeaderDetailModal); tên
  cột khớp file Excel nhập vẫn nhận "Tải trọng" như cũ.
- Cán bộ nhân viên (Điều phối): cột "Dùng Thống kê" → "Phần mềm Thống kê".

Kiểm: build FE Thống kê + Điều phối, deploy 6903 OK (localhost 200). Chưa kiểm UI bằng tài khoản thật.

## 15. (#301, 2026-11-30) Nhập liệu Khai thác: đồng bộ form Tạo mới/Chỉnh sửa; bỏ bút Sửa từng chuyến; sửa ⋮ đè tiêu đề

Chủ dự án: "bắt đầu chỉnh sửa từ phần Nhập liệu khai thác"; "1. Đồng bộ form Tạo mới/Chỉnh sửa"; "bỏ bút Sửa ở từng
chuyến"; "dấu ba chấm đang trùng vào chữ ở title" (ảnh chụp bảng Khai thác).

- Chỉnh sửa Khai thác dùng CÙNG bảng phẳng `MiningFlatEntryModal` (mode="edit") thay form phiếu cũ
  `MiningBatchEntryModal` (không còn mở; giữ file vì kiểu dữ liệu phiếu dùng chung). Nạp các phiếu/chuyến đã chọn từ kho
  nháp (`useMiningDraftStore.sessions`) thành dòng (mỗi chuyến một dòng; cột theo đầu máy ở dòng đầu phiếu; Tầng xúc mang ẩn
  để không mất). Lưu: "sửa 1 chuyến" → API sửa chuyến (ngày/ca/máy xúc/thẻ lương + nội dung chuyến; ô Nơi chất tải/Nhiên
  liệu KHOÁ vì thuộc phiếu); phiếu → cập nhật cả phiếu theo mã cũ; dòng thêm mới → tạo phiếu mới. Nhân đôi dòng của phiếu
  = thêm chuyến vào phiếu đó.
- Bảng chuyến Khai thác: bỏ nút bút chì "Chỉnh sửa chuyến" ở từng dòng (sửa = chọn dòng + nút Chỉnh sửa).
- Tiêu đề cột: nút sắp xếp được xuống dòng, không tràn dưới dấu ⋮ (`tk-skin.css`); chừa 26px cho dấu ⋮ ở 4 bảng nhập liệu
  (Vận tải dùng chung CSS nên cũng được sửa).

Kiểm: build FE Thống kê OK (sau khi sửa 1 lỗi kiểu), deploy 6903. CHƯA kiểm giao diện (không đăng nhập được) — cần chủ dự
án thử: chọn 1 chuyến → Chỉnh sửa; chọn nhiều chuyến/phiếu → Chỉnh sửa; Thêm dòng khi sửa.

## 16. (#304, 2026-11-30) Nhập liệu Khai thác theo Phân loại (Than/Đất), cột khối lượng TỰ TÍNH, 3 danh mục mới

Chủ dự án: "Đầu tiên chọn Phân loại sau đó hiện biểu theo phân loại" (danh sách trường nguyên văn ở `.factory/context.md`
#303), "tự tính… vào sheet Than/Đất để lấy công thức, bỏ mục diện khai thác", "tên các trường nhập thì như tôi gõ";
chốt: "Mô hình lấy theo danh mục Mô hình, cho nhập liệu Khai thác chọn thêm Khu vực xúc", "tạo danh mục Hệ số tách bùn theo
xe, Định mức ca theo máy xúc (note logic nghiệp vụ)", "hằng số xít… khai theo tháng trong danh mục", "Vỉa xúc + ghi chú chính
là danh mục Nơi nhận tải (vỉa/kho)… đặt chung là Nơi dỡ tải (vỉa/kho)". Logic nghiệp vụ: `docs/KHAI_THAC_TU_TINH.md`.

- BE: chuyến Khai thác thêm `classification`, `excavationArea`, `receivingPoint` (Nơi dỡ tải (vỉa/kho) → receiving_points),
  `unloadingPoint` (Nơi chuyển đến → unloading_points), `surveyFactor`/`Soil`/`Mud`; phiếu: Nơi chất tải + Số thẻ lương KHÔNG
  bắt buộc (V8 drop NOT NULL; khoá chống trùng chuyến thêm khu vực/nơi). Null-safe ở Đối chiếu, xuất Excel, chuyển chuyến.
- BE: `ExcavationTripMetricsService` tính cột tự tính khi ĐỌC (không lưu) — gắn vào `ExcavationReportTripResponse.metrics`;
  API xem trước `POST /api/excavation-reports/metrics-preview` (quyền r). Danh mục mới (khung chung `MonthlyCatalogService`):
  `/api/xit-coefficients`, `/api/mud-split-coefficients`, `/api/shift-norms` (resource cùng tên; Điều phối module
  `tk-xit-coefficients`, `tk-mud-split-coefficients`, `tk-shift-norms`, menu Danh mục khác).
- FE: `MiningFlatEntryModal` viết lại — nút Phân loại ở đầu form, cột theo Than/Đất đúng tên chủ dự án gõ, cột xám lấy từ API
  xem trước (0,4 giây sau khi gõ), ⚠ ở STT khi thiếu danh mục; bỏ Nơi chất tải/Thẻ lương/Nhiên liệu khỏi form (phiếu cũ mang
  ẩn, sửa không mất). Bảng chuyến: thêm Phân loại, Khu vực xúc, Nơi dỡ tải (vỉa/kho), Nơi chuyển đến + cột tự tính; BỎ các
  giá trị mẫu giả khi ô trống ("KX1", "P15", "8753", "Nguyễn Xuân Bằng"…, năm 2026 cứng).
- Khác Excel (có chủ ý): Than xít không nhân Roda lần 2 (Excel `N*D*F*H` với D đã ×2/3). Ba chỗ công thức bùn trông lệch cột
  (BùnC NK lấy "BùnC" thay "Bùn NK tách từ Bùn chặn"; BùnƯ KR lấy "ĐấtC"; BCĐ NK = KR = "BùnC") — chủ dự án kiểm lại,
  danh mục cho khai trực tiếp nên không cần sửa code.

Kiểm: mvn 229/229 (thêm 6 test `ExcavationTripMetricsServiceTest`), jest Điều phối 202/202, vitest menu 24/24, V8 chạy OK,
3 bảng mới đã tạo, API mới trả 401 khi chưa đăng nhập. Deploy 4 dịch vụ 6903. CHƯA kiểm bằng tài khoản thật (kịch bản kiểm
API bằng token admin bị chặn quyền) và CHƯA kiểm giao diện.

## 17. (#305–#308, 2026-11-30) Nạp Book3; form Khai thác gộp chung; bảng xem = form; Đối chiếu tổng theo xe – máy xúc – ca

- Nạp Book3 vào 3 danh mục (SQL, Thời gian tạm 01–12/2026): 16 Định mức ca, 340 Hệ số tách bùn (bùn trộn AL/AM),
  2 Hệ số xít + Nơi dỡ tải STTT1/STTT2. Chưa nạp bùn chặn (chờ chọn BùnC/BCĐ).
- Form Khai thác MỘT form chung than + đất; loại cột theo Sản phẩm nghiệm thu của Chủng loại hàng (`kindOfCargo`).
- Bảng xem Nhập liệu Khai thác = đúng cột form; thứ tự/tên chủ dự án: Ngày, Ca, Số xe, Roda, Máy xúc, Tầng xúc, Nơi nhận
  tải (Vỉa xúc), Nhóm tầng xúc, Chủng loại hàng, Mô hình, Tỷ trọng, Số chuyến, Nơi dỡ tải, …
- Đối chiếu: chế độ "Tổng theo xe – máy xúc" (chủ dự án: "1 máy xúc sẽ xúc cho nhiều xe nên sẽ check theo xe - máy xúc, giờ
  ca"): `GET /api/reconciliation/vehicle-summary` cộng số chuyến mỗi bên theo khoá ghép (Ngày, Ca, Số xe, Máy xúc), dòng
  Khớp / Lệch / Thiếu Vận tải / Thiếu Khai thác, mặc định lọc dòng lệch; phạm vi xem như search. Test mới
  `vehicleSummary_sumsTripsPerVehicleExcavatorShift`. mvn 231/231, deploy TK BE+FE 6903; chưa kiểm UI.

## 18. (#316, 2026-12-01) Xoá danh mục: hiện "đang dùng ở đâu" + XOÁ MỀM giữ truy vết

Chủ dự án (ảnh xoá STTT2 ở Nơi dỡ tải báo "Data integrity violation"): "cho phép xóa, tuy nhiên bạn phải hiện xem data này
đang được sử dụng ở đâu, khi xóa sẽ xóa ở danh mục nhưng vẫn lưu truy vết ở những chỗ liên quan thay vì mất dữ liệu".

- `CatalogDeletionService`: bảng danh mục suy từ đường dẫn API (`/api/unloading-points` → `unloading_points`; loại trừ users,
  departments, positions, shifts, devices, report_periods, phiếu/chuyến, density/model/STD…); "đang dùng ở đâu" đọc KHOÁ NGOẠI
  THẬT (`pg_constraint`) rồi đếm dòng mỗi nơi; xoá mềm = ghi `catalog_deletions` (V9: mã/tên gốc, nơi dùng, người xoá), gắn
  hậu tố "(đã xoá #id)" vào mã/tên (chỗ tham chiếu thấy rõ, mã được giải phóng để tạo lại), dòng KHÔNG bị xoá → liên kết ở
  chuyến/hệ số giữ nguyên.
- `CatalogSoftDeleteWeb`: interceptor `DELETE /api/{danh-mục}/{id}` và `/bulk` — mục đang được dùng → xoá mềm (trả thành
  công), mục không ai dùng → controller xoá hẳn như cũ (bulk lẫn lộn: thay thân request chỉ còn id không ai dùng);
  ResponseBodyAdvice ẩn mục đã xoá mềm khỏi `GET /api/{danh-mục}` (trang danh mục + mọi ô chọn).
- `GET /api/catalog-usage/{danh-mục}/{id}` (@PublicApi + tự kiểm quyền "r" của danh mục đó). FE `DesignConfirmDelete` liệt kê
  "Đang được sử dụng ở: Hệ số xít: 1 dòng…" và đổi lời nhắc (ẩn khỏi danh mục, giữ truy vết).
- Test `CatalogDeletionServiceTest` (2). mvn 234/234; deploy TK BE+FE 6903; V9 OK; câu FK kiểm trên CSDL (STTT2: Hệ số xít 1).
  CHƯA kiểm qua giao diện/API có đăng nhập. Chưa có màn xem/khôi phục mục đã xoá mềm (dữ liệu ở bảng catalog_deletions).
