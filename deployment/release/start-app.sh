#!/bin/bash
# Deploy bản release lên VPS với GIÁN ĐOẠN TỐI THIỂU (2026-12-16).
# Trước đây: `down` CẢ STACK (kể cả MongoDB, Loki) -> `pull` -> `up`: web mất 3–6 phút mỗi lần push main, Mongo khởi động lại với bộ nhớ đệm trống
# (request đầu chậm), app di động báo lỗi thẻ lương/kết nối trong lúc đó.
# Nay: tải ảnh mới TRƯỚC (stack cũ vẫn chạy) rồi `up -d` — Docker chỉ tạo lại container có ảnh/cấu hình đổi (backend, web, nginx);
# MongoDB, Loki, Grafana, sao lưu, ktv_events giữ nguyên.
# Hoàn tác: đưa lại bản cũ của file này (git revert) — bản cũ `down` hết rồi `up` lại.
cd "$(dirname "$0")" || exit 1
COMPOSE="docker compose -f release-docker-compose.yaml"

echo "== $(date +%T) pull ảnh mới (stack cũ vẫn chạy)"
# Chỉ tải 4 ảnh của ứng dụng: KHÔNG kéo mongo/loki/grafana mới (image "mongo" không ghim phiên bản -> pull + up sẽ tự nâng Mongo)
$COMPOSE pull ktv_reverse_proxy_service ktv_Frontend_service ktv_Backend_service ktv_backup || { echo "pull lỗi — GIỮ nguyên bản đang chạy"; exit 1; }

echo "== $(date +%T) up -d (chỉ tạo lại container đổi)"
$COMPOSE up -d > deploy.log 2>&1 || { cat deploy.log; echo "up lỗi"; exit 1; }
cat deploy.log

# nginx tra IP backend/frontend LÚC KHỞI ĐỘNG: nếu backend được tạo lại mà nginx không, nginx giữ IP cũ -> 502.
# Nạp lại cấu hình (không ngắt kết nối) cho tới khi API trả lời qua nginx.
echo "== $(date +%T) chờ backend sẵn sàng + nạp lại nginx"
for i in $(seq 1 60); do
  docker exec release-ktv_reverse_proxy_service-1 nginx -s reload > /dev/null 2>&1
  code=$(curl -sk -o /dev/null -m 5 -w '%{http_code}' https://127.0.0.1/api/devices/all)
  if [ "$code" = "401" ] || [ "$code" = "200" ]; then echo "API sẵn sàng sau ~$((i*3))s (HTTP $code)"; break; fi
  sleep 3
done

docker image prune -f
docker ps --format 'table {{.Names}}\t{{.Status}}'
