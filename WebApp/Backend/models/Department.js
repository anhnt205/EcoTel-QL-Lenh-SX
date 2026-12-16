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
    }
}, {
    timestamps: true
});


require('../services/cacheInvalidation').watchSchema(departmentSchema, 'devices'); // danh sách thiết bị populate department
module.exports = mongoose.model('Department', departmentSchema);
