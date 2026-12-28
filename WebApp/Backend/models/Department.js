const mongoose = require('mongoose');

const departmentSchema = new mongoose.Schema({
    name: {
        type: String,
        required: true,
        unique: true,
        trim: true
    },
    code: {
        type: String,
        required: true,
        unique: true,
        trim: true
    },
    description: {
        type: String,
    },
    // Đơn vị còn hoạt động không. Tắt (false) = đơn vị không còn: vẫn giữ trong danh mục và dữ liệu cũ, nhưng KHÔNG tính lên
    // Tổng quan (số đơn vị, thiết bị theo đơn vị, bảng điều hành). Bản ghi cũ chưa có trường này = đang hoạt động (xem utils/deptActive.js).
    active: { type: Boolean, default: true },
    // Các module (chức năng/menu) mà phòng ban này được NHÌN THẤY — xem config/modules.js. Không có = chưa cấu hình
    // (người dùng chạy theo vai trò cũ). Quyền C/R/U/D của chức vụ trong phòng ban chỉ nằm trong phạm vi này.
    allowedModules: { type: [String], default: undefined },
    // Phạm vi XEM dữ liệu chung của phòng ban (2026-12-09, chủ dự án: "phạm vi dữ liệu bạn phải để ở phòng ban"). Không có =
    // theo vai trò. Chức vụ / tài khoản chọn riêng ở bảng quyền thì theo lựa chọn riêng đó.
    dataScope: { type: String, enum: ['own', 'unit', 'all'], default: undefined },
    // Các CHỨC VỤ được chọn trong phòng ban này + quyền C/R/U/D của từng chức vụ theo module (trong phạm vi
    // allowedModules). `permissions` không có = chưa cấu hình (cán bộ chạy theo vai trò cũ).
    // select:false + bỏ khỏi JSON: không làm phình các API danh sách phòng ban (Mobile cũng gọi) — chỉ phần
    // phân quyền đọc qua populate({ select: "+positionGrants" }) (xem services/permissions.js: DEPARTMENT_ACCESS_POPULATE).
    positionGrants: {
        type: [
            {
                _id: false,
                position: { type: mongoose.Schema.Types.ObjectId, ref: 'Position', required: true },
                permissions: {
                    type: [{ _id: false, module: String, c: Boolean, r: Boolean, u: Boolean, d: Boolean, scope: String }],
                    default: undefined,
                },
            },
        ],
        default: undefined,
        select: false,
    },
    // Cấp 2 (từ 2026-11-30): các CHỨC VỤ (danh mục Chức vụ) được chọn trong phòng ban + quyền C/R/U/D của từng
    // chức vụ theo module (trong phạm vi allowedModules). Thay cho `positionGrants` (theo Chức danh) — trường đó chỉ
    // còn được ĐỌC làm dự phòng cho tài khoản chưa có chức vụ, không còn giao diện ghi.
    officialPositionGrants: {
        type: [
            {
                _id: false,
                officialPosition: { type: mongoose.Schema.Types.ObjectId, ref: 'OfficialPosition', required: true },
                permissions: {
                    type: [{ _id: false, module: String, c: Boolean, r: Boolean, u: Boolean, d: Boolean, scope: String }],
                    default: undefined,
                },
            },
        ],
        default: undefined,
        select: false,
    },
    // Gắn với đơn vị gốc bên Thống kê — xem services/tkCatalogSync.js.
    externalTkId: {
        type: String,
        index: true,
        sparse: true,
    }
}, {
    timestamps: true
});


// positionGrants là chi tiết phân quyền nội bộ: không bao giờ ra ngoài qua JSON (API trả phòng ban cho web/Mobile).
const hideGrants = (doc, ret) => {
    delete ret.positionGrants;
    delete ret.officialPositionGrants;
    return ret;
};
departmentSchema.set('toJSON', { transform: hideGrants });
departmentSchema.set('toObject', { transform: hideGrants });

require('../services/cacheInvalidation').watchSchema(departmentSchema, 'devices'); // danh sách thiết bị populate department
module.exports = mongoose.model('Department', departmentSchema);