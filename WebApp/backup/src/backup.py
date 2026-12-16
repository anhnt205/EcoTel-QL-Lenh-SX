''' Sao lưu MongoDB (chạy bởi cron trong container mongo_backup — xem ../crontab).

Chính sách (chủ dự án, 2026-12-06):
  * 2 giờ/lần (cron 0 */2 * * *, giờ chẵn VN; trước 2026-12-16 là 30 phút/lần), mỗi bản là bản ĐẦY ĐỦ (mongodump --gzip --archive).
  * Trên server CHỈ GIỮ 1 BẢN: dump vào file tạm ".part", xong + kiểm tra mới đổi tên, RỒI mới xoá các bản cũ
    (không bao giờ xoá bản cũ khi bản mới chưa thành công).
  * Ghi `latest.json` (tên file, dung lượng, sha256, thời điểm) để máy local tải về đúng bản HOÀN CHỈNH và kiểm tra.
  * S3: chỉ 1 bản/ngày (lần chạy 22:00 giờ VN — lần cuối trong ngày, hoặc khi đã > 26 giờ chưa đẩy); vòng đời S3 tự xoá sau 3 ngày
    (quy tắc "delete_backup" đặt trên bucket).
Tên file giữ dạng mongodump-<UTC %Y-%m-%d-%H%M%S>.gz như cũ (restore.py tìm bản trên S3 theo chuỗi thời gian này).
'''
import glob
import json
import os
import subprocess
import sys
from datetime import datetime, timezone, timedelta

from common import *

## Prepare Backup Directory and File Names
log_dir = "/app/backup/logs"
backup_dir = "/app/backup/dump"
os.makedirs(backup_dir, exist_ok=True)
os.makedirs(log_dir, exist_ok=True)

now_utc = datetime.now(timezone.utc)
backup_name = f"mongodump-{now_utc.strftime('%Y-%m-%d-%H%M%S')}"
archive_path = f"{backup_dir}/{backup_name}.gz"
part_path = archive_path + ".part"
latest_json = f"{backup_dir}/latest.json"
s3_marker = f"{backup_dir}/last_s3_upload.txt"
hold_file = f"{backup_dir}/hold.txt"

VN = timezone(timedelta(hours=7))
S3_MAX_AGE_HOURS = 26  # đã quá lâu chưa đẩy S3 (vd lần 22:00 hôm qua lỗi) -> đẩy ngay lần này

logger = setup_logger(name=__name__, log_file=f"{log_dir}/backup.log")


def mongodump_to(path):
    MONGODB_HOST = os.getenv("MONGODB_HOST", "mongodb")
    MONGODB_PORT = os.getenv("MONGODB_PORT", "27017")
    MONGODB_USER = os.getenv("MONGO_INITDB_ROOT_USERNAME", "user")
    MONGODB_PASSWORD = os.getenv("MONGO_INITDB_ROOT_PASSWORD", "password")
    cmd = [
        "mongodump",
        f"--host={MONGODB_HOST}",
        f"--port={MONGODB_PORT}",
        f"--username={MONGODB_USER}",
        f"--password={MONGODB_PASSWORD}",
        "--authenticationDatabase=admin",
        f"--archive={path}",
        "--gzip",
    ]
    # KHÔNG ghi mật khẩu ra log
    masked = " ".join("--password=***" if a.startswith("--password=") else a for a in cmd)
    logger.info("Running command: " + masked)
    r = subprocess.run(cmd, capture_output=True, text=True)
    if r.returncode != 0:
        # KHÔNG dùng check=True: CalledProcessError in nguyên câu lệnh (kèm mật khẩu) ra log
        tail = (r.stderr or "").strip().splitlines()[-3:]
        raise Exception(f"mongodump lỗi (mã {r.returncode}): {' | '.join(tail)}")


def keep_only(current):
    '''Xoá mọi bản dump khác (kể cả .part dở dang của lần chạy bị ngắt) — CHỈ gọi sau khi bản mới đã hoàn chỉnh.
    Trừ các bản ghi trong hold.txt (giữ lại khi nghi dữ liệu bị xoá hàng loạt).'''
    try:
        held = {l.strip() for l in open(hold_file) if l.strip()}
    except OSError:
        held = set()
    for f in glob.glob(f"{backup_dir}/mongodump-*.gz") + glob.glob(f"{backup_dir}/mongodump-*.gz.part"):
        if os.path.basename(f) in held:
            logger.warning(f"⏸️ Giữ {os.path.basename(f)} (hold.txt)")
            continue
        if os.path.abspath(f) != os.path.abspath(current):
            try:
                os.remove(f)
                logger.info(f"🧹 Đã xoá bản cũ: {os.path.basename(f)}")
            except OSError as e:
                logger.error(f"❌ Không xoá được {f}: {e}")


