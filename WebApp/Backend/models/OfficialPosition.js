const mongoose = require('mongoose')

/**
 * Danh mục CHỨC VỤ (Giám đốc, Phó giám đốc, Trưởng phòng...). Khác với "Chức danh" (model Position — chức danh,
 * nghề nghiệp, là đơn vị phân quyền C/R/U/D theo phòng ban): danh mục này chỉ để quản lý, chưa gắn với phân quyền.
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
