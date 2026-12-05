# Nâng cấp Điều phối đang chạy thật — rà soát tác động & quy trình (2026-10-07)

Phạm vi: nhánh `claude-dev` so với bản đang chạy thật `origin/main`. Nhánh gồm ~45 commit CHƯA phát hành
(không chỉ phần gộp Thống kê): chốt lệnh/báo cáo khi hoàn thành, tab Cấu hình giao diện, thiết kế lại
Báo cáo / Tổng quan / Lệnh sản xuất, header banner, và phần Thống kê. App Mobile (Flutter, thư mục
`MobileApp/`) dùng cùng REST API + Socket.IO.

## 1. Kết luận
Đọc mã (không có bằng chứng chạy thật với app Mobile): **không có blocker** khi cờ Thống kê để mặc định.
Cần xử lý/ xác nhận các điểm dưới trước khi nâng cấp.

## 2. Phần của Thống kê — mặc định KHÔNG làm gì
- `REACT_APP_TK_EMBED` (build-time frontend): chỉ `"true"` mới bật. Không đặt = không có menu Thống kê.
- `CATALOG_MASTER` (backend): không đặt = `catalogLock.js` là no-op tuyệt đối (return next() đầu hàm).
- `GET /api/auth/tk-token`, `POST /api/catalog-sync/tk`: route MỚI, không chen vào path cũ; thiếu `TK_AUTH_JWT_SECRET` → 503;
  sync mặc định dry-run. Không biến `TK_*` nào được đọc lúc khởi động.
- Field mới `externalTkId` (sparse, không unique) trên Device/DeviceType/DeviceModel/Department/Position/Shift/
  Location/Material: thêm tuỳ chọn, dữ liệu cũ không làm lỗi khởi động. Quay lại bản cũ an toàn (Mongoose strict bỏ qua field lạ).

## 3. Thay đổi HÀNH VI có chủ đích (từ các lượt trước) — phải báo khách + thử với Mobile
1. **Lệnh đã hoàn thành: sửa được trong 48 giờ, sau đó khoá** (`PUT /api/orders/:id`, `services/orderSnapshot.js#frozenEditDecision`,
   chỉnh được bằng env `ORDER_EDIT_WINDOW_HOURS`, mặc định 48). Mốc tính = `endTime` của lệnh.
   - **Trong 48 giờ**: sửa bình thường (kể cả thêm/bớt "phụ máy" `assistants`, thiết bị, ca, công việc...). Bản chụp đã chốt được
     chụp lại đúng các trường vừa sửa và có ghi lịch sử (`editedInWindow`), nên GET/báo cáo khớp dữ liệu mới.
   - **Quá 48 giờ**: đổi các trường bảo vệ (người nhận, trợ lý/phụ máy, thiết bị, xe, công việc, ca, ngày, giờ, nội dung, lô) → **HTTP 409**
     `{status:"error", message, reason:"expired", fields:[...]}`. Gửi lại đúng giá trị cũ vẫn 200. Chỉ admin + `forceEditFrozen:true` sửa được.
   - **Luôn khoá** (kể cả trong hạn): giờ kết thúc `endTime` (là mốc tính hạn, tránh kéo dài) và mở lại / đổi trạng thái lệnh (`reason:"reopen"|"endTime"`).
   - Lệnh thiếu `endTime` coi như đã quá hạn (khoá). Chưa thử với app Mobile thật.

2. **Response lệnh đã chốt**: có thêm `frozenAt`, `frozenSource`, tham chiếu lấy từ bản chụp (cùng bộ trường). Dart bỏ qua field lạ.
3. **Cron mới `*/10 * * * *`**: chốt (ghi `frozen`) tối đa 200 lệnh hoàn thành trong 48 giờ gần nhất + báo chuyến của chúng.
   Chỉ THÊM field, idempotent, không xoá. Lệnh/báo chuyến cũ hơn 48 giờ KHÔNG tự có bản chốt → chạy thủ công
   `node scripts/freeze-completed-orders.js --dry-run` rồi chạy thật **ngay sau deploy**.
4. **Index mới** `Order{status,frozen.at}`, `Report{frozen.at}` + các index sparse `externalTkId`...: Mongoose tự build lúc khởi động
   (không khoá ghi từ Mongo 4.2); tốn thời gian nếu collection lớn.
5. **`/api/uploads/put|get` yêu cầu đăng nhập** (trước đây mở hoàn toàn). Web và Mobile đều gửi Bearer sau khi đăng nhập.
   Nơi backend tự gọi `/uploads/get` để xuất Excel (8 chỗ trong export.routes.js) đã đổi sang ký URL trực tiếp
   (`utils/uploadImage.js#getSignedDownloadUrl`) — nếu không, chữ ký trong file Excel biến mất (401 bị nuốt).
6. **Số liệu báo cáo tháng cũ có thể khác** (bảng chấm công dùng roster theo thời điểm; sản lượng dùng dữ liệu đã chốt).
7. Sửa lỗi có sẵn trên main: `GET /api/devices/:id` (dùng biến chưa khai báo → 500) nay trả 200.

## 4. Mobile — điều cần xác nhận
- `MobileApp/lib/services/upload_service.dart` gọi `GET /uploads?fileName=&type=` và đọc `data` như chuỗi URL, trong khi backend
  (cả bản main) chỉ có `/api/uploads/put|get` trả `data:{uploadUrl,fileKey}` → mã Mobile trong repo đã LỆCH backend từ trước;
  APK đang chạy ở khách có thể là bản khác. Cần biết đúng phiên bản APK.
