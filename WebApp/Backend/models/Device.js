const mongoose = require('mongoose');
const { STATUS_DEVICES, STATUS_DEVICE } = require('../config/config');

const deviceSchema = new mongoose.Schema({
    code: {
        type: String,
        required: [true, 'Device code is required'],
        trim: true
    },
    name: {
        type: String,
    },
    // Gắn với đúng tài sản bên Quản lý tài sản (QL-TAISAN) để kéo ca/nhiên liệu về — xem routes/qlts.routes.js
    // (POST /api/qlts/lien-ket gắn cho thiết bị đã có). Thiết bị chưa gắn để trống.
    externalTaiSanId: {
        type: String,
        index: true,
        sparse: true,
    },
    department: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'Department',
    },
    vehicleNumber: {
        type: String,
    },
    category: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'DeviceType',
    },
    material: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'DeviceModel',
    },
    fuelType: {
        type: String,
    },
    capacity: {
        type: Number,
    },
    power: {
        type: Number,
    },
    status: {
        type: String,
        enum: STATUS_DEVICES,
        default: STATUS_DEVICE.AVAILABLE
    },
    coordinates: {
        type: {
            type: String,
            enum: ['Point'],
            default: 'Point'
        },
        coordinates: {
            type: [Number],
            default: [0, 0]
        }
    },
    note: {
        type: String,
    },
    files: [{
        key: String,
        fileName: String
    }],
    createdBy: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'User',
    },
    updatedBy: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'User'
    }
}, {
    timestamps: true
});

// Indexes
deviceSchema.index({ type: 1, status: 1 });
deviceSchema.index({ department: 1 });

// Ghi thiết bị -> xoá bộ nhớ đệm danh sách thiết bị (services/deviceListCache.js)
require('../services/cacheInvalidation').watchSchema(deviceSchema, 'devices');

const Device = mongoose.model('Device', deviceSchema);

module.exports = Device;
