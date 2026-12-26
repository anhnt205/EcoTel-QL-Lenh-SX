// Hằng số dùng chung của Dashboard và các màn chi tiết (DeviceAnalysis / ProductionAnalysic).
// Tách riêng để phần Dashboard (nạp ngay khi mở) KHÔNG phải import các màn chi tiết nặng (biểu đồ, bảng) chỉ để lấy hằng số;
// các màn chi tiết được nạp lười khi bấm mở (xem OverviewPanels).

/** Tên đơn vị loại khỏi thống kê (thuê ngoài…) */
export const filter = [
    'Thuê ngoài AB',
    'Thuê ngoài VN',
    'Thuê ngoài-QM',
    'ĐXVP',
    'QM',
    'TN An Bình',
    'TN Máy Việt Nam',
    'TN Quang Minh',
    'TN AB',
    'TN Máy Việt-Nam',
    'TN QM',
    'TN-Máy Việt Nam',
];

/** Danh sách loại sản lượng */
export const productions = [
    { key: 'KLD', name: 'Khối lượng đất thực hiện (m³)' },
    { key: 'TLT', name: 'Trọng lượng than thực hiện (tấn)' },
    { key: 'MKS', name: 'Mét khoan sâu (mks)' },
    { key: 'SLD', name: 'Sản lượng vận chuyển than, đất (Tkm)' },
    // { key: 'SLT', name: 'Sản lượng vận chuyển than (tấn)' },
    // "Thể tích khối" chưa có định nghĩa/công thức (ô giữ chỗ từ bản gốc, luôn 0) → ẩn theo chủ dự án 2026-12-06
    // { key: 'TTK', name: 'Thể tích khối thực hiện' },
    // Cung độ bình quân = Σ Tkm / Σ tấn vận chuyển của chuyến xe (backend services/cungDo.js)
    { key: 'CD', name: 'Cung độ bình quân (km)' },
];