- Chưa thử app Mobile thật với 409 (context.md cũ cũng ghi vậy).

## 5. Hạ tầng
- CI/CD tự deploy khi push `main` (release) / `develop` (staging). KHÔNG push nhánh này lên `main`/`develop` cho tới khi sẵn sàng.
- Dockerfile, package.json, package-lock.json, workflows, compose release: KHÔNG đổi → không có dependency mới.
- `nginx_release.conf`: bỏ `X-Frame-Options SAMEORIGIN`, thay bằng CSP `frame-ancestors 'self'` + 3 origin Portal
  (118.70.151.69:1200/:1201/:50008 — :50008 là bản thử, nên xem lại). Mobile không ảnh hưởng.
- `nginx_thongke.conf` + `docker-compose.thongke-embed.yaml` chỉ dùng để chạy thử, không nằm trong đường deploy.
- Hard-code: điện thoại/fax trong banner (`HeaderBanner.tsx`), tên công ty mặc định (`BrandingProvider.tsx`).
- Nhánh đã gộp hotfix production `b88982f` (2/10, "không ghi lại thời gian bắt đầu sau khi sửa lệnh"). Trước khi deploy
  phải `git fetch` và gộp lại nếu `origin/main` có commit mới.

## 6. Quy trình nâng cấp đề xuất
1. `git fetch` + gộp `origin/main` vào nhánh phát hành; chạy `npm test` (backend) + `tsc` (frontend) trong container.
2. **Sao lưu MongoDB** (container `mongo_backup` đang có cron — vẫn nên dump thủ công ngay trước deploy) + ghi lại tag image đang chạy.
3. Thử trên STAGING với bản sao dữ liệu thật: đăng nhập Mobile, kết thúc lệnh, thêm phụ máy trên lệnh đã hoàn thành, check-in có ảnh,
   xuất Excel có chữ ký, mở báo cáo tháng cũ.
4. Deploy backend + frontend CÙNG LÚC (frontend mới chịu được backend cũ và ngược lại, nhưng không cần thử).
5. Ngay sau deploy: `node scripts/freeze-completed-orders.js --dry-run` → đọc → chạy thật. Theo dõi log cron `*/10` và thời gian build index.
6. Quay lại nếu có sự cố: chạy lại image/tag cũ (dữ liệu mới thêm `frozen`/`externalTkId` không làm hỏng bản cũ). Đừng restore Mongo
   trừ khi dữ liệu thật sự hỏng.

## 7. Bổ sung (2026-10-08): phân quyền Phòng ban → Chức vụ → Cán bộ nhân viên
- **Không đổi hành vi bản đang chạy** cho tới khi admin cấu hình: người chưa có quyền mới chạy `legacy` (4 vai trò cũ). Field mới đều tuỳ chọn
  (`Department.allowedModules`, `Position.department/permissions`, `User.customPermissions/permissions`), không migration, không index mới.
- `verifyToken` (mọi route) giờ populate lồng `position.department` — thêm 1 truy vấn nhỏ mỗi request; rollback an toàn (field lạ bị bỏ qua).
- Chỉ áp cho menu/danh mục/hệ thống/Thống kê/Báo cáo; **không** kiểm Lệnh sản xuất và API Mobile → Mobile không bị ảnh hưởng ngay cả khi cấu hình.
  Nhưng nếu cấu hình quyền cho cán bộ dùng Mobile thì các thao tác ghi danh mục/hệ thống của họ mới bị kiểm (Mobile bình thường không gọi).
- Khi bật `CATALOG_MASTER=thongke`: Phòng ban/Chức vụ KHÔNG còn bị khoá/đồng bộ; chỉ thiết bị, loại/chủng loại thiết bị, ca, vật liệu, điểm đổ tải.
- Thêm biến/route: `GET /api/permissions/modules`; không biến môi trường mới.

## 8. Cập nhật 2026-12-01: kế hoạch kiểm tra trước khi nâng cấp bản release thật (Lệnh sản xuất)
Hiện trạng đo được (chỉ đọc): bản thật = 4 container `release-*` + `mongo_backup` + `ktv_mongo_db` trên gdata (cổng 80/443/6868), image
`ecoteldev/*:release--ba778e2` (= `origin/main`, build 10/10/2026); backend được khởi động lại 30/11 07:20. `dev` hơn `main` 278 commit, `main` hơn
`dev` 1 commit (`ba778e2` sửa trùng tên sheet ở `export.routes.js` — CHƯA có trong dev, phải gộp trước). MobileApp: 0 file đổi giữa main và dev.
Cách phát hành duy nhất là CI/CD (push `main` -> build Docker Hub -> SSH deploy) nên mọi thay đổi code đi qua gộp vào `main` (cần chủ dự án duyệt).

