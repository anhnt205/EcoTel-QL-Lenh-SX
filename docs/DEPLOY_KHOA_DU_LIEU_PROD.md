# Triển khai cơ chế KHOÁ DỮ LIỆU lên bản thật (gdata, https://dieuhanhquanlythietbitcs.vn) — kế hoạch + kết quả diễn tập

Soạn 2026-12-05. **CHƯA triển khai** — chờ chủ dự án duyệt từng bước. Không liên quan Thống kê (không `VITE_TK_EMBED`, không `CATALOG_MASTER`, không `TK_*`).

## 1. Yêu cầu (chủ dự án 2026-12-05)
1. Thông tin Lệnh sản xuất **sau 48 giờ bị khoá**.
2. Sau đó thông tin xe, máy, các danh mục có thay đổi **cũng không làm đổi dữ liệu cũ đã khoá**.
3. Báo cáo phải **đúng, đủ theo ngày**.
4. **Chỉ admin** mở khoá để sửa.
5. Server đang vận hành thật (công nhân dùng điện thoại) → **không gián đoạn**; hỏi trước khi triển khai.

## 2. Phương án: backend TỐI THIỂU trên nền `main` (nhánh `release-lock`)
Không dùng cả backend `dev`: nhánh `release-lock` = đúng `origin/main` + riêng phần khoá/chốt (19 file, commit `1b28d61`). **Không** mang theo: phạm vi "xem mọi đơn vị",
`/uploads` bắt token, phân quyền mới, catalog lock, Thống kê, settings/branding, dispatch-board, sheet-reports, dependency mới (`package.json` không đổi so với `main`).
Nhờ đó các điểm A–E ở `UPGRADE_CHECKLIST.md` §11 (điện thoại thấy rộng hơn, upload cần token…) **không xảy ra**; backend vẫn là bản `main` về mọi luồng, chỉ thêm khoá/chốt.
Cùng nội dung (cộng sửa lỗi dưới đây) đã được đưa vào `dev` (commit `8a76d5e`, `112c7e4`) để hai nhánh không lệch nhau.

Hành vi mới (công tắc `ORDER_FREEZE_ENABLED=true`, mặc định TẮT):
- Lệnh `completed`: ghi bản chụp `frozen` (người nhận, đơn vị, thiết bị, máy xúc, ca, công việc, vật liệu, điểm đổ…) ngay khi hoàn thành; mọi API/báo cáo đọc theo bản chụp → đổi mã xe, đơn vị, tên danh mục về sau **không** đổi lệnh/báo chuyến cũ.
- Trong **48 giờ** kể từ `endTime`: sửa như cũ (thêm phụ máy…), bản chụp tự cập nhật phần vừa sửa. **Quá 48 giờ**: đổi trường bảo vệ → HTTP **409** `reason:"expired"`; gửi lại đúng giá trị cũ vẫn 200 (app hay gửi nguyên form).
- `endTime` luôn khoá; mở lại / đổi trạng thái lệnh đã hoàn thành luôn bị chặn (**kể cả admin**).
- **Admin mở khoá**: `PUT /orders/:id` + `forceEditFrozen:true` (chỉ vai trò admin; manager gửi vẫn 409), ghi lịch sử `History` (`forceEditedFrozen`, các trường đã sửa) và chụp lại đúng phần sửa. Giao diện: nút **Sửa** của lệnh hoàn thành chỉ bật cho admin; lưu bị khoá → hộp xác nhận "Bạn là quản trị viên: mở khoá để sửa?" → đồng ý mới gửi (`OrderService.update`).
- Cron `*/10 * * * *` chốt bù lệnh vừa hoàn thành; báo chuyến/báo cáo ca chụp thông tin xe, máy xúc, điểm, vật liệu; báo cáo/xuất Excel (`export.routes.js`), sản lượng theo thiết bị (`analysic`) và tính lại sản lượng (`cron`, `report.routes`) dùng dữ liệu đã chốt; điểm danh theo đơn vị **tại thời điểm** (`utils/roster.js`).

