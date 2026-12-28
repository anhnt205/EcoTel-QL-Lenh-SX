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
}, {
    timestamps: true
});


require('../services/cacheInvalidation').watchSchema(departmentSchema, 'devices'); // danh sách thiết bị populate department
module.exports = mongoose.model('Department', departmentSchema);
