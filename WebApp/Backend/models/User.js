const mongoose = require('mongoose');
const { ROLES, ROLE } = require('../config/config');

const userSchema = new mongoose.Schema({
    username: { type: String, required: true, unique: true },
    password: { type: String, required: true },
    fullName: { type: String, required: true },
    gender: { type: String },
    email: { type: String },
    phone: { type: String },
    avatar: { type: String },
    signature: { type: String },
    salaryCode: { type: String, required: true, unique: true },
    department: { type: mongoose.Schema.Types.ObjectId, ref: 'Department' },
    // Chức danh, nghề nghiệp (danh mục Chức danh). CHỨC VỤ của cán bộ ăn theo chức danh (Position.officialPosition).
    position: { type: mongoose.Schema.Types.ObjectId, ref: 'Position' },
    role: { type: String, default: ROLE.EMPLOYEE },
    // Cấp 3 — quyền riêng của TÀI KHOẢN: customPermissions = true thì dùng `permissions` thay cho quyền của chức vụ
    // (vẫn bị giới hạn trong các chức năng phòng ban được xem). Chỉ ghi qua /api/permissions/users/:id (admin).
    customPermissions: { type: Boolean, default: false },
    permissions: {
        type: [{ _id: false, module: String, c: Boolean, r: Boolean, u: Boolean, d: Boolean, scope: String }],
        default: undefined,
    },
    active: {
        type: Boolean,
        default: true
    },
    // 2026-11-30 (chủ dự án: "tôi active tài khoản nào thì tài khoản đó mới vào được PM thống kê", "cho nút tắt bật"):
    // được dùng phần mềm Thống kê hay không — MẶC ĐỊNH TẮT; admin luôn được. Chỉ ghi qua /api/permissions (admin).
    // Không ảnh hưởng đăng nhập Điều phối / app Mobile.
    thongKeAccess: {
        type: Boolean,
        default: false
    },
    // 2026-12-01 (chủ dự án: xoá tài khoản nhưng giữ truy vết): tài khoản ĐÃ XOÁ MỀM — ẩn khỏi danh mục Cán bộ nhân viên, không
    // đăng nhập được (active=false), các bản ghi cũ (lệnh sản xuất, giao ca…) vẫn tham chiếu được tên.
    deletedAt: {
        type: Date,
        default: null
    },
    deviceTokens: [{
        type: String
    }],
    passwordChangedAt: Date,
    createdAt: { type: Date, default: Date.now },
    updatedAt: { type: Date, default: Date.now }
});

userSchema.pre('save', function (next) {
    if (!this.isModified('password') || this.isNew) return next();
    this.passwordChangedAt = Date.now();
    next();
});

userSchema.set('toObject', { virtuals: true });
userSchema.set('toJSON', { virtuals: true });
module.exports = mongoose.model('User', userSchema); 