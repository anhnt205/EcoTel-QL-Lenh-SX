const mongoose = require('mongoose')

const Position = new mongoose.Schema({
    // Mã chức danh (thêm 2026-11-24). Không bắt buộc vì dữ liệu cũ chưa có mã; đã nhập thì không được trùng.
    code: {
        type: String,
        trim: true,
    },
    name: {
        type: String,
        required: true,
    },
    note: {
        type: String
    },
    // Chức vụ của chức danh (2026-11-30): cán bộ chọn chức danh thì ĂN THEO chức vụ này — (phòng ban, chức vụ)
    // quyết định quyền C/R/U/D, xem services/permissions.js (officialPositionOf).
    officialPosition: { type: mongoose.Schema.Types.ObjectId, ref: 'OfficialPosition' },
    // ĐÃ BỎ (2026-11): chức vụ là danh mục dùng chung, không thuộc 1 phòng ban và không còn mang quyền.
    // Phòng ban chọn chức vụ + quyền C/R/U/D theo từng (phòng ban, chức vụ) nằm ở Department.positionGrants.
    // Hai trường dưới đây chỉ GIỮ để đọc dữ liệu cũ khi chuyển đổi (services/permissionMigration.js) — không còn ghi/đọc nơi khác.
    department: { type: mongoose.Schema.Types.ObjectId, ref: "Department" },
    permissions: {
        type: [{ _id: false, module: String, c: Boolean, r: Boolean, u: Boolean, d: Boolean }],
        default: undefined,
    },
    // Gắn với chức vụ gốc bên Thống kê — xem services/tkCatalogSync.js.
    externalTkId: {
        type: String,
        index: true,
        sparse: true,
    }
},
    {
        timestamps: true
    })
module.exports = mongoose.model('Position', Position)

