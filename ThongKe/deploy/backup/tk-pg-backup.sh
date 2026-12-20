#!/bin/bash
# Sao lưu Postgres Thống kê (DB thong_ke, container dieu-phoi-mm-tk_postgres-1) trên server gdata.
# Chủ dự án 2026-12-20, sau lần xoá nhầm 15 chuyến vận tải (xoá là xoá THẬT, trước đó Postgres Thống kê KHÔNG có bản sao lưu nào).
# Chạy bởi crontab của user factory-deploy: mỗi 2 giờ (giờ chẵn, phút 20 — lệch mongodump ở phút 00).
# - pg_dump -Fc (nén, nhất quán), ghi .part -> kiểm pg_restore -l -> mới đổi tên; latest.json (file + sha256 + giờ) ghi SAU CÙNG.
# - Giữ: 12 bản gần nhất (24 giờ) + mỗi ngày 1 bản (bản 00:20) trong 14 ngày. DB ~73 MB nên rẻ.
# - Lỗi -> ghi backup.log, KHÔNG xoá bản cũ.
# Khôi phục (GHI ĐÈ DB thật chỉ khi chủ dự án yêu cầu rõ): xem ThongKe/docs/RESTORE_POSTGRES.md
set -u
DIR=/home/factory-deploy/backups/tk-pg
CN=dieu-phoi-mm-tk_postgres-1
LOG=$DIR/backup.log
mkdir -p "$DIR/daily"
log() { echo "$(date '+%F %T') $*" >> "$LOG"; }
[ -f "$LOG" ] && [ "$(wc -l < "$LOG")" -gt 2000 ] && tail -n 1000 "$LOG" > "$LOG.tmp" && mv "$LOG.tmp" "$LOG"

TS=$(date '+%Y%m%d-%H%M%S')
F="tk-$TS.dump"
if ! docker exec "$CN" pg_dump -U postgres -d thong_ke -Fc > "$DIR/$F.part" 2>>"$LOG"; then
  log "LỖI: pg_dump thất bại"; rm -f "$DIR/$F.part"; exit 1
fi
# kiểm bản dump đọc lại được và có đủ bảng (>= 50 mục)
N=$(docker exec -i "$CN" pg_restore -l < "$DIR/$F.part" 2>>"$LOG" | grep -c "TABLE DATA")
if [ "${N:-0}" -lt 50 ]; then log "LỖI: bản dump chỉ có $N bảng dữ liệu — bỏ"; rm -f "$DIR/$F.part"; exit 1; fi
mv "$DIR/$F.part" "$DIR/$F"
SHA=$(sha256sum "$DIR/$F" | cut -c1-64)
SIZE=$(stat -c %s "$DIR/$F")
printf '{"file": "%s", "sha256": "%s", "bytes": %s, "tables": %s, "at": "%s"}\n' "$F" "$SHA" "$SIZE" "$N" "$(date -Is)" > "$DIR/latest.json.tmp" && mv "$DIR/latest.json.tmp" "$DIR/latest.json"
# bản đầu tiên của mỗi ngày -> daily/
D=$(date '+%Y%m%d')
ls "$DIR/daily/tk-$D-"*.dump >/dev/null 2>&1 || cp "$DIR/$F" "$DIR/daily/"
# giữ 12 bản gần nhất + 14 bản theo ngày
ls -1t "$DIR"/tk-*.dump 2>/dev/null | tail -n +13 | xargs -r rm -f
ls -1t "$DIR"/daily/tk-*.dump 2>/dev/null | tail -n +15 | xargs -r rm -f
log "OK $F ($SIZE bytes, $N bảng, sha256 ${SHA:0:12})"