Rủi ro đã xác minh (xếp theo mức độ), chi tiết xem hội thoại ngày 2026-12-01:
1. **Secret CI**: workflow của dev ghi `VITE_BASE_API`, `VITE_SOCKET_API_RELEASE`, `VITE_MAP_API_KEY` (main dùng `REACT_APP_*`). Thiếu secret = frontend build với URL API rỗng.
2. **Chốt lệnh (frozen)**: lệnh hoàn thành >48h bị khoá (PUT 409); cron 10 phút ghi thêm `frozen`; `scripts/freeze-completed-orders.js` chạy trên toàn bộ ~538 nghìn lệnh (TB 5,2 KB/lệnh) + ~492 nghìn báo chuyến sẽ GHI vào dữ liệu cũ, tăng dung lượng vài GB. Mobile chưa thử với 409.
3. **Mobile**: APK thật chưa rõ phiên bản; `upload_service.dart` lệch backend từ trước; `/api/uploads/put|get` nay bắt buộc Bearer (ảnh/avatar gọi không token sẽ 401).
4. **Index** mới trên orders/reports (build lúc khởi động trên bộ dữ liệu lớn): chưa đo thời gian/IO.
5. Hành vi mới khác: đăng ký không gán admin, admin không xoá/tạm dừng được, xoá mềm tài khoản (`deletedAt`), seed admin chỉ khi chưa có admin, `ROLES` sửa đúng (4 vai trò hiện có đều hợp lệ).
Không rủi ro: biến TK_*/CATALOG_MASTER/PORTAL để trống = tắt; migration phân quyền = không làm gì khi chưa có quyền ở chức danh; thêm field là cộng thêm, quay về image cũ an toàn.

## 9. Kết quả chạy kế hoạch kiểm tra (2026-12-01, diễn tập trên gdata :6883 với bản chụp dữ liệu THẬT)
Môi trường: Mongo `dieuphoimm` của :6883 = bản `mongodump` của `Lenh_sx` (bản thật, 1,56 GB, 2.949.077 bản ghi, 01/12 ~10:57); backend mới = `dev` @ 9e69733; backend cũ = image thật `release--ba778e2` chạy trên bản sao DB riêng. KHÔNG đụng bản thật (chỉ `mongodump` đọc).
1. **Gộp hotfix main `ba778e2`**: xung đột duy nhất ở `export.routes.js`; `dev` đã có bản sửa tương đương (`utils/sheetName.js` + test, hậu tố `_Chi tiết`) -> giữ bản dev. Còn thiếu 1 dòng: lỗi gõ `selcct` -> `select` ở populate vật liệu của export (dev vẫn còn 1 chỗ).
2. **Index**: build lúc khởi động trên 576.168 lệnh / 512.360 báo chuyến mất ~45 giây (Mongo không bị khoá). Backend mới dùng ~134 MB RAM.
3. **LỖI THẬT — tính năng chốt lệnh không chạy được trên dữ liệu thật**: `Device.material` khai báo ObjectId (ref DeviceModel) nhưng 199/458 thiết bị lưu CHỮ TỰ DO ("CAT 14M", "Hino"...). `services/orderFreeze.js` populate `material` -> `CastError`: (a) cron chốt bù `*/10` báo lỗi mỗi 10 phút; (b) `node scripts/freeze-completed-orders.js --dry-run` dừng ngay sau 1 giây; (c) chốt lúc hoàn thành lệnh bị `try/catch` nuốt (hoàn thành lệnh vẫn thành công nhưng KHÔNG có bản chụp). Khoá 48 giờ (409) vẫn hoạt động vì chỉ dựa vào `endTime`. Cần: sửa populate cho chịu được chuỗi, hoặc tắt chốt lệnh (công tắc) trước khi nâng cấp thật.
4. **So sánh API cũ/mới** (cùng dữ liệu, 3 vai trò admin/điều phối/nhân viên, 18 đường Mobile dùng + chi tiết lệnh/báo chuyến): 72/72 lượt ĐỌC cho cùng mã trạng thái và nội dung giống hệt, không có khoá bị mất/đổi kiểu. Luồng GHI giống app (tạo lệnh -> nhân viên thấy -> nhận -> hoàn thành -> sửa trong hạn): giống hệt (201/200/200/200). Khác BIẾT TRƯỚC: mở lại lệnh đã hoàn thành cũ 200 -> mới 409; sửa lệnh hoàn thành >48h cũ 200 -> mới 409 (`reason:"expired"`); `/uploads/put` không token cũ 400 -> mới 401.
5. **Diễn tập quay lại**: image cũ chạy trên DB đã qua code mới (index + trường mới + migration): khởi động bình thường, 70/72 lượt giống hệt, 2 lượt khác là `/notifications` do dữ liệu thử tạo ra (không phải lỗi). Quay lại bằng cách chạy lại tag `release--ba778e2` là an toàn.
6. **Hiệu năng (chưa kết luận)**: trên :6883 (Mongo giới hạn 2 GB RAM) `/devices` ~11-15 giây, `/orders` ~9-11 giây ở CẢ bản cũ và mới (bản thật có Mongo ~15 GB RAM nên có thể nhanh hơn); `/orders/:id` bản mới chậm hơn ~100-250 ms ở một số lệnh. Cần đo lại trên cấu hình giống bản thật.
7. **CHƯA kiểm được** (cần máy/quyền thật): app Mobile thật (thông báo đẩy, chụp ảnh/tải ảnh S3, Socket.IO), secret GitHub `VITE_*`, `/users/me` trả 500 ở cả cũ và mới với tài khoản thử (chưa rõ do dữ liệu tài khoản thử), nginx CSP/Portal.
Dọn: đã xoá tài khoản/lệnh thử, DB bản sao, container thử, file env chứa bí mật; 2 lệnh bị sửa nhầm khi thử đã khôi phục nguyên văn từ DB thật. Còn lại trên server (thư mục `shared/backups`): bản chụp thật `lenh_sx-prod-*.archive.gz` (1,56 GB), bản 6903, bản Mongo cũ của :6883.

