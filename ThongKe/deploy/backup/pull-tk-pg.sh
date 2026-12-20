#!/bin/bash
# Tải bản sao lưu Postgres Thống kê MỚI NHẤT từ gdata về máy này (E:\Backups\DIEU-PHOI-MM\pg), giữ 12 bản gần nhất.
# Chủ dự án 2026-12-20. Server tạo bản mỗi 2 giờ (cron, phút :20 giờ UTC chẵn) -> máy này kiểm mỗi 30 phút, có bản mới mới tải.
# Chạy bởi Windows Task Scheduler "DIEU-PHOI-MM pg pull" (cùng kiểu với pull-backup.sh của Mongo). Cần Docker Desktop chạy.
# Bản ~3 MB nên tải thẳng qua stdout của ssh; kiểm sha256 (đọc qua stdin — dưới Task Scheduler `sha256sum <file>` in rỗng).
set -u
DIR=/e/Backups/DIEU-PHOI-MM/pg
LOG="$DIR/pull.log"
HOST=factory-deploy@14.225.71.145
RDIR=/home/factory-deploy/backups/tk-pg
KEEP=12
export PATH="/c/Users/Admin/AppData/Local/Programs/DockerDesktop/resources/bin:/c/Program Files/Docker/Docker/resources/bin:$PATH"
export MSYS_NO_PATHCONV=1
mkdir -p "$DIR"
log() { echo "$(date '+%F %T') $*" >> "$LOG"; }
[ -f "$LOG" ] && [ "$(wc -l < "$LOG")" -gt 2000 ] && tail -n 1000 "$LOG" > "$LOG.tmp" && mv "$LOG.tmp" "$LOG"
LOCK="$DIR/.pull.lock"
if ! mkdir "$LOCK" 2>/dev/null; then
  if [ -n "$(find "$LOCK" -maxdepth 0 -mmin +60 2>/dev/null)" ]; then rm -rf "$LOCK"; mkdir "$LOCK" || exit 0; else exit 0; fi
fi
trap 'rm -rf "$LOCK"' EXIT
docker info >/dev/null 2>&1 || { log "BỎ LƯỢT: Docker Desktop chưa chạy"; exit 0; }

ssh_() { docker run --rm -i -v ai-software-factory_deploy_ssh_keys:/root/.ssh:ro --entrypoint ssh ai-software-factory-pipeline-worker:latest -o BatchMode=yes -o ConnectTimeout=20 "$HOST" "$1"; }

INFO=$(ssh_ "cat $RDIR/latest.json" 2>>"$LOG")
FILE=$(printf '%s' "$INFO" | sed -n 's/.*"file": *"\([^"]*\)".*/\1/p')
SHA=$(printf '%s' "$INFO" | sed -n 's/.*"sha256": *"\([0-9a-f]*\)".*/\1/p')
[ -z "$FILE" ] && { log "LỖI: không đọc được latest.json trên server"; exit 1; }
case "$FILE" in tk-*.dump) ;; *) log "LỖI: tên file lạ: $FILE"; exit 1;; esac
date '+%F %T' > "$DIR/last_check.txt"
[ -f "$DIR/$FILE" ] && exit 0

rm -f "$DIR"/*.part
for TRY in 1 2 3; do
  ssh_ "cat $RDIR/$FILE" > "$DIR/$FILE.part" 2>>"$LOG"
  GOT=$(sha256sum < "$DIR/$FILE.part" | cut -c1-64)
  [ "$GOT" = "$SHA" ] && break
  log "sha256 lệch (lần $TRY, nhận ${GOT:0:12}, cần ${SHA:0:12}) — tải lại"; rm -f "$DIR/$FILE.part"; sleep 10
done
[ -f "$DIR/$FILE.part" ] || { log "LỖI: tải $FILE 3 lần đều sai"; exit 1; }
mv "$DIR/$FILE.part" "$DIR/$FILE"
ls -1t "$DIR"/tk-*.dump | tail -n +$((KEEP+1)) | xargs -r rm -f
log "OK $FILE ($(stat -c %s "$DIR/$FILE") bytes, sha256 khớp)"
