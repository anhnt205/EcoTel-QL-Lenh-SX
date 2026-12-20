# Sao lưu & khôi phục Postgres Thống kê (DB `thong_ke`)

Từ 2026-12-20 (trước đó KHÔNG có bản sao lưu nào; xoá trong Nhập liệu là xoá THẬT).

## Đang chạy
| Ở đâu | Cái gì | Khi nào | Giữ |
|---|---|---|---|
| gdata `~/backups/tk-pg/` | `backup.sh` (cron của `factory-deploy`) → `pg_dump -Fc`, kiểm `pg_restore -l`, `latest.json` có sha256 | mỗi 2 giờ, phút :20 (giờ UTC chẵn) | 12 bản gần nhất + `daily/` 14 ngày |
| Máy này `E:\Backups\DIEU-PHOI-MM\pg\` | `pull-tk-pg.sh` (Task Scheduler "DIEU-PHOI-MM pg pull") | mỗi 30 phút, có bản mới mới tải, kiểm sha256 | 12 bản gần nhất |

Mã nguồn hai script: `ThongKe/deploy/backup/`. Bản trên server/máy này là bản chép — sửa ở đây rồi chép lại.
Bản dump ~3 MB. Mất tối đa ~2 giờ dữ liệu nếu phải khôi phục từ bản sao lưu.

## Khôi phục một vài dòng (cách nên dùng)
Dựng bản dump vào Postgres tạm rồi chép đúng các dòng cần về DB thật (không ghi đè cả DB):
```bash
docker run -d --name tkrestore -e POSTGRES_HOST_AUTH_METHOD=trust postgres:16-alpine
docker cp "E:/Backups/DIEU-PHOI-MM/pg/<file>.dump" tkrestore:/tmp/t.dump
docker exec tkrestore psql -U postgres -c "create database thong_ke"
docker exec tkrestore pg_restore -U postgres -d thong_ke --no-owner /tmp/t.dump
# rồi SELECT ... / pg_dump --column-inserts -t ... , chạy thử trong BEGIN…ROLLBACK trên prod trước khi COMMIT
```
Xoá phiếu chuyến kéo theo phiếu cha (`transport_reports`) và `production_results` (ON DELETE CASCADE) — khôi phục cả ba bảng.

## Khôi phục KHÔNG có bản sao lưu (vài giờ đầu sau khi xoá)
Đã làm thật 2026-12-20 (15 chuyến 01/11): hàng xoá còn nằm trong file bảng (xmax) và trong WAL.
1. Ngay lập tức: `alter table ... set (autovacuum_enabled=false)` cho các bảng liên quan + `CHECKPOINT` rồi chép file bảng (`pg_relation_filepath`) ra ngoài; chép `pg_wal` (file recycle đổi tên: đọc `xlp_pageaddr` ở byte 8–15 để biết tên đúng).
2. `pg_waldump -x <xid xoá> --save-fullpage=` lấy ảnh trang đầy đủ; `pageinspect.heap_page_items` đọc tuple; đặt lại hint (xmin frozen 0x0300, xmax invalid 0x0800, xmax=0, pd_lsn=0) trên bản sao trong Postgres tạm cùng schema (`pg_dump -s`) để SELECT ra được dòng.
3. Chèn lại bằng một giao dịch, chạy thử ROLLBACK trước; xong bật lại autovacuum. Báo ngay khi xoá nhầm — sau vài giờ Postgres dọn mất.