## 10. KẾ HOẠCH RÀ SOÁT + NÂNG CẤP bản thật (2026-12-05) — CHỜ CHỦ DỰ ÁN DUYỆT, CHƯA DEPLOY GÌ
Yêu cầu: gộp `dev` (Lệnh + Thống kê + thay đổi mới) lên bản thật https://dieuhanhquanlythietbitcs.vn (gdata, 80/443/6868); (a) luồng GIAO LỆNH ở Lệnh sản xuất và NHẬN LỆNH / BÁO CÔNG qua điện thoại công nhân KHÔNG bị ảnh hưởng; (b) ai đang xem được module nào ở bản cũ thì giữ đúng module đó.

### 10.1 Hiện trạng bản thật (chỉ đọc, 2026-12-05)
- 5 container `release-*`/`ktv_mongo_db`/`mongo_backup` do compose `/home/root/ecotel_ktv/deployment/release/release-docker-compose.yaml`; image `ecoteldev/*:release--ba778e2` (= `origin/main`). Backend chạy 44 giờ, frontend/proxy/Mongo 7 tuần. RAM host 64 GB (trống ~41 GB), đĩa còn 91 GB (81% dùng).
- Mongo: `mongo:latest` KHÔNG ghim phiên bản — đang chạy **v9.0.2, FCV 8.0** (image 0f6605a5a605, dựng 10/10). `start-app.sh` luôn `down` + `pull` + `up` → lần deploy tới có thể kéo Mongo MỚI HƠN, đổi phiên bản chính trên dữ liệu thật. Phải ghim (xem 10.4).
- Dữ liệu: `Lenh_sx` 10,9 GB (nén 3,96 GB); 582.747 lệnh, 516.598 báo chuyến, 458 thiết bị, 31 đơn vị, 195 chức danh. Hôm nay ~1.600 lệnh + ~1.100 báo chuyến/24 giờ.
- Tài khoản (đều active): admin 10, điều độ (dispatcher) 11, quản lý (manager) 240, nhân viên (employee, chỉ dùng điện thoại) 2.993. Không ai có phân quyền mới (chưa tồn tại ở bản cũ).
- Biến môi trường backend bản thật: chỉ bộ cũ (JWT, MONGODB_*, AWS/S3, SMTP, FIREBASE_KEY_PATH...). KHÔNG có TK_*, CATALOG_MASTER, ORDER_FREEZE_ENABLED, PORTAL_* → mặc định các tính năng mới đều TẮT.
- Giờ thấp tải (14 ngày, giờ VN): đỉnh 05–07h, 13–15h, 21–23h (giao ca, ~3.300–6.600 lệnh/giờ); thấp nhất 09–11h (25–55 lệnh/giờ, ≤ 75 báo chuyến/giờ) và 16–18h, 00–03h. **Cửa sổ đề xuất: 09:30–11:00.**

### 10.2 Khác biệt `main` (bản thật) ↔ `dev` — đã đo
- `dev` hơn `main` 394 commit; `main` hơn `dev` 1 (`ba778e2` sửa trùng tên sheet — đã có bản tương đương trong dev, chỉ còn lỗi gõ `selcct`→`select` ở populate vật liệu của export). MobileApp: 0 file đổi.
- Backend: 86 file (7.915 dòng thêm). Phụ thuộc MỚI: `ioredis`, `jwks-rsa` (mục 5 ở trên từng ghi "không có dependency mới" — nay đã SAI). Compose/Dockerfile/nginx release: nginx đổi CSP (bỏ X-Frame-Options); workflow CI đổi tên secret `REACT_APP_*` → `VITE_*`.
- Từ lần diễn tập 01/12 (dev@9e69733) tới nay backend đổi thêm 17 file (auth, user, order, device, report, shiftReport, export, analysic, sheetReport...) → **phải chạy lại đối chiếu API với bản cũ** (10.5).
- Frontend chuyển CRA → Vite; bản thật build bằng CI từ secret GitHub. Không kiểm được secret từ máy này (`gh secret list` không có quyền).

