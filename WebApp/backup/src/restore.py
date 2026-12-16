# /app/restore.py
'''This script downloads an compressed backup dump from AWS S3 bucket and 
performs a restore for a MongoDB database.
'''

import os
import sys
import subprocess
import boto3
import boto3.exceptions
from common import *

## Prepare Restore Directory and File Names
restore_dir = f"/app/restore"

# Ensure directories exist
os.makedirs(restore_dir, exist_ok=True)

# Call setup logger from common.py
logger = setup_logger(name=__name__, log_file='/app/restore/restore.log')

def restore_backup(daily_version=None):
    '''Restore a backup from S3 to the MongoDB database.'''

    # MongoDB credentials
    MONGODB_HOST = os.getenv("MONGODB_HOST", "mongodb")
    MONGODB_PORT = os.getenv("MONGODB_PORT", "27017")
    MONGODB_USER = os.getenv("MONGO_INITDB_ROOT_USERNAME", "user")
    MONGODB_PASSWORD = os.getenv("MONGO_INITDB_ROOT_PASSWORD", "password")
    MONGODB_DATABASE = os.getenv("MONGODB_DATABASE", "database")
    MONGODB_AUTH_DB = os.getenv("MONGODB_AUTH_DB", "admin")
    
    AWS_REGION = os.getenv("AWS_REGION", "ap-southeast-2")
    S3_BUCKET_NAME = os.getenv("S3_BUCKET_NAME", "my-backup-bucket")

    # folder path like "backups/mongodb/{MONGODB_DATABASE}/mongodump-"
    if daily_version is not None:
        BACKUP_PREFIX = f"backups/mongodb/{MONGODB_DATABASE}/daily/"
        daily_version = daily_version.strip()
    else:
        BACKUP_PREFIX = f"backups/mongodb/{MONGODB_DATABASE}/latest/"

    logger.info(f"✅ BACKUP_PREFIX: {BACKUP_PREFIX}")
    # --- Step 1: Find the latest backup in S3 ---
    s3 = boto3.client("s3", region_name=AWS_REGION)

    response = s3.list_objects_v2(Bucket=S3_BUCKET_NAME, Prefix=BACKUP_PREFIX)
    files = response.get("Contents", []) # list of S3 bucket objects

    # Filter the object list with only key of .gz files
    backup_files = [f for f in files if f['Key'].endswith('.gz')]
    if not backup_files:
        raise Exception("❌ No backup .gz files found in S3!")

    logger.info(f"backup_files = {backup_files}")
    if daily_version is not None:
        # Find the matching file name with daily_version
        restore_file = [f for f in backup_files if daily_version in f['Key']]
        num_found = len(restore_file)
        if num_found == 0:
            raise Exception("Can't find the desired backup file for restoration!")
        elif num_found == 1:
            logger.info(f"Found the file with version: {daily_version}")
            restore_file = restore_file[0]
        else:
            raise Exception("Multiple restore_file versions found!!!! Please select a uniqe version")
    else:
        # Find the latest file with sorted by LastModified
        restore_file = sorted(backup_files, key=lambda x: x['LastModified'], reverse=True)[0]
        
    
            
    logger.info(f"restore_file = {restore_file}")
    restore_file_name = restore_file['Key']
    local_restore_file_path = os.path.join(restore_dir, os.path.basename(restore_file_name))

    logger.info(f"✅ restore_file_name: {restore_file_name}")
    logger.info(f"⬇️ Downloading to: {local_restore_file_path}")

    # --- Step 2: Download from S3 ---
    s3.download_file(S3_BUCKET_NAME, restore_file_name, local_restore_file_path)
    logger.info("✅ Download complete.")

    # --- Step 3: Restore using mongorestore ---
    restore_cmd = [
        "mongorestore",
        "--drop",
        f"--verbose",
        f"--host={MONGODB_HOST}",
        f"--port={MONGODB_PORT}",
        f"--username={MONGODB_USER}",
        f"--password={MONGODB_PASSWORD}",
        f"--authenticationDatabase={MONGODB_AUTH_DB}",
        "--gzip",
        f"--archive={local_restore_file_path}",
        "--noIndexRestore",
        "--noOptionsRestore"
    ]

    logger.info("🔄 Restoring MongoDB...")
    subprocess.run(restore_cmd, check=True)
    logger.info("✅ MongoDB restore complete.")

    
    
def restore_local(path, expected_sha256=None):
    '''Khôi phục từ một file dump có sẵn trên máy (không tải S3). GHI ĐÈ toàn bộ DB thật (--drop).'''
    if not os.path.exists(path):
        raise Exception(f"❌ Không thấy file {path}")
    if expected_sha256:
        logger.info("Kiểm tra sha256 trước khi khôi phục...")
        if sha256sum(path) != expected_sha256:
            raise Exception("❌ sha256 không khớp latest.json — file hỏng, DỪNG")
    restore_cmd = [
        "mongorestore", "--drop", "--verbose",
        f"--host={os.getenv('MONGODB_HOST', 'mongodb')}",
        f"--port={os.getenv('MONGODB_PORT', '27017')}",
        f"--username={os.getenv('MONGO_INITDB_ROOT_USERNAME', 'user')}",
        f"--password={os.getenv('MONGO_INITDB_ROOT_PASSWORD', 'password')}",
        f"--authenticationDatabase={os.getenv('MONGODB_AUTH_DB', 'admin')}",
        "--gzip", f"--archive={path}",
        "--noIndexRestore", "--noOptionsRestore",
    ]
    logger.info(f"🔄 Restoring MongoDB from local {os.path.basename(path)}...")
    subprocess.run(restore_cmd, check=True)
    logger.info("✅ MongoDB restore complete.")


############ Main Execution Block ############
if __name__ == "__main__":
    try:
        # Load env variables from env.list first before running the restore
        load_env_file('/app/src/env.list')
        
        # Restore from the backup
        if len(sys.argv) > 1 and sys.argv[1] == "--local":
            # (2026-12-06) bản MỚI NHẤT trên server (sao lưu 2 giờ/lần (từ 2026-12-16), chỉ giữ 1 bản; S3 chỉ 1 bản/ngày)
            import json
            info = json.load(open("/app/backup/dump/latest.json"))
            restore_local(os.path.join("/app/backup/dump", info["file"]), info.get("sha256"))
        elif len(sys.argv) > 1:
            # if pass a version, we will download the backup file from "daily" folder
            restore_version = sys.argv[1]
            restore_backup(daily_version=restore_version)
        else:
            # default is to restore from the latest folder in S3
            restore_backup()
        
        # clean up the downloaded backup file
        clean_old_files(restore_dir, "mongodump", logger)
        
    except Exception as e:
        logger.error(f"❌ Restore failed: {e}")
        sys.exit(1)