## 3. Thay đổi trên CSDL thật (cần biết trước)
Mọi thay đổi chỉ THÊM, đảo ngược được, **không sửa/xoá dữ liệu cũ**:
| Việc | Chi tiết | Đảo ngược |
|---|---|---|
| Chỉ mục mới | `orders{status,frozen.at}`, `reports{frozen.at}` (Mongoose tạo lúc khởi động); `histories{entity,createdAt}` + `histories{snapshot.department._id}` (một phần), `shiftreports{orderId}` — **tạo thủ công trước khi chạy** (xem §5 B1). Build trên bản chụp thật: 9 giây (history), <1 giây (shiftreports) | `dropIndex` |
| Trường `frozen` trên lệnh/báo chuyến | mỗi lệnh hoàn thành +~1,5–5 KB; toàn bộ ~538 nghìn lệnh + ~516 nghìn chuyến ≈ vài GB | `updateMany({}, {$unset:{frozen:1}})` |
| Lệnh/chuyến mới hoàn thành về sau | tự có `frozen` | như trên |
Mongo bản thật hiện không có chỉ mục `histories.entity` / `shiftreports.orderId`: thiếu thì mỗi lệnh khôi phục quét toàn bảng (đã đo: ~1 giây/lệnh ⇒ vài ngày) — vì vậy phải tạo trước.

## 4. Kết quả diễn tập (gdata, mạng riêng `rl_net`, CSDL tạm = bản chụp 6883 của dữ liệu thật 01/12, 545 nghìn lệnh / 492 nghìn chuyến / 1,1 triệu History)
Backend cũ = ảnh thật `release--ba778e2`; backend mới = `ktv_backend_lock:lock-1b28d61` chạy CÙNG CSDL.
- **Test đơn vị**: 62/62 (`jest`), gồm test hồi quy cho các lỗi tìm ra bên dưới.
- **Kịch bản khoá** (`scn.js`, API thật): **18/18 đạt** — 409 sau 48h cho manager/công nhân; gửi lại giá trị cũ 200; admin không kèm mở khoá 409; manager gửi `forceEditFrozen` vẫn 409; đổi giờ kết thúc 409; admin mở khoá 200 + có `History`; trong 48h thêm phụ máy 200; mở lại lệnh 409; **đổi mã thiết bị / mã đơn vị → lệnh, báo chuyến, sản lượng theo ngày (vhk/vhx/tkm) của lệnh đã khoá không đổi** (đối chứng bản cũ: đổi theo).
- **Luồng ghi như app** (`scn2.js`): nhận lệnh → hoàn thành trên 4 loại công việc (gạt, xe, sửa chữa, khác): 200/200, có `frozen` nguồn `completion`, không lộ `frozen` ra API; bản cũ cùng thao tác 200/200.
- **So sánh API cũ/mới** (4 vai trò admin/manager/dispatcher/employee × 54 đường điện thoại/web: danh sách lệnh, lệnh của tôi, thiết bị, ca, công việc, vật liệu, điểm, đơn vị, chi tiết lệnh + báo chuyến của 18 lệnh): giống hệt, **trừ** lệnh ĐÃ KHOÁ — khác ở đúng chỗ dữ liệu danh mục đã đổi sau khi lệnh hoàn thành (mã xe, người ra lệnh đã xoá, điểm đổ đã xoá…), tức là đúng mục đích khoá; riêng `_id` phần tử máy xúc là id ngẫu nhiên mỗi lần đọc của Mongoose (không ổn định ở bản cũ).
- **Giao diện** (rehearsal mạng riêng): admin sửa lệnh quá 48h → hộp xác nhận mở khoá → lưu thành công, **lệnh vẫn "hoàn thành"**, `frozen.editedAt` được ghi.
- **Chuyển backend không gián đoạn** (thêm alias cho container mới → `nginx -s reload` → dừng container cũ → reload): 520 yêu cầu liên tục qua proxy trong lúc chuyển — **520/520 mã 200**.
- **Khôi phục lệnh cũ** (`scripts/freeze-completed-orders.js`): mẫu 3000 lệnh + 3000 chuyến: lệnh 2999 từ `history` (đúng thời điểm hoàn thành) + 1 từ `backfill`; chuyến 78% từ bản chụp của lệnh, 22% là `backfill` (không có nguồn lịch sử → chụp dữ liệu HIỆN TẠI). Tốc độ ~70 lệnh/s có `--pause=200` (≈ 2 giờ cho 538 nghìn lệnh + ≈ 2 giờ cho chuyến; chạy nền, ngắt/chạy lại được).