### 10.3 PHÁT HIỆN: yêu cầu (b) hiện CHƯA được đáp ứng nếu bật Thống kê như đang chạy ở :6883
Bản cũ (đã đọc `main:Header.tsx`) — module web theo vai trò (employee KHÔNG vào được web, chỉ điện thoại):
| Module web | admin | manager | dispatcher |
|---|---|---|---|
| Tổng quan, Lệnh sản xuất | ✓ | ✓ | ✓ |
| Công việc của tôi | – | ✓ | – |
| Báo cáo | ✓ | ✓ | ✓ |
| Hệ thống | ✓ | – | – |
| Thiết bị (Phân loại, Chủng loại, Thông tin xe, Thông tin máy), Mô hình xe, Cán bộ nhân viên, Đơn vị | ✓ | ✓ | ✓ |
| Biện pháp an toàn, Cung độ, Vật liệu, Điểm đổ tải, Công việc, Chức danh nghề nghiệp, Ca làm việc | ✓ | ✓ | – |
Bản `dev` với người CHƯA cấu hình quyền (chế độ "legacy") giữ đúng bảng trên CHO PHẦN ĐIỀU PHỐI (`config/modules.js` + `allowModule`), NHƯNG:
1. **Thống kê tự hiện cho 251 người**: mọi module `tk-*` (Nhập liệu Khai thác/Vận tải, Đối chiếu, Sản lượng, ~40 danh mục) có `legacy = admin, manager, dispatcher` (`config/modules.js`, `thongkeMenu.ts: TK_LEGACY_ROLES`, `tkToken.js: ROLE_RULES`). Bật `VITE_TK_EMBED` = 240 quản lý + 11 điều độ thấy cả menu Thống kê dù chưa ai cấp (bấm vào bị 403 vì `thongKeAccess` mặc định tắt — vẫn là thay đổi giao diện không mong muốn). Mục "Chức vụ" (mới) cũng hiện cho quản lý.
2. **Mất mục đang thấy**: khi `TK_EMBED` bật, `Ca làm việc`, `Phân loại thiết bị`, `Chủng loại thiết bị` bị ẩn khỏi menu Điều phối (`CATALOG_PATHS_MOVED_TO_TK`) và chỉ còn ở menu Thống kê → nếu sửa mục 1 thì quản lý/điều độ mất hẳn 3 mục này.
3. **Phạm vi DỮ LIỆU lệnh rộng hơn** (quyết định của chủ dự án 01/12 "Cho xem mọi đơn vị"): bản cũ quản lý chỉ thấy lệnh đơn vị mình, điều độ thấy lệnh đơn vị mình + lệnh do điều độ tạo; bản mới mọi vai trò thấy mọi đơn vị. Cần chủ dự án xác nhận áp cho bản thật (đây là thay đổi dữ liệu nhìn thấy, không phải module).
4. Tab mới "Bảng điều hành" và bảng "Năng suất PXVT" (đọc Google Sheet từ server) nằm TRONG module Tổng quan → ai xem Tổng quan là thấy; cần xác nhận chấp nhận.
**Cách sửa đề xuất (cần code, chưa làm):** (i) `tk-*` + `official-positions` legacy = chỉ admin (backend `modules.js`, frontend `TK_LEGACY_ROLES`, `tkToken.js`) → quản lý/điều độ không thấy Thống kê cho tới khi admin cấp ở Hệ thống > Phân quyền hoặc bật "Dùng Thống kê"; (ii) 3 mục di chuyển vẫn hiện ở menu Điều phối với người ở chế độ legacy; (iii) thêm test "độ lệch menu so với bản cũ" theo bảng trên cho 4 vai trò (fixture lấy từ `main`) — bất cứ module nào lệch là fail.

### 10.4 Rủi ro hạ tầng/phát hành
1. **Đường phát hành**: CI/CD (push `main`) chỉ build/deploy phần Điều phối (5 container). KHÔNG có Thống kê (Spring Boot + Postgres + Redis + frontend riêng + route nginx `/thong-ke`, `/tk-api`) và cũng không có cấu hình TLS cho route đó (`nginx_release_thongke.conf` chỉ dùng với compose gộp). Có 2 cách:
   - **Cách A (khuyến nghị, 2 giai đoạn):** GĐ1 nâng cấp phần Điều phối qua đúng đường CI/CD hiện có (frontend build KHÔNG có `VITE_TK_EMBED` → không có menu Thống kê; `ORDER_FREEZE_ENABLED` để trống). GĐ2 (sau ≥ 1 tuần ổn định) dựng Thống kê riêng + bật `VITE_TK_EMBED` sau khi đã làm 10.3.
   - **Cách B (một lần):** chuyển bản thật sang compose gộp (`docker-compose.unified.yaml`), build 5 image ngay trên server (~90 phút), cần quyền root vào `/home/root/ecotel_ktv/...` (thư mục Mongo `.mongodb-data`, chứng chỉ `/etc/ssl/mydomain`) mà tài khoản deploy hiện không có; thay luôn Mongo/proxy → rủi ro cao hơn hẳn với bản đang chạy cho 3.000 công nhân.
2. **Ghim phiên bản Mongo** trong compose bản thật (digest của image đang chạy, v9.0.2) trước khi chạm `start-app.sh`, và đổi quy trình để KHÔNG tạo lại `ktv_db` khi chỉ nâng cấp backend/frontend (`up -d --no-deps` từng dịch vụ).
3. **Secret GitHub** `VITE_BASE_API`, `VITE_SOCKET_API_RELEASE`, `VITE_MAP_API_KEY` phải có; thiếu thì frontend build với URL API rỗng (đăng nhập hỏng). Cần chủ repo xác nhận.
4. **Index mới** (orders/reports): diễn tập 01/12 mất ~45 giây trên bản chụp; bản thật 582.747 lệnh — Mongo không bị khoá nhưng backend khởi động chậm/ghi chậm trong lúc build → chọn giờ thấp tải; backend cũ chết lúc `down` → công nhân gián đoạn ~1–3 phút (app Mobile thử lại).
5. **Chốt lệnh để TẮT** (không đặt `ORDER_FREEZE_ENABLED`) → không khoá 48 giờ, không ghi `frozen`, không chạy `freeze-completed-orders.js`. Đã sửa lỗi dữ liệu `material` chữ tự do (01/12) nhưng vẫn khuyến nghị để tắt ở GĐ1.
6. Dung lượng: sao lưu `mongodump` ~1,6–4 GB nén, đĩa còn 91 GB → đủ. Không chạy dọn dẹp image/volume rộng (`docker image prune -f` trong CI chỉ xoá image không dùng).

