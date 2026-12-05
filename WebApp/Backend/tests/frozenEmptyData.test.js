// Lỗi thật 2026-12-06: 39 chuyến chốt bù có bản chụp RỖNG (frozen.data = {} — chuyến không có xe/máy xúc/vật liệu).
// Trên document mongoose frozen.data là {} (truthy) nhưng toObject() minimize xoá object rỗng -> frozen.data undefined
// -> TypeError "reading 'device'" làm hỏng tính lại sản lượng (cron 14:00, scripts/recalc-production.js) và xuất Excel.
// Thử bằng DOCUMENT mongoose thật (không phải object thường) để tái hiện đúng hành vi minimize.
process.env.ORDER_FREEZE_ENABLED = 'true';
const mongoose = require('mongoose');
const Report = require('../models/Report');
const Order = require('../models/Order');
const { applyFrozenReport, applyFrozenReportAll } = require('../services/reportSnapshot');
const { applyFrozen } = require('../services/orderSnapshot');

const at = new Date('2026-12-05T16:53:29.814Z');

describe('bản chụp rỗng không làm hỏng đọc dữ liệu đã chốt', () => {
    test('chuyến: frozen.data = {} -> trả chuyến bình thường, không lỗi', () => {
        const doc = new Report({ orderId: new mongoose.Types.ObjectId(), quantity: 3, frozen: { at, source: 'backfill', data: {} } });
        expect(doc.toObject().frozen.data).toBeUndefined(); // đúng nguyên nhân: minimize xoá data rỗng
        const out = applyFrozenReport(doc);
        expect(out.quantity).toBe(3);
        expect(out.frozen).toBeUndefined();
        expect(out.frozenAt).toEqual(at);
        expect(typeof out.toObject).toBe('function');
        expect(() => applyFrozenReportAll([doc, doc])).not.toThrow();
    });

    test('lệnh: bản chụp chỉ có shiftDevices {} -> không lỗi', () => {
        const doc = new Order({ workingDate: new Date('2026-12-05T00:00:00Z'), frozen: { at, source: 'backfill', data: { shiftDevices: {} } } });
        const out = applyFrozen(doc);
        expect(out.frozen).toBeUndefined();
        expect(out.frozenAt).toEqual(at);
        expect(out.frozenSource).toBe('backfill');
    });
});
