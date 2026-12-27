# EcoTel — Cao Sơn Digital Twin / tích hợp mạng đường v2

## Mục tiêu và phạm vi
Tích hợp bản đồ, mạng đường và 12 điểm xúc (4 điểm mỗi nhóm L0/L1/L2) vào dự án hiện có của EcoTel, sử dụng 24 xe mẫu được phân công đến 12 máy xúc, 4 xe mẫu đỗ kho, máy khoan và máy gạt. Đây là dữ liệu DEMO để lập trình và minh họa, không phải dữ liệu điều độ thực tế. Không đổi kiến trúc hiện có hoặc ghi đè dữ liệu thực khi chưa được phép. Đọc codebase trước và tích hợp theo stack hiện tại; nếu xây dựng mới, ưu tiên ReactJS/TypeScript, CesiumJS hoặc Three.js và PostgreSQL/PostGIS nếu cần server.

## Tệp cần đọc
- `data/roads.geojson`: 29 LineString tim đường; cạnh có hướng logic từ `from` đến `to`, `bidirectional_demo=true`; không coi giao cắt hình học là nút nối nếu khác ID.
- `data/nodes.geojson`: 29 Point, mỗi ID là khóa nối duy nhất; `tier_id` là nhóm giả lập.
- `data/workpoints.geojson`: vị trí 12 điểm xúc, 2 điểm đổ, 1 kho, 1 máy khoan, 1 máy gạt. Mọi `node_id` tham chiếu nodes.
- `data/equipment.json`: 42 thiết bị demo (12 xúc, 28 xe tải, 1 khoan, 1 gạt), trong đó 24 xe được phân công và 4 xe đỗ kho. Không hiểu tên máy hoặc số xe là danh sách thật của Cao Sơn.
- `data/simulation.json`: 12 chu trình xếp xe, 24 phân công, các tuyến đã tính sẵn, thông số thời gian và tốc độ demo, nhóm tầng.
- `data/satellite_georeference.json`: tham số chiếu và affine của ảnh PNG 11/10/2026. Ảnh nền PNG không tự mang tọa độ. GeoJSON sử dụng WGS84 [longitude, latitude]; không đảo thứ tự. Ảnh PNG được resample, độ phân giải vệ tinh gốc 10m/pixel.
- `assets/`: 2 ảnh vệ tinh Sentinel-2 và 4 ảnh thiết bị PNG nền trong suốt. PNG dùng làm billboard/sprite; chưa phải mô hình 3D, không thể chuyển động từng khớp. Nếu dự án đã có GLB/glTF, dùng model hiện có; nếu chưa có, dùng sprite và trạng thái mô phỏng, không giả vờ đã có hoạt ảnh khớp thật.
- `preview.html`: bản xem nhanh vị trí điểm xúc/tuyến bằng ảnh vệ tinh, mở offline.