### 10.5 Bằng chứng cần có trước khi nâng cấp (KHÔNG đụng bản thật)
1. Gộp `origin/main` vào `dev` (sửa `selcct`), chạy `npm test` (backend), `tsc`+vitest (frontend), build image trong container.
2. Sửa 10.3 + test độ lệch menu theo vai trò (4 vai trò × bảng module).
3. Lấy bản `mongodump` MỚI của `Lenh_sx` (chỉ đọc) → nạp vào :6883 (đã làm 01/12; làm lại cho dữ liệu hôm nay) → **chạy lại đối chiếu API bản cũ (image thật `release--ba778e2` trên bản sao DB riêng) ↔ bản mới (dev HEAD) cho 3 vai trò + ~25 đường điện thoại gọi** (login, register, devices*, shifts, jobs, locations, materials, departments, safetyMeasures, orders GET/PUT/POST/DELETE, orders/checkin, orders/scanWork, reports POST/DELETE/getByOrder, shiftReports POST/PUT/GET, users/changepass|addphone|me DELETE): mong đợi mọi lượt giống hệt trừ các khác biệt đã biết (mở lại lệnh hoàn thành khi bật chốt; `/uploads/*` bắt buộc đăng nhập; `/auth/register` không gán admin).
4. **Thử luồng thật**: tạo lệnh trên web (điều độ) → công nhân nhận trên điện thoại → check-in, quét công việc, báo chuyến, báo công, hoàn thành, sửa phụ máy → web thấy đúng. Cần 1 điện thoại + APK ĐÚNG phiên bản đang phát cho công nhân trỏ vào :6883 (build APK nội bộ hoặc đổi URL) — chưa có; `upload_service.dart` trong repo gọi `/uploads?fileName=` (lệch backend từ trước) nên phải xác nhận APK thật đang gọi đường nào (chụp ảnh khi check-in).
5. Diễn tập quay lại (đã làm 01/12 với image cũ trên DB đã qua code mới: OK) — làm lại với bản chốt cuối.

### 10.6 Quy trình nâng cấp (Cách A, giai đoạn 1) — mỗi bước cần chủ dự án nói "làm"
0. T−1 ngày: báo công nhân/quản lý cửa sổ 09:30–11:00; chốt checklist 10.5 đã đạt; có người cầm điện thoại thật sẵn sàng.
1. 09:00 `mongodump` thủ công Lệnh (kèm `mongo_backup` đã có), ghi digest image đang chạy (`release--ba778e2`), chụp `docker ps`.
2. 09:30 gộp `dev` vào `main` (PR do chủ dự án duyệt) → CI build + deploy. Theo dõi log backend: kết nối Mongo, build index, không lỗi cron.
3. +5 phút kiểm tra: `/api/system-info` 200; đăng nhập web từng vai trò (so menu với bảng 10.3); điện thoại: đăng nhập, nhận lệnh, check-in, báo chuyến; `GET /orders` thời gian phản hồi; số lệnh = trước.
4. Giám sát 24 giờ qua 3 đỉnh giao ca (05–07h, 13–15h, 21–23h): lỗi 4xx/5xx, độ trễ, khiếu nại công nhân. Tiêu chí quay lại: đăng nhập/nhận lệnh/báo chuyến của điện thoại lỗi, hoặc 5xx tăng đột biến → chạy lại tag `release--ba778e2` (dữ liệu mới thêm field/index không làm hỏng bản cũ), KHÔNG restore Mongo trừ khi dữ liệu hỏng.
5. Giai đoạn 2 (Thống kê) làm riêng sau, theo `docs/UNIFIED_DEPLOY.md`, chỉ khi 10.3 đã xong.

### 10.7 Việc cần chủ dự án quyết định
(1) Cách A (2 giai đoạn) hay B (một lần)? (2) Xác nhận 10.3: Thống kê ẩn với quản lý/điều độ cho tới khi admin cấp. (3) Xác nhận phạm vi lệnh "xem mọi đơn vị" cho bản thật (10.3.3) và hai mục mới trong Tổng quan (10.3.4). (4) Người cầm APK/điện thoại thật + APK đúng phiên bản. (5) Quyền: chủ repo kiểm secret `VITE_*`, và ai được merge `main`.

## 11. Rà soát tác động lên luồng điện thoại (2026-12-05, đối chiếu code `origin/main` ↔ `origin/dev`, CHƯA chạy trên máy thật)

Phạm vi so sánh: mọi API mà `MobileApp/lib/services/*` gọi. MobileApp không đổi file nào giữa hai nhánh; chỉ backend đổi
(67 file). Chủ dự án nói "phần Lệnh không sửa gì" — đúng với **luồng nghiệp vụ** (giao lệnh, nhận lệnh, check-in, báo
chuyến, báo cáo ca: cùng logic, cùng dữ liệu ghi xuống) nhưng **không đúng tuyệt đối ở phía API**: 5 điểm dưới đây khác
`main` và điện thoại đi qua được.