### Lỗi thật tìm ra khi diễn tập (đã sửa, có test)
1. **Lệnh đã chốt trả máy xúc sai cấu trúc** (`{_id,code}` thay vì `{device:{_id,code},status}`) vì 18.578 History cũ lưu máy xúc dạng thiết bị → làm vỡ chỗ đọc `excavator[i].device.code` (web/app). Sửa `mergeHistoryIntoData` + `shapeLike` (ghép theo thiết bị, giữ trường ảo `id`).
2. **Khôi phục chậm ~1 giây/lệnh**: `histories` thiếu chỉ mục `entity`, `shiftreports` thiếu `orderId` ⇒ quét toàn bảng 6,4 GB mỗi lệnh. Thêm chỉ mục vào model + tạo thủ công trước khi chạy.
3. **Admin mở khoá làm lệnh hoàn thành quay về `pending`**: form sửa lệnh luôn gửi `status:"pending"`. Sửa: máy chủ chặn mở lại lệnh hoàn thành kể cả admin; form giữ `completed` khi sửa lệnh hoàn thành; hộp mở khoá chỉ hiện khi lý do là `expired`/`endTime`.
4. Số điện thoại người nhận lệnh trống trong bản chụp từ History cũ → giữ số hiện tại (thông tin liên lạc).

## 5. Quy trình triển khai (KHI ĐƯỢC DUYỆT) — khung giờ thấp tải 09:30–11:00, tránh 14:00–14:59 (cron tính sản lượng chạy mỗi phút)
Mọi lệnh chạy từ container `pipeline-worker` qua ssh `factory-deploy@gdata`. Ảnh đã build sẵn trên server: backend `ktv_backend_lock:lock-1b28d61`, giao diện `ktv_frontend_legacy_ui:legacy-ui-112c7e4`.
- **B0 đọc trước (không ghi)**: dung lượng đĩa, `docker ps`, thời gian, tải Mongo hiện tại. (KHÔNG chạy `--dry-run` trên CSDL thật trước B1: thiếu chỉ mục nó quét toàn bảng History trên Mongo đang vận hành.)
- **B1 chỉ mục** (chạy bằng một container tạm cùng env backend, không in biến môi trường): `createIndex` 4 chỉ mục ở §3 (background). Theo dõi tải Mongo.
- **B2 container mới (xanh)** `release-ktv_Backend_service-lock`: ảnh mới, **cùng env** của container thật (`docker inspect` → `--env-file` qua process substitution, không ghi ra file/đĩa, không in) + `ORDER_FREEZE_ENABLED=true`; mạng `release_backnet`, alias chỉ `ktv_Backend_service_lock`; cùng bind `serviceAccountKey.json`; `--restart always`; gắn nhãn compose (`project=release`, `service=ktv_Backend_service`) để lần CI/CD sau `docker compose down` dọn được nó. **Chưa nhận lưu lượng.**
- **B3 kiểm tra**: sau B1 chạy `--dry-run --limit=3000` trong container mới để xem `bySource` (chỉ đọc); `wget` trong container proxy tới `http://ktv_Backend_service_lock:8080/api/system-info` = 200; log khởi động sạch lỗi.
- **B4 chuyển**: thêm alias `ktv_Backend_service` cho container mới → `nginx -s reload` (graceful) → `docker stop` container cũ (đổi tên `...-prelock`, GIỮ lại để hoàn tác) → `nginx -s reload` lần nữa. Kiểm `/api/system-info`, đăng nhập admin kiểm tra Tổng quan/Lệnh sản xuất.
- **B5 giao diện**: `docker cp` bản dựng `legacy-ui-112c7e4` vào `release-ktv_Frontend_service-1` (như lần trước, `index.html` cuối cùng; sao lưu bản đang chạy trước).
- **B6 khôi phục lệnh/chuyến cũ** (nền, có nghỉ): `docker exec -d release-ktv_Backend_service-lock sh -c 'node scripts/freeze-completed-orders.js --pause=300 > /tmp/backfill.log 2>&1'`; theo dõi log + tải Mongo; dừng bằng `pkill -f freeze-completed-orders` (chạy lại sẽ tiếp tục, bỏ qua lệnh đã chốt).
- **Theo dõi 24 giờ** qua 3 giờ cao điểm (05–07h, 13–15h, 21–23h): log lỗi backend, số 409 (`docker logs | grep "bị từ chối"`), phản hồi của công nhân/điều độ.

