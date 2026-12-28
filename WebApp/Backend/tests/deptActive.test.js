// Bật/tắt hoạt động của Đơn vị (2026-12-28): đơn vị ngừng hoạt động không tính lên Tổng quan — dữ liệu giả, không cần MongoDB.
jest.mock('../models/Department', () => ({ findByIdAndUpdate: jest.fn(), find: jest.fn() }));
jest.mock('../models/User', () => ({}));
jest.mock('../middleware/auth.middleware', () => ({
    verifyToken: (req, res, next) => { req.user = { role: 'admin', username: 'adm' }; next(); },
    restrictTo: () => (req, res, next) => next(),
}));

const express = require('express');
const request = require('supertest');
const Department = require('../models/Department');
const { isDeptActive } = require('../utils/deptActive');
const router = require('../routes/department.routes');

const ID = 'a'.repeat(24);
const app = express();
app.use(express.json());
app.use((req, res, next) => { req.logger = { info: jest.fn(), warn: jest.fn(), error: jest.fn() }; next(); });
app.use('/api/departments', router);

describe('isDeptActive', () => {
    test('đơn vị cũ chưa có trường active, hoặc thiết bị không gắn đơn vị = còn hoạt động', () => {
        expect(isDeptActive({ code: 'PXVT' })).toBe(true);
        expect(isDeptActive(null)).toBe(true);
        expect(isDeptActive(undefined)).toBe(true);
        expect(isDeptActive({ active: true })).toBe(true);
    });
    test('chỉ active === false mới là đã ngừng', () => {
        expect(isDeptActive({ active: false })).toBe(false);
    });
});

describe('PUT /departments/:id — bật/tắt hoạt động', () => {
    test('ghi trường active xuống đơn vị (không đụng trường khác)', async () => {
        Department.findByIdAndUpdate.mockResolvedValue({ _id: ID, active: false });
        const r = await request(app).put(`/api/departments/${ID}`).send({ active: false });
        expect(r.status).toBe(200);
        expect(Department.findByIdAndUpdate).toHaveBeenCalledWith(ID, { active: false }, { new: true, runValidators: true });
    });
});