def s3_due():
    if now_utc.astimezone(VN).strftime("%H:%M") >= "22:00":
        return True
    try:
        last = datetime.fromisoformat(open(s3_marker).read().strip())
    except Exception:
        return True  # chưa từng đẩy (hoặc mất dấu) -> đẩy
    return now_utc - last > timedelta(hours=S3_MAX_AGE_HOURS)


def upload_s3(path):
    import boto3
    from boto3.s3.transfer import TransferConfig

    GB = 1024 ** 3
    config = TransferConfig(multipart_threshold=5 * GB, max_concurrency=8)
    AWS_REGION = os.getenv("AWS_REGION", "ap-southeast-2")
    S3_BUCKET_NAME = os.getenv("S3_BUCKET_NAME", "my-backup-bucket")
    MONGODB_DATABASE = os.getenv("MONGODB_DATABASE", "database")
    prefix = f"backups/mongodb/{MONGODB_DATABASE}"
    daily_key = f"{prefix}/daily/{os.path.basename(path)}"
    latest_key = f"{prefix}/latest/latest_backup.gz"
    s3 = boto3.client("s3", region_name=AWS_REGION)
    logger.info(f"Uploading {daily_key} to S3...")
    s3.upload_file(path, S3_BUCKET_NAME, daily_key, Config=config)
    logger.info(f"Uploading {latest_key} to S3...")
    s3.upload_file(path, S3_BUCKET_NAME, latest_key, Config=config)
    size = s3.head_object(Bucket=S3_BUCKET_NAME, Key=daily_key)["ContentLength"]
    if size != os.path.getsize(path):
        raise Exception(f"❌ Bản trên S3 lệch dung lượng ({size} != {os.path.getsize(path)})")
    open(s3_marker, "w").write(now_utc.isoformat())
    logger.info(f"✅ Đã đẩy S3 (1 bản/ngày): {daily_key} ({size} bytes)")


def run_backup():
    logger.info(f"Creating mongodump to {part_path}")
    mongodump_to(part_path)
    size = os.path.getsize(part_path) if os.path.exists(part_path) else 0
    min_bytes = int(os.getenv("BACKUP_MIN_BYTES", str(1024 * 1024)))
    if size < min_bytes:
        raise Exception(f"❌ Bản dump quá nhỏ ({size} bytes) — bỏ, GIỮ bản cũ")
    # Chỉ giữ 1 bản nên phải cẩn thận: bản mới nhỏ hơn MỘT NỬA bản trước (dữ liệu bị xoá hàng loạt? nối nhầm DB?)
    # -> vẫn lưu bản mới nhưng KHÔNG xoá bản cũ, ghi cảnh báo để người xem quyết định.
    prev_size = 0
    try:
        prev = json.load(open(latest_json))
        prev_path = os.path.join(backup_dir, prev["file"])
        if os.path.exists(prev_path):
            prev_size = os.path.getsize(prev_path)
    except Exception:
        pass
    shrunk = prev_size > 0 and size < prev_size / 2
    digest = sha256sum(part_path)
    os.replace(part_path, archive_path)  # đổi tên nguyên tử: file .gz luôn là bản hoàn chỉnh
    tmp = latest_json + ".tmp"
    with open(tmp, "w") as f:
        json.dump({"file": os.path.basename(archive_path), "size": size, "sha256": digest,
                   "finished_at": datetime.now(timezone.utc).isoformat()}, f)
    os.replace(tmp, latest_json)
    logger.info(f"✅ Sao lưu xong: {os.path.basename(archive_path)} ({size} bytes, sha256 {digest[:12]}…)")
    # chỉ giữ 1 bản trên server — SAU khi bản mới đã hoàn chỉnh
    if shrunk:
        with open(hold_file, "a") as f:
            f.write(prev["file"] + "\n")
        logger.error(f"⚠️ Bản mới ({size} bytes) nhỏ hơn một nửa bản trước ({prev_size} bytes) — GIỮ bản cũ "
                     f"{prev['file']} (ghi vào {os.path.basename(hold_file)}; xoá dòng đó khi đã kiểm tra xong)")
    keep_only(archive_path)
    if s3_due():
        try:
            upload_s3(archive_path)
        except Exception as e:
            # lỗi S3 không làm hỏng bản sao lưu trên server; lần sau (>26h) sẽ đẩy lại
            logger.error(f"❌ Đẩy S3 lỗi (bản trên server vẫn còn): {e}")


if __name__ == "__main__":
    try:
        load_env_file('/app/src/env.list')
        run_backup()
    except Exception as e:
        logger.error(f"❌ Backup failed: {e}")
        try:
            if os.path.exists(part_path):
                os.remove(part_path)  # dọn bản dở dang; bản cũ hoàn chỉnh vẫn giữ nguyên
        except OSError:
            pass
        sys.exit(1)
