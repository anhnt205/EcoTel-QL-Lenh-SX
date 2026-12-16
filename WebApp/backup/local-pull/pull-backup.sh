#!/bin/bash
# Tải bản sao lưu MongoDB MỚI NHẤT của DIEU-PHOI-MM (bản thật, gdata) về máy này — GIỮ 1 BẢN.
# Chủ dự án 2026-12-06: "bản sao lưu (30 phút/lần) bạn download về để ở thư mục máy local này. 1 bản trên server gdata."
# Chạy bởi Windows Task Scheduler ("DIEU-PHOI-MM backup pull") mỗi 30 phút (:15, :45); từ 2026-12-16 server sao lưu 2 giờ/lần (giờ chẵn :00), các lượt không có bản mới tự thoát
# (mongodump chạy ~6–20 phút nên :15 có thể chưa xong; latest.json chỉ xuất hiện khi bản đã hoàn chỉnh).
# - Server ghi latest.json (tên file + sha256) sau khi bản sao lưu HOÀN CHỈNH -> chỉ tải bản hoàn chỉnh, kiểm tra sha256.
# - Tải vào .part, đúng sha256 mới đổi tên, RỒI mới xoá bản cũ ở máy này (không bao giờ còn 0 bản).
# - Giới hạn tốc độ (scp -l) để không chiếm đường truyền của người dùng. "scp -O" (giao thức scp cũ): máy chủ không
#   bật SFTP nên scp mặc định (SFTP) báo "Connection closed".
# - Cần Docker Desktop đang chạy (dùng container pipeline-worker của factory để SSH). Máy tắt/ Docker tắt -> bỏ lượt, lần sau tải.
# Nhật ký: pull.log cùng thư mục.
set -u
DIR=/e/Backups/DIEU-PHOI-MM
WIN_DIR="E:/Backups/DIEU-PHOI-MM"
LOG="$DIR/pull.log"
FACTORY=/e/Projects/AI_Software_Factory
HOST=factory-deploy@14.225.71.145
REMOTE_DIR=/home/root/ecotel_ktv/deployment/release/.mongodb_backup/dump
LIMIT_KBIT=32000   # ~4 MB/s
export PATH="/c/Users/Admin/AppData/Local/Programs/DockerDesktop/resources/bin:/c/Program Files/Docker/Docker/resources/bin:$PATH"
export MSYS_NO_PATHCONV=1   # Git Bash không được tự đổi "/out/..." thành đường dẫn Windows

log() { echo "$(date '+%Y-%m-%d %H:%M:%S') $*" >> "$LOG"; }

# chẩn đoán: có file .selftest -> chỉ thử tính sha256 bản đang có (trong đúng môi trường Task Scheduler) rồi thoát
if [ -f "$DIR/.selftest" ]; then
  rm -f "$DIR/.selftest"
  f=$(ls "$DIR"/mongodump-*.gz 2>/dev/null | head -1)
  { echo "SELFTEST $(date '+%F %T') f=$f"; echo "stdin=[$(sha256sum < "$f" | cut -c1-64)]"; } >> "$LOG" 2>&1
  exit 0
fi

# khoá chống chạy chồng (không có flock trên Git Bash): thư mục khoá, coi là treo nếu > 3 giờ
LOCK="$DIR/.pull.lock"
if ! mkdir "$LOCK" 2>/dev/null; then
  if [ -n "$(find "$LOCK" -maxdepth 0 -mmin +180 2>/dev/null)" ]; then rm -rf "$LOCK"; mkdir "$LOCK" || exit 0; else exit 0; fi
fi
trap 'rm -rf "$LOCK"' EXIT

# giữ nhật ký gọn (~2000 dòng)
[ -f "$LOG" ] && [ "$(wc -l < "$LOG")" -gt 4000 ] && tail -n 2000 "$LOG" > "$LOG.tmp" && mv "$LOG.tmp" "$LOG"

cd "$FACTORY" || { log "LỖI: không thấy $FACTORY"; exit 1; }
docker info >/dev/null 2>&1 || { log "BỎ LƯỢT: Docker Desktop chưa chạy"; exit 0; }

remote() { docker compose --progress quiet --profile agent run --rm --no-deps -T pipeline-worker ssh -o BatchMode=yes -o ConnectTimeout=20 "$HOST" "$1"; }

