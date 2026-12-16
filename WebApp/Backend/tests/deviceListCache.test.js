// Danh sách thiết bị dùng chung (services/deviceListCache.js): chỉ truy vấn 1 lần cho nhiều người, và phải xoá ngay khi thiết bị đổi
// (nếu không, trạng thái máy trong danh sách chọn máy bị cũ -> điều phối nhầm).
jest.mock('../models/Device', () => ({ find: jest.fn() }));
jest.mock('../models/DeviceType', () => ({ find: jest.fn() }));

const Device = require('../models/Device');
const DeviceType = require('../models/DeviceType');
const { changed, watchSchema } = require('../services/cacheInvalidation');
const { guiDanhSach, lists } = require('../services/deviceListCache');

const makeQuery = (docs) => {
    const q = { populate: jest.fn(() => q), then: (res, rej) => Promise.resolve(docs).then(res, rej) };
    return q;
};
const makeRes = () => {
    const res = { status: jest.fn(() => res), type: jest.fn(() => res), send: jest.fn(() => res) };
    return res;
};

beforeEach(() => {
    jest.clearAllMocks();
    Object.values(lists).forEach((l) => l.clear());
    DeviceType.find.mockReturnValue({ lean: async () => [
        { _id: 't1', name: 'Máy xúc đào', group: 'Máy' },
        { _id: 't2', name: 'Xe vận tải', group: 'Xe' },
        { _id: 't3', name: 'Loại không có nhóm' }, // không có group: bản cũ ném lỗi 500 cho mọi người
    ] });
});

test('nhiều người gọi chỉ truy vấn 1 lần; trả đúng dạng {status, results, data}', async () => {
    Device.find.mockReturnValue(makeQuery([{ code: 'M1', status: 'available' }]));
    const r1 = makeRes();
    const r2 = makeRes();
    await Promise.all([guiDanhSach(r1, 'car'), guiDanhSach(r2, 'car')]);
    expect(Device.find).toHaveBeenCalledTimes(1);
    expect(Device.find).toHaveBeenCalledWith({ category: { $in: ['t2'] } });
    expect(JSON.parse(r1.send.mock.calls[0][0])).toEqual({ status: 'success', results: 1, data: [{ code: 'M1', status: 'available' }] });
    expect(r2.send.mock.calls[0][0]).toBe(r1.send.mock.calls[0][0]);
    expect(r1.type).toHaveBeenCalledWith('application/json');
});

test('lọc đúng loại: máy xúc / xe vận tải / nhóm xe (không ném lỗi khi loại thiếu group)', async () => {
    Device.find.mockReturnValue(makeQuery([]));
    await guiDanhSach(makeRes(), 'excavators');
    expect(Device.find).toHaveBeenLastCalledWith({ category: { $in: ['t1'] } });
    await guiDanhSach(makeRes(), 'vehicle');
    expect(Device.find).toHaveBeenLastCalledWith({ category: { $in: ['t2'] } });
    await guiDanhSach(makeRes(), 'all');
    expect(Device.find).toHaveBeenLastCalledWith({});
});

test('thiết bị đổi (changed("devices")) -> lần gọi sau đọc lại, thấy trạng thái mới', async () => {
    Device.find.mockReturnValueOnce(makeQuery([{ code: 'M1', status: 'available' }]));
    const r1 = makeRes();
    await guiDanhSach(r1, 'all');
    Device.find.mockReturnValueOnce(makeQuery([{ code: 'M1', status: 'in_use' }]));
    changed('devices');
    const r2 = makeRes();
    await guiDanhSach(r2, 'all');
    expect(JSON.parse(r2.send.mock.calls[0][0]).data[0].status).toBe('in_use');
    expect(Device.find).toHaveBeenCalledTimes(2);
});

test('watchSchema gắn hook sau mọi lệnh ghi (save/update/delete/bulkWrite...)', () => {
    const post = jest.fn();
    watchSchema({ post }, 'devices');
    const ops = post.mock.calls.map((c) => c[0]).flat();
    ['save', 'updateOne', 'findOneAndUpdate', 'updateMany', 'deleteOne', 'insertMany', 'bulkWrite'].forEach((op) => expect(ops).toContain(op));
});

test('các model thật đã gắn hook (Device, DeviceType, Material, Department)', () => {
    const fs = require('fs');
    const path = require('path');
    for (const f of ['Device', 'DeviceType', 'material', 'Department']) // tên file thật của Material là material.js (Linux phân biệt hoa thường) {
        const src = fs.readFileSync(path.join(__dirname, '../models', f + '.js'), 'utf8');
        expect(src).toMatch(/watchSchema\(\w+, 'devices'\)/);
    }
});

test('đường ghi bulkWrite trong device.routes.js gọi changed("devices") thủ công', () => {
    const fs = require('fs');
    const src = fs.readFileSync(require('path').join(__dirname, '../routes/device.routes.js'), 'utf8');
    const n = (src.match(/Device\.bulkWrite\(/g) || []).length;
    const m = (src.match(/cacheInvalidation\.changed\("devices"\)/g) || []).length;
    expect(m).toBeGreaterThanOrEqual(n);
});
