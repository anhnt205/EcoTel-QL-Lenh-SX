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