## 6. Hoàn tác
- Tức thì (vài giây): `docker start release-ktv_Backend_service-1-prelock` → thêm alias → `nginx -s reload` → `docker stop` container mới → reload. Bản cũ bỏ qua trường lạ (`frozen`) nên chạy bình thường trên CSDL đã có `frozen`.
- Giao diện: `docker cp` lại bản sao lưu (xem `UPGRADE_CHECKLIST.md` §12).
- Dữ liệu (chỉ khi thật sự cần): `$unset frozen` trên `orders`/`reports`, `dropIndex` các chỉ mục mới. Không cần restore Mongo.

## 7. Giới hạn / việc chủ dự án cần quyết (đã nêu trong tin nhắn)
1. **Lệnh cũ chỉ khôi phục được từ History + dữ liệu hiện tại**: mọi thay đổi danh mục xảy ra TRƯỚC ngày triển khai mà History không ghi lại thì không lấy lại được (chuyến ≈ 22% lấy dữ liệu hiện tại tại thời điểm chạy). Khoá có hiệu lực đầy đủ từ ngày triển khai.
2. **Khoá áp cho cả LỆNH, BÁO CHUYẾN và BÁO CÔNG (báo cáo ca)** theo quyết định 2026-12-05 — xem §8. Hệ quả: công nhân báo chuyến/báo công muộn quá 48 giờ sau khi lệnh hoàn thành sẽ nhận lỗi 409; web hiện KHÔNG có màn sửa chuyến/báo cáo ca nên admin chỉ mở khoá qua API (`forceEditFrozen`) — nếu cần màn riêng thì làm thêm.
3. Tiêu đề báo cáo vẫn lấy MÃ ĐƠN VỊ hiện tại (không có lịch sử đổi mã để chốt).
4. Cung độ (`TravelLog`) cố ý KHÔNG khoá: sửa cung độ kích hoạt tính lại sản lượng cả kỳ 5 ngày (cơ chế hiệu chỉnh).
5. Điện thoại: công nhân sửa lệnh hoàn thành quá 48h sẽ nhận lỗi 409 kèm thông báo tiếng Việt; chưa thử với app thật (APK không rõ phiên bản).
6. Lần push `main` kế tiếp của CI/CD sẽ tạo lại container từ ảnh build của `main` (không có khoá, giao diện cũ) — muốn bền phải đưa `release-lock` + `WebApp/Frontend` (cờ `VITE_LEGACY_BACKEND=true`) vào `main` (chủ dự án duyệt).