### 11.1 Không đổi hành vi (đã đọc diff, an toàn khi công tắc `ORDER_FREEZE_ENABLED` để TẮT)
- `POST/PUT /orders`, `/orders/checkin`, `/orders/scanWork`, `PUT /orders/:id` (đổi trạng thái, giải phóng thiết bị, thông báo đẩy): giữ nguyên;
  khoá/chốt 48h chỉ chạy khi `isFreezeEnabled()`; `applyFrozen*` trả nguyên bản khi không có `frozen`.
- `POST /reports`, `PUT /reports/update/:id`, `GET /reports/getByOrder`: thêm 1 truy vấn đọc `frozen` rồi trả nguyên; công thức sản lượng
  không đổi (tham số `acceptedProduct` mới rơi về giá trị cũ khi không có bản chụp). `/shiftReports`: không đổi khi công tắc tắt.
- `/auth/login` (thêm trường `thongKeAccess`, app bỏ qua), `/auth/register` (chỉ chặn role=admin), `/users/changepass|addphone|save-token`, `DELETE /users/me`.
- Chặn phân quyền mới (`enforceWrites/enforceRead`) chỉ chạy với tài khoản đã cấu hình; tài khoản chưa cấu hình = "legacy" đi qua như cũ. Prod hiện chưa ai được cấu hình.
- `catalogLock` chỉ tác dụng khi đặt `CATALOG_MASTER`; để trống = không khoá.
- Khởi động lần đầu: `permissionMigration` tạo 1 bản ghi `AppSetting` đánh dấu (prod chưa có chức danh gắn phòng ban → thêm 0 mục); Mongoose tạo thêm chỉ mục
  `Order{status,frozen.at}`, `Report{frozen.at}`, `externalTkId/externalTaiSanId` (sparse) → nên chạy trong khung giờ thấp tải.

### 11.2 KHÁC `main` và điện thoại đi qua (cần chủ dự án quyết)
| # | API điện thoại gọi | Bản cũ | Bản dev | Ai bị ảnh hưởng |
|---|---|---|---|---|
| A | `GET /devices` (ô chọn xe/máy ở ~10 màn: chọn xe, giao lệnh, nhật ký chuyến…) | manager + **employee** chỉ thấy thiết bị **đơn vị mình** | thấy **thiết bị mọi đơn vị** (458) | công nhân, quản lý trên điện thoại |
| B | `GET /users/getOne/salaryCodeOrName` (ô nhập mã lương `pay_roll_input`) | manager + **employee** chỉ tìm trong đơn vị mình; dispatcher: đơn vị mình + quản lý | tìm **mọi đơn vị** | công nhân, quản lý, điều độ |
| C | `GET /orders`, `/orders/count_status` (danh sách giao lệnh trên điện thoại của quản lý/điều độ) | manager: lệnh đơn vị mình; dispatcher: đơn vị mình + lệnh do điều độ tạo | **mọi đơn vị** | quản lý, điều độ (điện thoại có màn giao lệnh riêng cho 3 vai trò admin/manager/dispatcher — `main.dart`, `task_assignment_*`) |
| D | `GET /users` (danh sách người nhận lệnh khi giao) | manager/dispatcher: đơn vị mình | mọi đơn vị | quản lý, điều độ |
| E | `GET /uploads/put`, `/uploads/get` (ảnh check-in/check-out qua S3) | không cần token | **bắt buộc Bearer** | công nhân chụp ảnh |

- A–D đều là hệ quả quyết định "Cho xem mọi đơn vị" (01/12) viết cho **giao diện máy tính** nhưng nằm ở API dùng chung, nên điện thoại cũng bị.
  **Đề xuất:** giữ "xem mọi đơn vị" cho web, còn các lời gọi từ điện thoại giữ nguyên lọc theo đơn vị cũ — cách tối giản: vai trò `employee` luôn giữ khoá
  đơn vị cũ ở A và B (công nhân không vào web được nên không mất gì), manager/dispatcher giữ nguyên quyết định hiện tại nếu chủ dự án đồng ý (C, D). Thêm test hồi quy cho A–D.
- E: mã nguồn MobileApp trong repo gọi `GET /uploads?fileName=…&type=…` — đường này **không tồn tại ở cả `main` lẫn `dev`** (backend chỉ có `/uploads/put|get`),
  nên APK đang cài trên máy công nhân nhiều khả năng **không phải build từ đúng mã này** (hoặc ảnh check-in đang hỏng sẵn). `ApiService` của app luôn gắn Bearer
  nên nếu APK gọi `/uploads/put` qua `ApiService` thì không sao; nếu gọi bằng client trần không token thì sẽ **bị 401 sau nâng cấp**.
  → Việc bắt buộc: lấy đúng APK đang phát, thử chụp ảnh check-in trên 6883 (điện thoại thật hoặc bắt gói tin). Nếu không chắc: giai đoạn 1 để `/uploads/*` mở như `main`, siết sau.

### 11.3 Việc làm tiếp (chưa làm — chờ duyệt)
1. Sửa A, B (và C, D nếu chủ dự án muốn) để điện thoại không đổi; viết test hồi quy.
2. Chạy lại đối chiếu API `release--ba778e2` ↔ `dev` (17 file backend đổi từ lần diễn tập 01/12) với tài khoản `employee`, `manager`, `dispatcher` thật, kèm điện thoại thật trên 6883 (giao lệnh → nhận lệnh → check-in có ảnh → báo chuyến → báo cáo ca).
3. Các mục §10 (menu Thống kê cho quản lý/điều độ, ghim Mongo, 3 mục danh mục bị chuyển, cách A/B).

