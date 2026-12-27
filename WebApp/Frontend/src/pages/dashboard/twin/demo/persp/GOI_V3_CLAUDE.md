# EcoTel — Cao Sơn Digital Twin, nền phối cảnh 3D v3

## Mục tiêu
Tích hợp ảnh nền moong Cao Sơn mới vào ứng dụng Digital Twin hiện có, mô phỏng xe chạy đúng hành lang đường nhìn thấy trên ảnh, nhiều máy xúc ở các nhóm tầng và các hoạt động nhận/đổ tải. Không thay đổi nghiệp vụ, API hoặc kiến trúc hiện có nếu không cần thiết.

## Bắt đầu
1. Đọc file này, README.md, các file data/ và CLAUDE_GEO_V2.md để hiểu mô hình vận hành. Mở perspective_preview.html để đối chiếu các tuyến hình minh họa với ảnh nền.
2. Kiểm tra codebase hiện tại, tái sử dụng stack hiện có, rồi xây dựng hai chế độ độc lập: PERSPECTIVE_DEMO (ảnh 3D tĩnh + sprites) và GEO_DEMO (bản đồ GIS + graph GeoJSON). Không trộn hệ tọa độ.
3. Nền chính trong chế độ PERSPECTIVE_DEMO: assets/Cao_Son_3D_Background.png (1910 x 823 px), ảnh AI dựng phối cảnh 3D từ ảnh Sentinel-2 11/10/2026 và 25/12/2026. Không có thiết bị/nhãn gắn cứng, không phải ảnh đo đạc, DEM, bản đồ có tọa độ hoặc mesh GLB. Không thay bằng ảnh khác.

## Chế độ ảnh phối cảnh
- data/perspective_layout_demo.json chứa mạng đường và 12 điểm xúc vẽ phác trong hệ pixel đúng kích thước ảnh (gốc trên trái, x sang phải, y xuống dưới). Đây là đường minh họa tự bố trí, chưa được kiểm chứng trực quan đầy đủ; đối chiếu từng đoạn với ảnh, chỉnh điểm nếu xe nằm trên vách đá/hồ hoặc cắt qua tầng; cho phép sửa/lưu bản nháp.
- Không lấy trực tiếp cặp kinh độ/vĩ độ từ GeoJSON để đặt lên ảnh phối cảnh. Không dùng homography duy nhất để khẳng định tọa độ địa lý chính xác trên địa hình có cao độ thay đổi.
- Giữ nguyên tỉ lệ ảnh 1910:823, contain/letterbox nếu viewport khác tỉ lệ; dùng chung phép biến đổi pan/zoom cho nền, tuyến, thiết bị, hit-test và nhãn. Có thể dùng Canvas 2D, WebGL sprite layer hoặc Three.js orthographic plane trong project hiện có. Đây là góc nhìn cố định, không xoay camera như mô hình thể tích.
- Mỗi cạnh lưu points_px; đi theo polyline, nối các đoạn theo ID node; đảo vertex nếu reverse=true. Tính quãng đường tích lũy bằng pixel, interpolate vị trí theo thời gian, heading theo tiếp tuyến, không nối tắt. Đơn vị tốc độ trong chế độ này là pixel/giây demo; không suy ra km/h thật. Bật/tắt tuyến và màu các tầng. Gán size sprite theo chiều sâu minh họa để gần camera lớn hơn, tránh che nhau; giữ chân bánh/xích tại điểm nền.
- Stations có 12 ID EX-01..EX-12, 4 cho mỗi nhóm L0/L1/L2 (chỉ nhóm nhìn, không phải cao độ đo). Dùng equipment.json và simulation.json để lấy ID và phân công TRK-001..TRK-024, nhưng lấy chu trình từ perspective_layout_demo.json theo excavator_id; không dùng edge_id của GeoJSON. 4 xe không có assignment đỗ kho; bố trí icon không chồng lên nhau trong bãi. Máy khoan và máy gạt ở các điểm workpoints của layout. Điểm đổ tải của chế độ phối cảnh là một điểm giả lập chung; không thay đổi 2 điểm đổ trong graph GIS.
- Sprite: assets/May_xuc.png, Xe_tai_mo.png, May_khoan.png, May_gat.png, nền alpha. Chỉ là ảnh 2D nhìn nghiêng, không giả vờ có rig/khớp; muốn quay 360° hay hoạt ảnh gầu/cần khoan cần model 3D GLB có rig hoặc bộ sprite nhiều frame do người dùng cung cấp.
- Khi click máy xúc: chỉ rõ xe đã phân công, xe chờ, xe đang nạp tải, tuyến đến điểm đổ và trạng thái. Click xe: highlight máy xúc phụ trách, đường chạy, tải trọng/cảm biến nếu dữ liệu API có; số liệu giả lập ghi DEMO. Dùng queue FIFO, 1 xe nhận tải tại một điểm, một slot đổ tải, thời gian chờ/nhận/đổ theo simulation.json. Mô phỏng trạng thái PARKED, TO_LOAD, QUEUED_LOAD, LOADING, HAUL_LOADED, QUEUED_DUMP, DUMPING, RETURN_EMPTY, RETURN_DEPOT, NO_ROUTE. Không tự tạo số liệu telemetry thực.
- Nút pause/resume, tốc độ mô phỏng, lọc theo tầng/loại/trạng thái, click để xem chi tiết; ở toàn cảnh nhãn ngắn hoặc chỉ hiện khi chọn. Không cho đối tượng tự do đi xuyên mặt ảnh.

## Chế độ GIS/3D thực
- data/roads.geojson, nodes.geojson, workpoints.geojson và simulation.json là dataset v2 riêng: 29 cạnh, 29 nút, 12 điểm xúc, 24 xe có assignment, 4 xe đỗ kho, 2 điểm đổ tải. Tọa độ WGS84 [longitude,latitude]. Đọc CLAUDE_GEO_V2.md để tích hợp routing/topology; các điểm và tuyến chưa khảo sát.
- assets/Cao_Son_Sentinel2_2026-10-11.png làm texture bản đồ, geo-reference dùng data/satellite_georeference.json; ảnh 25/12 có mây chỉ tham chiếu. Không dùng ảnh phối cảnh 3D như GeoTIFF. Muốn 3D xoay tự do, cần DEM/DTM hiện trạng và terrain mesh có trắc địa hoặc mô hình UAV; độ cao đang null, không tạo cao độ như thể là số liệu đo.
- Cả hai chế độ gắn nhãn SIMULATED. Không dùng tài nguyên này cho điều độ, dẫn đường hay điều khiển phương tiện thật; không ghi đè dữ liệu GPS.

## Kiểm thử
- python validate.py kiểm tra mạng GIS v2; python validate_perspective.py kiểm tra topology của mạng ảnh v3.
- Kiểm tra trên trình duyệt: nền không biến dạng, pan/zoom đúng tỉ lệ, các xe không đi ra ngoài tim đường đã hiệu chỉnh, điểm xúc và tuyến tương ứng đúng ID, trạng thái chờ/nhận tải/đổ tải đúng, xe đỗ kho không di chuyển. Sửa đoạn phác thảo nếu cần.
- Sau khi sửa, chạy unit tests/build/test UI của project; ghi rõ file thay đổi và giới hạn còn lại.
