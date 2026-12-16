const mongoose = require('mongoose')

const DeviceType = new mongoose.Schema({
    name: {
        type: String,
        required: [true, 'DeviceType is required'],
        trim: true
    },
    group:{
        type:String,
        num:['Xe','Máy']
    }
},
    {
        timestamps: true
    })
require('../services/cacheInvalidation').watchSchema(DeviceType, 'devices'); // danh sách thiết bị populate category
module.exports = mongoose.model('DeviceType', DeviceType)
