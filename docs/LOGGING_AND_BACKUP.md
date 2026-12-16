# Nhật ký hệ thống & sao lưu — bản thật (gdata 14.225.71.145)

Thiết lập 2026-12-06 (chủ dự án: "thiết lập cơ chế log toàn diện… chỉ cần log trong 2 ngày gần nhất"; "kiểm tra cơ chế phục hồi dữ liệu… vòng 3 ngày").
Đọc file này TRƯỚC khi điều tra bất kỳ sự cố nào trên bản thật.

## 1. Log ở đâu, giữ bao lâu

Mọi container ghi ra stdout → `ktv_promtail` → `ktv_loki` (Loki 2.9, giữ **48 giờ**, compactor tự xoá — `deployment/release/release-loki-config.yaml`).
Nhãn: `container_name` (vd `release-ktv_Backend_service-1`, `release-ktv_reverse_proxy_service-1`, `ktv_mongo_db`, `mongo_backup`, `ktv_events`), `stream`, `image`.

| Dòng log | Nguồn | Nội dung |
|---|---|---|
| `[REQ] METHOD /api/... STATUS Nms user client` | backend `services/accessLog.js` | MỖI yêu cầu /api: tài khoản (`user`,`uid`,`role`), `client` = `app` (điện thoại, UA `Dart/`) / `web`, mã, thời gian xử lý, `body` (chỉ yêu cầu ghi; trường giống mật khẩu/token = `***`, cắt 2000 ký tự). Mức: info <400, warn 4xx, error 5xx. 499 = client huỷ trước khi có trả lời. |
| `[WEB-ERR] ...` | backend `routes/clientLog.routes.js` ← web `src/utils/clientErrorReporter.ts` | Lỗi JS của trình duyệt: trang, tài khoản, stack, trình duyệt. |
| các dòng nghiệp vụ cũ (`✅ … thành công`, `❌ …`) | backend winston | như trước, kèm `api`, `method`, `ip`. |
| `IP - [time] "REQ" status bytes "ref" "UA" rt= urt=` | nginx (`WebApp/reverse_proxy/nginx_release.conf`, `custom_log`) | `rt` tổng thời gian, `urt` thời gian backend (giây). |
| `[EVENT] start/die/kill/oom/restart/health_status <container> exitCode=` | `ktv_events` | container khởi động, chết, hết RAM, triển khai. |
| `[STATS] <container> cpu= mem= …` | `ktv_events` | mỗi 5 phút, tài nguyên từng container. |
| `Bắt đầu/Kết thúc tính sản lượng`, `[CRON ERROR]` | backend `utils/cron.js` | cron sản lượng 14:00–14:59 mỗi phút. |
| `backup.log` | `mongo_backup` | sao lưu (mật khẩu đã che từ 2026-12-06). |

Không bao giờ có trong log: mật khẩu (đã gỡ 2 chỗ ghi mật khẩu ở `auth.routes.js` + lệnh mongodump), token.

## 2. Tra log (từ máy factory)

```bash
# chạy 1 truy vấn LogQL trên server (Loki chỉ nghe trong máy chủ)
cd /e/Projects/AI_Software_Factory && docker compose --progress quiet --profile agent run --rm --no-deps -T pipeline-worker \
  ssh -o BatchMode=yes factory-deploy@14.225.71.145 'Q=$(python3 -c "import urllib.parse,sys;print(urllib.parse.quote(sys.argv[1]))" "{container_name=\"release-ktv_Backend_service-1\"} |= \"[REQ]\" |= \"pxvt4_thanh6192\""); \
  docker exec ktv_loki wget -qO- "http://localhost:3100/loki/api/v1/query_range?query=$Q&limit=200&start=$(date -d "-6 hours" +%s)000000000"' | python -m json.tool
```

LogQL hay dùng:
- Một người làm gì: `{container_name=~".*Backend.*"} |= "[REQ]" |= "<username>"`
- Lỗi 5xx: `{container_name=~".*Backend.*"} |= "[REQ]" | json | status >= 500`
- Chậm > 3 giây: `{container_name=~".*Backend.*"} |= "[REQ]" | json | ms > 3000`
- Điện thoại bị từ chối ở thao tác chính: `{container_name=~".*Backend.*"} |= "[REQ]" | json | client="app" and status >= 400 and method != "GET"`
- Lỗi web: `{container_name=~".*Backend.*"} |= "[WEB-ERR]"`
- Container chết/khởi động lại: `{container_name="ktv_events"} |~ "\\[EVENT\\] (die|oom|kill)"`
- Đếm theo giờ: `sum(count_over_time({container_name=~".*reverse_proxy.*"} |= "HTTP/" [1h]))`

Lưu ý: dòng winston có tiền tố thời gian + màu trước JSON — `| json` chỉ đọc phần JSON khi dùng `| regexp` hoặc lọc chuỗi; nếu `| json` lỗi, dùng `|=`/`|~` lọc chuỗi.
`docker logs <container>` chỉ có từ lần tạo container gần nhất (mỗi lần triển khai = tạo lại); log cũ hơn chỉ có trong Loki.

## 3. Sao lưu & phục hồi dữ liệu (chính sách chủ dự án 2026-12-06)

Mỗi bản là `mongodump --gzip --archive` ĐẦY ĐỦ toàn bộ Mongo (~1,75 GB nén, ~6 phút), KHÔNG phải bồi đắp.

