const mongoose = require('mongoose')

const History = new mongoose.Schema({
    entity: { type: mongoose.Schema.Types.ObjectId, required: true },
    changedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    snapshot: { type: Object },
},
    {
        timestamps: true
    })
// Chỉ mục phục vụ chốt/khôi phục lệnh (services/orderFreeze.js) và điểm danh theo thời điểm (utils/roster.js): thiếu thì mỗi lần tra History là một lần quét toàn bộ
// bảng (hàng triệu bản ghi) — khôi phục 538 nghìn lệnh cũ sẽ mất nhiều ngày.
History.index({ entity: 1, createdAt: -1 });
History.index({ 'snapshot.department._id': 1 }, { partialFilterExpression: { 'snapshot.username': { $exists: true } } });
module.exports = mongoose.model('History', History)