## Quy tắc triển khai
1. Import và validate: ID không trùng; road endpoints khớp node; mọi assignment, cycle, workpoint và asset resolve được. Cho phép sửa điểm xúc bằng UI/editor rồi tính lại các tuyến. Mọi dữ liệu trong gói phải có nhãn DEMO.
2. Tạo graph từ roads, trọng số = length_m_estimated / (speed_kmh_demo / 3.6). Cấm đi qua cạnh disabled; với cạnh hai chiều, đảo thứ tự vertices khi reverse=true. Dijkstra/A* từ node nguồn tới node đích. Nếu không có đường, chuyển trạng thái NO_ROUTE; không bay xuyên địa hình hay nối tắt tuyến bằng đường thẳng. Không nối nhầm các tầng chỉ vì tọa độ giao nhau.
3. Chuyển động: nối các LineString theo edge_traversals (bỏ vertex trùng ở nút chung); tính chiều dài đoạn theo mét (haversine hoặc ENU); tiến theo distance/time, interpolate giữa vertices, heading theo tiếp tuyến đường. Khi thay đổi lệnh, reroute từ nút kế tiếp hợp lệ. Dừng không hoạt động tại kho; không cho xe dịch chuyển khi mất đường.
4. State machine của xe:
   PARKED → TO_LOAD → QUEUED_LOAD → LOADING → HAUL_LOADED → QUEUED_DUMP → DUMPING → RETURN_EMPTY → QUEUED_LOAD... Khi hết ca/lệnh về kho, dùng RETURN_DEPOT từ điểm xúc; nếu đang ở nơi khác tính đường từ nút hiện tại về yard.
   - Mỗi điểm xúc có 1 vị trí nhận tải, hàng chờ FIFO; xe chờ không chồng lên máy xúc.
   - 1 slot/điểm đổ; giữ khoảng cách demo tối thiểu 25 m giữa xe; thực hiện điều phối trong mô phỏng, không dùng làm thông số an toàn thực tế.
   - LOADING: khóa cặp excavatorId + truckId; hiển thị đường liên kết và tiến độ; kết thúc service time mới đổi trạng thái xe tải; không tính sản lượng hoặc tải trọng là dữ liệu thật.
   - Các máy khoan/máy gạt dùng vùng làm việc demo riêng, không chạy như xe tải; chỉ animate cần khoan/gầu nếu có GLB đã rig.
5. Địa hình: mặc định elevation_m=null. Không thay null bằng cao độ thực. Clamp/sampling trên terrain hiện có chỉ nếu DEM phù hợp; khi chưa có DEM dùng 2D hoặc mặt phẳng 3D giả lập và nhóm L0/L1/L2. visual_offset_m_demo chỉ dùng để trình diễn tách nhóm tầng, không đại diện cao độ khai trường. Đường nối tầng nội suy mượt giữa các offset demo nếu dùng, không tạo bậc nhảy. Khi có DEM/DTM drone hoặc bản đồ trắc địa, gán Z của từng vertex, kiểm tra dốc, topology và tim đường sau đó mới dùng dữ liệu thật.
6. UI: góc nhìn toàn cảnh, nút 2D/3D, lọc tầng, loại thiết bị, trạng thái và bật/tắt đường; chỉ hiển thị ID ngắn khi zoom đủ gần hoặc khi chọn thiết bị. Khi click máy xúc, highlight đúng nhóm xe được gán, xe đang nạp tải, xe đang chờ và đường đến điểm đổ. Khi click xe, highlight tuyến đang chạy, máy xúc mục tiêu, trạng thái và thông tin sensor nếu API có; dữ liệu giả lập ghi rõ demo. Không hiện hàng loạt popup che bản đồ. Dùng asset PNG, ưu tiên hiệu năng (instancing/billboards, pooling, LOD); tách giờ mô phỏng khỏi giờ hệ thống.
7. Tích hợp dữ liệu thật: lớp adapter cho API/DB hiện hữu; chỉ map ID thiết bị và lệnh khi người dùng cung cấp dữ liệu. GPS thật được map-match vào graph có kiểm chứng, không ghi đè GPS với vị trí mô phỏng hoặc coi vị trí phác thảo là thật.

## Tiêu chí nghiệm thu demo
- 12 điểm xúc (4 mỗi nhóm tầng), 24 xe chạy theo lệnh đến đúng máy được gán; 4 xe không nhận lệnh đỗ tại kho.
- 12 chu trình có đường tới điểm xúc, đi đổ tải, trở lại điểm xúc, về kho; không nhảy qua đường hoặc cắt qua tầng.
- Test routing forward/reverse, nối vertex, case cạnh đóng và không tìm được tuyến, FIFO, trạng thái xe, giờ pause/resume, lọc tầng, click highlight liên kết.
- Tách rõ SIMULATED và LIVE, tất cả vị trí/tuyến liên quan trong gói chưa được xác minh. Không kết nối điều khiển xe/thiết bị thực tế.
- Chạy test của project, build production, kiểm tra trên viewport desktop và cung cấp danh sách file đã đổi. Không tuyên bố UI/3D animation chạy được nếu chưa chạy và kiểm tra.