| Nơi | Giữ | Cơ chế |
|---|---|---|
| Server gdata `/home/root/ecotel_ktv/deployment/release/.mongodb_backup/dump/` | **1 bản mới nhất** (+ bản ghi trong `hold.txt`) | container `mongo_backup`, cron `0 */2 * * *` (2 giờ/lần, giờ chẵn 00:00–22:00 giờ VN; đổi từ 30 phút ngày 2026-12-16 vì mongodump nặng làm MongoDB quá tải giờ đổi ca) — `WebApp/backup/src/backup.py` |
| Máy local (máy factory) `E:\Backups\DIEU-PHOI-MM\` | **1 bản mới nhất** | Task Scheduler "DIEU-PHOI-MM backup pull" mỗi 30 phút (:15, :45) chạy `pull-backup.sh` (bản lưu trong repo: `WebApp/backup/local-pull/pull-backup.sh`); cần máy bật + đăng nhập + Docker Desktop chạy. Nhật ký `pull.log`, dấu lần chạy `last_check.txt` |
| S3 `backups/mongodb/Lenh_sx/daily/` | **1 bản/ngày × 3 ngày** | lần sao lưu 22:00 — lần cuối trong ngày (hoặc khi > 26 giờ chưa đẩy); quy tắc vòng đời bucket `delete_backup` tự xoá sau 3 ngày |

An toàn của chế độ "1 bản": dump vào `.part` → kiểm tra (≥ 1 MB) → đổi tên → ghi `latest.json` (tên, dung lượng, sha256) → rồi mới xoá bản cũ. Bản mới nhỏ hơn 1/2 bản trước (nghi xoá hàng loạt) → GIỮ bản cũ, ghi tên vào `hold.txt` (xoá dòng đó sau khi kiểm tra). Máy local chỉ tải bản có trong `latest.json`, kiểm sha256, tải vào `.part`, đúng mới thay bản cũ. Giới hạn tốc độ tải ~4 MB/s (`scp -O -l 32000`; server không bật SFTP nên phải `-O`).
Tải vào đĩa TRONG container pipeline-worker (tên `dpmm-backup-pull`), kiểm sha256 ở đó, rồi `docker cp` ra E: và kiểm sha256 lần nữa (chép lại tối đa 3 lần nếu lệch). KHÔNG ghi thẳng qua thư mục Windows gắn vào container (`-v E:/...`): 2026-12-06 10:22 Docker Desktop báo `Cannot allocate memory` giữa chừng với file ~1,7 GB (lỗi thật).
**Bẫy đã gặp (2026-12-06):** chạy dưới Task Scheduler (`conhost --headless`), `sha256sum <tệp>` lỗi `failed to set file descriptor text/binary mode: Bad file descriptor` và in RỖNG ⇒ mọi lượt theo lịch 09:15–13:09 bị báo "sha256 không khớp" dù file đúng (chạy tay thì đúng — vì vậy lúc đầu bị chẩn đoán nhầm là file hỏng khi chép). Sửa: luôn tính `sha256sum < tệp` (qua stdin). Thử trong đúng môi trường lịch: tạo file `E:\Backups\DIEU-PHOI-MM\.selftest` rồi `Start-ScheduledTask "DIEU-PHOI-MM backup pull"` → `pull.log` ghi dòng `SELFTEST … stdin=[sha256]`.

**Rủi ro chủ dự án đã chấp nhận:** chỉ giữ 1 bản ⇒ sự cố logic (xoá nhầm, sửa sai hàng loạt) phát hiện SAU > 2 giờ thì bản server + local đều đã chứa trạng thái sai; còn lại bản S3 cuối ngày (tối đa 3 ngày trước).

### Phục hồi (đã kiểm chứng 2026-12-06)
Thử thật bản 07:00 (`mongodump-2026-12-06-000003.gz`) trên máy local: `mongo@sha256:bac22ea…` (mongod 9.0.2 = bản thật, mongorestore 100.19.1) → **2.986.518 bản ghi, 0 lỗi, 115 giây**, đủ 23 collection, số index từng collection khớp bản thật.
- Cách khuyến nghị (có index): dùng `mongorestore` của chính ảnh mongo (100.19.1), vd trên máy local:
  `docker run -d --name restore -v E:/Backups/DIEU-PHOI-MM:/b:ro mongo@sha256:bac22ea7710d774103dcad3ec8ac13cba1eb378f488e3ce8a6b3a1adf2ba9dcc` rồi `docker exec restore mongorestore --gzip --archive=/b/<file>.gz --nsInclude='Lenh_sx.*'`.
- Trên server, GHI ĐÈ DB THẬT (chỉ khi chủ dự án yêu cầu rõ): `docker exec mongo_backup python /app/src/restore.py --local` (bản mới nhất trên server, kiểm sha256) hoặc `restore.py <chuỗi thời gian>` (bản S3). Script này dùng mongorestore 100.9.4 của ảnh backup với `--noIndexRestore` ⇒ SAU KHI KHÔI PHỤC PHẢI khởi động lại backend để mongoose dựng lại index khai báo trong schema.
- Bản sao lưu tạm khác: `/opt/factory/DIEU-PHOI-MM/backups/` (dump thủ công trước các thao tác lớn, vd B6).