## 8. Bổ sung (2026-12-05, quyết định của chủ dự án: "Khoá cả báo chuyến, báo công")
Cùng quy tắc với lệnh (`services/reportLock.js`, commit `8e413fa` trên `release-lock`, `3797c1b` trên `dev`): khi lệnh đã `completed` và QUÁ 48 giờ kể từ `endTime` (thiếu `endTime` coi như quá hạn) thì **thêm / sửa / xoá báo chuyến** (`POST /reports`, `PUT /reports/:id`, `PUT /reports/update/:id`, `PUT /reports/:id/add-trip-time`, `PUT /reports/:id/remove-trip-time/:i`, `DELETE /reports/:id`) và **báo cáo ca / báo công** (`POST /shiftReports`, `PUT /shiftReports/:id`) đều trả **409 `reason:"expired"`** kèm thông báo "Lệnh đã hoàn thành quá 48 giờ nên báo chuyến / báo công của lệnh đã bị khoá…". Lệnh đang thực hiện hoặc hoàn thành chưa quá 48 giờ: như cũ. Chỉ admin gửi `forceEditFrozen:true` (body hoặc `?forceEditFrozen=true`) được ép; máy chủ tự kiểm vai trò (manager/điều độ/công nhân gửi cờ vẫn 409). Công tắc `ORDER_FREEZE_ENABLED` tắt thì không kiểm tra gì. Tính lại sản lượng nội bộ (cron, cung độ) không bị chặn (là cơ chế hiệu chỉnh của hệ thống).
- Giao diện: hộp xác nhận "mở khoá" dùng CHUNG ở bộ chặn phản hồi API (`config/api.config.ts`) cho lệnh / chuyến / báo cáo ca (chỉ admin, chỉ khi 409 `expired`/`endTime`). Web hiện không có màn sửa chuyến/báo cáo ca (chỉ xem "Xem báo công") nên với chuyến/báo cáo ca admin mở khoá qua API; app điện thoại sẽ nhận lỗi 409 như công nhân.
- Kiểm thử: `jest` 76/76 (+14 test `reportLock.test.js`); kịch bản `scn3.js` trên bản chụp dữ liệu thật **20/20 đạt** — công nhân/manager/điều độ thêm, sửa, +1/−1 chuyến, xoá chuyến, sửa/nộp báo cáo ca của lệnh >48h đều 409 và dữ liệu không đổi; admin không kèm cờ 409; manager gửi cờ 409; admin kèm cờ sửa/thêm/xoá được và cờ không bị lưu vào chuyến; lệnh hoàn thành 2 giờ trước vẫn +1/−1 chuyến và sửa báo cáo ca bình thường. Giao diện (mạng riêng): admin sửa lệnh quá 48h → MỘT hộp xác nhận → lưu thành công, lệnh vẫn hoàn thành.
- Ảnh đã build sẵn trên gdata để triển khai: backend `ktv_backend_lock:lock-8e413fa`, giao diện `ktv_frontend_legacy_ui:legacy-ui-3797c1b` (thay cho các tên ở §5).

## 9. NHẬT KÝ TRIỂN KHAI (2026-12-05, chủ dự án duyệt: "Duyệt triển khai. Đồng thời để chế độ backup")
Giờ máy chủ UTC (VN = +7): triển khai lúc ~10:06–10:13 UTC (17:06–17:13 VN). Trước đó đo lưu lượng: 14 lệnh tạo/29 cập nhật trong giờ trước (thấp hơn cả khung 09:30–11:00), tải máy 2,0.
1. **B1 chỉ mục** (9 giây): `shiftreports{orderId}`, `histories{entity,createdAt}`, `histories{snapshot.department._id}` (một phần), `orders{status,frozen.at}`, `reports{frozen.at}`.
2. **B2/B3 container mới** `release-ktv_Backend_service-lock` (ảnh `ktv_backend_lock:lock-8e413fa`, env nhân bản từ container cũ qua process substitution — không in/ghi, `ORDER_FREEZE_ENABLED=true`): khởi động sạch, cron chốt bù tự chạy (`[CRON] Đã chốt bù 200 lệnh, 200 báo chuyến`).
3. **B4 chuyển lưu lượng**: thêm alias `ktv_Backend_service` cho container mới → `nginx -s reload` → dừng container cũ (`release-ktv_Backend_service-1`, giữ nguyên, `restart=no`) → reload lại. Vòng thử liên tục qua cổng 443: 237 lượt, **1 lượt không phản hồi** (lúc dừng container cũ), còn lại 200/401 đúng. Lưu lượng điện thoại thật (GET /orders/user, /devices…, socket) đã vào backend mới; không có 409 nào, không có lỗi.
4. **B5 giao diện**: sao lưu `/opt/factory/DIEU-PHOI-MM/prod-frontend-backup/20261205-101221/html` rồi `docker cp` bản `legacy-ui-3797c1b`.
5. **B6 khôi phục lệnh/chuyến cũ**: CHƯA chạy — chờ diễn tập khôi phục toàn bộ trên CSDL tạm chạy xong không lỗi. `--dry-run --limit=3000` trên CSDL thật (chỉ đọc, 41 giây): lệnh 2999 `history` + 1 `backfill`; chuyến 2938 `backfill` (như bản diễn tập).

