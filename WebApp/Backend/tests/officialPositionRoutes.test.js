// Danh mục Chức vụ gồm NHIỀU chức danh (2026-11-30) — dữ liệu giả, không cần MongoDB.
jest.mock('../models/OfficialPosition', () => ({ findOne: jest.fn(), findByIdAndUpdate: jest.fn(), find: jest.fn() }));
jest.mock('../models/Position', () => ({ countDocuments: jest.fn(), updateMany: jest.fn(), find: jest.fn() }));
jest.mock('../models/Department', () => ({ updateMany: jest.fn() }));
jest.mock('../middleware/auth.middleware', () => ({
    verifyToken: (req, res, next) => { req.user = { role: 'admin', username: 'adm' }; next(); },
    restrictTo: () => (req, res, next) => next(),
}));

const express = require('express');
const request = require('supertest');
const OfficialPosition = require('../models/OfficialPosition');
const Position = require('../models/Position');
const router = require('../routes/officialPosition.routes');

const OID = (c) => String(c).repeat(24).slice(0, 24);
const CV = OID('a');
const T1 = OID('b');
const T2 = OID('c');

const app = express();
app.use(express.json());
app.use((req, res, next) => { req.logger = { info: jest.fn(), warn: jest.fn(), error: jest.fn() }; next(); });
app.use('/api/official-positions', router);

beforeEach(() => {
    jest.clearAllMocks();
    OfficialPosition.findOne.mockReturnValue({ collation: () => Promise.resolve(null) });
    OfficialPosition.findByIdAndUpdate.mockResolvedValue({ _id: CV });
    Position.updateMany.mockResolvedValue({});
});

const put = (body) => request(app).put(`/api/official-positions/${CV}`).send({ code: 'TC', name: 'Trưởng ca', ...body });

describe('PUT /official-positions/:id — chọn nhiều chức danh', () => {
    test('đặt đúng tập chức danh: gỡ chức danh bỏ chọn, gắn (chuyển) chức danh được chọn', async () => {
        Position.countDocuments.mockResolvedValue(2);
        const r = await put({ positionIds: [T1, T2, T1] });
        expect(r.status).toBe(200);
        expect(Position.updateMany).toHaveBeenNthCalledWith(1, { officialPosition: CV, _id: { $nin: [T1, T2] } }, { $unset: { officialPosition: 1 } });
        expect(Position.updateMany).toHaveBeenNthCalledWith(2, { _id: { $in: [T1, T2] } }, { $set: { officialPosition: CV } });
    });
    test('nhận cả chuỗi "id1,id2" (ô chọn nhiều của bảng nhập)', async () => {
        Position.countDocuments.mockResolvedValue(2);
        expect((await put({ positionIds: `${T1},${T2}` })).status).toBe(200);
        expect(Position.updateMany).toHaveBeenLastCalledWith({ _id: { $in: [T1, T2] } }, { $set: { officialPosition: CV } });
    });
    test('danh sách rỗng -> gỡ hết chức danh của chức vụ', async () => {
        const r = await put({ positionIds: [] });
        expect(r.status).toBe(200);
        expect(Position.updateMany).toHaveBeenCalledTimes(1);
        expect(Position.updateMany).toHaveBeenCalledWith({ officialPosition: CV, _id: { $nin: [] } }, { $unset: { officialPosition: 1 } });
    });
    test('không gửi positionIds -> giữ nguyên chức danh (không đụng tới)', async () => {
        expect((await put({})).status).toBe(200);
        expect(Position.updateMany).not.toHaveBeenCalled();
    });
    test('chức danh sai id / không tồn tại -> 400, không ghi gì', async () => {
        expect((await put({ positionIds: ['xyz'] })).status).toBe(400);
        Position.countDocuments.mockResolvedValue(1);
        expect((await put({ positionIds: [T1, T2] })).status).toBe(400);
        expect(OfficialPosition.findByIdAndUpdate).not.toHaveBeenCalled();
        expect(Position.updateMany).not.toHaveBeenCalled();
    });
});

describe('GET /official-positions — kèm chức danh', () => {
    test('mỗi chức vụ trả danh sách chức danh thuộc nó', async () => {
        OfficialPosition.find.mockReturnValue({ collation: () => ({ sort: () => ({ lean: () => Promise.resolve([{ _id: CV, code: 'TC', name: 'Trưởng ca' }, { _id: OID('d'), code: 'X', name: 'X' }]) }) }) });
        Position.find.mockReturnValue({ select: () => ({ collation: () => ({ sort: () => ({ lean: () => Promise.resolve([
            { _id: T1, code: 'LX', name: 'Lái xe', officialPosition: CV },
            { _id: T2, name: 'Thợ', officialPosition: CV },
        ]) }) }) }) });
        const r = await request(app).get('/api/official-positions');
        expect(r.status).toBe(200);
        expect(r.body.data[0].positions).toEqual([{ _id: T1, code: 'LX', name: 'Lái xe' }, { _id: T2, code: '', name: 'Thợ' }]);
        expect(r.body.data[1].positions).toEqual([]);
    });
});