INFO=$(remote "cat $REMOTE_DIR/latest.json 2>/dev/null" 2>>"$LOG")
FILE=$(printf '%s' "$INFO" | sed -n 's/.*"file": *"\([^"]*\)".*/\1/p')
SHA=$(printf '%s' "$INFO" | sed -n 's/.*"sha256": *"\([0-9a-f]*\)".*/\1/p')
if [ -z "$FILE" ]; then
  # máy chủ chưa có latest.json (bản sao lưu cũ trước 2026-12-06): lấy bản mới nhất đã xong ít nhất 10 phút, không có sha
  FILE=$(remote "cd $REMOTE_DIR && find . -maxdepth 1 -name 'mongodump-*.gz' -mmin +10 -printf '%T@ %f\n' | sort -n | tail -1 | cut -d' ' -f2" 2>>"$LOG")
  SHA=""
  [ -z "$FILE" ] && { log "LỖI: không đọc được bản sao lưu trên server"; exit 1; }
fi
case "$FILE" in mongodump-*.gz) ;; *) log "LỖI: tên file lạ: $FILE"; exit 1;; esac

date '+%Y-%m-%d %H:%M:%S' > "$DIR/last_check.txt"   # dấu vết: lịch có chạy, kể cả khi không có bản mới
if [ -f "$DIR/$FILE" ]; then exit 0; fi   # đã có bản mới nhất

log "Tải $FILE ..."
rm -f "$DIR"/*.part
T0=$(date +%s)
# 2026-12-06: KHÔNG ghi file ~1,7 GB qua thư mục Windows gắn vào container (-v E:/...:/out — Docker Desktop báo "Cannot
# allocate memory", file hỏng) và KHÔNG qua stdout của `docker compose run` (cũng ra file lệch sha256). Cách làm: scp vào đĩa
# TRONG container (không --rm), kiểm sha256 ngay trong đó (sai -> mã 3), rồi `docker cp` (luồng tar qua API Docker) ra E:.
CN="dpmm-backup-pull"
docker rm -f "$CN" >/dev/null 2>&1
if ! docker compose --progress quiet --profile agent run --name "$CN" --no-deps -T pipeline-worker sh -c '
     scp -O -q -l "$1" -o BatchMode=yes "$2" /tmp/b.gz || exit 2
     if [ -n "$3" ] && [ "$(sha256sum /tmp/b.gz | cut -c1-64)" != "$3" ]; then exit 3; fi' sh "$LIMIT_KBIT" "$HOST:$REMOTE_DIR/$FILE" "$SHA" >>"$LOG" 2>&1; then
  log "LỖI: tải $FILE thất bại hoặc sha256 sai ngay khi tải (giữ bản cũ)"; docker rm -f "$CN" >/dev/null 2>&1; exit 1
fi
# Chép ra Windows có lúc lệch nội dung (CHẬP CHỜN: 12:15 lệch, cùng file chép lại 12:37 đúng từng byte cả ổ C: lẫn E: —
# nghi do Docker Desktop đang bị các phiên khác chiếm tài nguyên). Bản trong container đã đúng sha256 → chép lại tối đa 3 lần,
# không phải tải lại từ server.
OKCP=0
for TRY in 1 2 3; do
  rm -f "$DIR/$FILE.part"
  if ! docker cp "$CN:/tmp/b.gz" "$WIN_DIR/$FILE.part" >>"$LOG" 2>&1; then log "docker cp lần $TRY thất bại"; sleep 20; continue; fi
  [ -z "$SHA" ] && { OKCP=1; break; }
  # đọc qua stdin: chạy dưới Task Scheduler (conhost --headless), `sha256sum <tệp>` lỗi "failed to set file descriptor
  # text/binary mode: Bad file descriptor" và in RỖNG -> trước 2026-12-06 13:20 mọi lượt theo lịch đều bị coi là "lệch sha256".
  GOT=$(sha256sum < "$DIR/$FILE.part" | cut -c1-64)
  if [ "$GOT" = "$SHA" ]; then OKCP=1; break; fi
  log "sha256 lệch sau khi chép ra Windows (lần $TRY, $(stat -c %s "$DIR/$FILE.part") bytes, nhận='${GOT:0:16}' cần='${SHA:0:16}', sha256sum=$(command -v sha256sum)) — chép lại"
  sleep 20
done
docker rm -f "$CN" >/dev/null 2>&1
[ $OKCP -eq 1 ] || { log "LỖI: chép $FILE ra Windows 3 lần đều sai — bỏ bản tải, giữ bản cũ"; rm -f "$DIR/$FILE.part"; exit 1; }
mv "$DIR/$FILE.part" "$DIR/$FILE"
SIZE=$(stat -c %s "$DIR/$FILE")
for old in "$DIR"/mongodump-*.gz; do
  [ "$old" = "$DIR/$FILE" ] && continue
  [ -f "$old" ] && rm -f "$old" && log "Đã xoá bản cũ $(basename "$old")"
done
log "OK $FILE ($SIZE bytes, $(( $(date +%s) - T0 ))s${SHA:+, sha256 khớp})"