## 12. Nâng cấp CHỈ giao diện lên bản thật (2026-12-05, quyết định của chủ dự án: "không ảnh hưởng database và luồng hiện có")

Chọn phương án an toàn nhất: **backend, Mongo, nginx proxy, app điện thoại KHÔNG đổi**; chỉ thay file tĩnh của container frontend bản thật
`release-ktv_Frontend_service-1` bằng giao diện mới của `dev` (Lệnh sản xuất, Tổng quan/Dashboard, bảng danh mục). Vì backend cũ thiếu các API mới nên
giao diện được build với cờ `VITE_LEGACY_BACKEND=true` (commit `34ca463`, `WebApp/Frontend/src/config/features.ts`): ẩn tab Bảng điều hành, panel
Năng suất PXVT, nút lọc cột kiểu Excel của Lệnh sản xuất, danh mục Chức vụ, Hệ thống > Cấu hình giao diện/Phân quyền/Khoá sổ, cột Chức vụ / Phần mềm Thống kê,
lời gọi `/settings/branding`; giữ thông báo cũ khi công nhân đăng nhập web. Build arg: `VITE_BASE_API=/api`, `VITE_SOCKET_API=wss://www.dieuhanhquanlythietbitcs.vn`
(đọc từ bundle bản thật), KHÔNG đặt `VITE_TK_EMBED`.

**Kiểm tra trước khi triển khai (diễn tập trên gdata, mạng riêng `rh_net`, cổng nội bộ 6884, CSDL tạm = bản chụp 6883):** backend `release--ba778e2`
(đúng ảnh bản thật) + giao diện mới. 21 màn (Tổng quan, Lệnh sản xuất, Công việc của tôi, mọi danh mục, Báo cáo, Thông báo, Hệ thống…) tải được, không lỗi
console, không lời gọi API nào lỗi do giao diện mới (chỉ 500 của ảnh đại diện S3 vì CSDL tạm không có AWS); menu admin/manager/dispatcher khớp đúng bản cũ;
danh sách Lệnh hiển thị đúng số liệu theo vai trò của backend cũ; công nhân vẫn bị chặn đăng nhập web. Dịch vụ lọc dữ liệu theo đơn vị do backend cũ quyết
(manager chỉ thấy đơn vị mình như cũ). `tsc` + build sạch; vitest FE 48/48 test chạy được (1 file cần môi trường jsdom, không liên quan thay đổi).
Form Thêm/Sửa/Chuyển ca lệnh: so diff với `main` chỉ đổi bộ chọn ngày (`workingDate` vẫn tính bằng `dayjs.utc(format("YYYY-MM-DD"))`), service gọi API không đổi.

**Cách triển khai (đã làm 2026-12-05 ~15:33 VN):** `docker cp` bản dựng mới vào `/usr/share/nginx/html` của container frontend bản thật, `index.html` chép CUỐI CÙNG;
các file cũ (`/static/js/main.d5bd49d3.js`…) giữ nguyên nên tab đang mở bản cũ vẫn chạy. Không restart container nào, không reload nginx, không chạm backend/Mongo.
- Sao lưu bản cũ: `/opt/factory/DIEU-PHOI-MM/prod-frontend-backup/20261205-083330/html` (trên gdata). Bản dựng mới: `/opt/factory/DIEU-PHOI-MM/prod-frontend-new/legacy-ui-34ca463`.
- **Hoàn tác (vài giây):** `docker cp /opt/factory/DIEU-PHOI-MM/prod-frontend-backup/20261205-083330/html/. release-ktv_Frontend_service-1:/usr/share/nginx/html/`
- Kiểm sau triển khai (qua proxy 443, Host dieuhanhquanlythietbitcs.vn): `/` trả `assets/index-vF7x-8qF.js` (200, application/javascript) + css 200; `/api/system-info` 200;
  `/api/orders` không token 401 (đúng như cũ); `/system` 200; chunk cũ 200; mọi container `release-*`, `ktv_mongo_db`, `mongo_backup` không restart. Cổng 6868 vốn không có tiến trình lắng nghe (nginx chỉ nghe 80/443) — đã như vậy trước khi triển khai.

**Hạn chế cần biết:**
1. Đây là "vá nóng" lớp ghi của container: lần **push `main` kế tiếp** (CI/CD `start-app.sh` down+pull+up) sẽ tạo lại container từ ảnh build của `main` và **giao diện quay về bản cũ**. Muốn bền: đưa phần `WebApp/Frontend` này vào `main` và đặt `VITE_LEGACY_BACKEND=true` (+đổi tên secret REACT_APP_* → VITE_* trong CI) — chủ dự án duyệt.
2. Bản này KHÔNG có: Bảng điều hành máy xúc, Năng suất PXVT, lọc cột kiểu Excel, Chức vụ, Phân quyền mới, Cấu hình giao diện, Thống kê (đúng yêu cầu: chưa đụng backend).
3. Phạm vi dữ liệu ("Cho xem mọi đơn vị") và mọi API điện thoại giữ nguyên bản cũ vì backend không đổi → mục 11.2 (A–E) không còn áp dụng cho phương án này.
4. Chưa thử trên máy thật bằng tài khoản thật (không có mật khẩu bản thật) — nên để một admin đăng nhập kiểm tra Tổng quan, Lệnh sản xuất, một danh mục.
