const mongoose = require('mongoose')

/**
 * Danh mục CHỨC VỤ (Giám đốc, Phó giám đốc, Trưởng phòng...). Khác với "Chức danh" (model Position — chức danh,
 * nghề nghiệp). Từ 2026-11-30 Chức vụ là đơn vị phân quyền cấp 2: phòng ban chọn chức vụ và tick C/R/U/D cho từng
 * (phòng ban, chức vụ). Mỗi Chức danh gắn 1 chức vụ (Position.officialPosition), cán bộ ăn theo chức danh —
 * xem Department.officialPositionGrants, services/permissions.js.
 */
const OfficialPosition = new mongoose.Schema({
    code: {
        type: String,
        required: true,
        trim: true,
    },
    name: {
        type: String,
        required: true,
        trim: true,
    },
    note: {
        type: String,
    },
},
    {
        timestamps: true
    })
module.exports = mongoose.model('OfficialPosition', OfficialPosition)