### Chế độ "BACKUP" (hoàn tác một lệnh)
Khi chủ dự án nói **"Backup"**: chạy `bash /opt/factory/DIEU-PHOI-MM/lock-deploy/rollback.sh` trên gdata (qua `pipeline-worker` ssh). Script: dừng khôi phục lệnh cũ → bật lại `release-ktv_Backend_service-1` (bản cũ, trả `restart=always`) và chờ khoẻ → `nginx -s reload` (hai backend cùng nhận) → tách container mới khỏi tên chính, dừng → reload lại → chép lại giao diện từ `prod-frontend-backup/20261205-101221/html` → kiểm tra 443. Dữ liệu không cần khôi phục (bản cũ bỏ qua `frozen`); muốn gỡ hẳn: `$unset frozen` trên `orders`/`reports`, `dropIndex` 5 chỉ mục ở trên. Bản giao diện gốc (CRA, trước mọi thay đổi hôm nay) vẫn còn ở `prod-frontend-backup/20261205-083330/html`.

## 10. SAU KHI PUSH `main` (66e0b80) — CI/CD đã triển khai (2026-12-05 ~10:28 UTC = 17:28 VN)
- Hệ thống đang chạy các ảnh `release--66e0b80` do CI dựng: backend (khoá dữ liệu `ORDER_FREEZE_ENABLED=true` + `/api/dispatch-board` + `/api/sheet-reports`), giao diện (Vite, `VITE_LEGACY_BACKEND=true`, `VITE_DASHBOARD_APIS=true`: có tab Bảng điều hành + panel Năng suất PXVT), proxy và backup. Mongo giữ ảnh cũ (ghim digest, v9.0.2, không đổi phiên bản).
- Bước `docker compose down` của CI KHÔNG dọn container tay `release-ktv_Backend_service-lock` (không phải thành phần của compose) → đã gỡ thủ công ngay (nếu để lại sẽ có hai backend cùng alias `ktv_Backend_service`); đã `nginx -s reload`. Kiểm sau đó: `/api/system-info` 6/6 mã 200; không token → `/api/orders`, `/api/dispatch-board`, `/api/sheet-reports` đều 401; DNS chỉ còn một backend; điện thoại kết nối lại bình thường (socket).
- **"Backup" từ giờ = `bash /opt/factory/DIEU-PHOI-MM/lock-deploy/rollback_after_ci.sh`** (thay cho `rollback.sh` cũ — các container nó nhắc đã bị CI thay): chạy backend ảnh `release--ba778e2` cạnh backend hiện tại, chuyển alias chồng lên nhau + `nginx -s reload`, dừng backend CI, chép lại giao diện gốc (CRA) từ `prod-frontend-backup/20261205-083330/html`. Quay lại vĩnh viễn (để lần push `main` sau không ghi đè): revert `66e0b80` trên `main` (cần chủ dự án duyệt).
- Khôi phục lệnh/chuyến cũ (B6) vẫn CHƯA chạy trên bản thật: chạy trong container backend CI: `docker exec -d release-ktv_Backend_service-1 sh -c 'node scripts/freeze-completed-orders.js --pause=300 > /tmp/backfill.log 2>&1'` sau khi diễn tập đầy đủ xong.
