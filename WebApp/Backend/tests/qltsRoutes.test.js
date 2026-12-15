const express = require('express');
const http = require('http');

jest.mock('../models/Order', () => ({ find: jest.fn() }));
jest.mock('../models/ShiftReport', () => ({ find: jest.fn() }));
jest.mock('../models/Report', () => ({ find: jest.fn() }));

const lay = (app, path, headers = {}) =>
  new Promise((resolve, reject) => {
    const server = app.listen(0, () => {
      const req = http.request({ port: server.address().port, path, headers }, (res) => {
        let body = '';
        res.on('data', (c) => (body += c));
        res.on('end', () => { server.close(); resolve({ status: res.statusCode, body: JSON.parse(body) }); });
      });
      req.on('error', (e) => { server.close(); reject(e); });
      req.end();
    });
  });

const taoApp = () => {
  jest.resetModules();
  const app = express();
  app.use('/api/qlts', require('../routes/qlts.routes'));
  return app;
};

describe('/api/qlts/ca: khóa dịch vụ', () => {
  const cu = process.env.QLTS_SERVICE_KEY;
  afterEach(() => { if (cu === undefined) delete process.env.QLTS_SERVICE_KEY; else process.env.QLTS_SERVICE_KEY = cu; });

  test('chưa cấu hình khóa → 503, không cho qua', async () => {
    delete process.env.QLTS_SERVICE_KEY;
    const r = await lay(taoApp(), '/api/qlts/ca?tuNgay=2026-12-01&denNgay=2026-12-02', { 'x-service-key': 'abc' });
    expect(r.status).toBe(503);
  });

  test('thiếu hoặc sai khóa → 401', async () => {
    process.env.QLTS_SERVICE_KEY = 'khoa-dung-1234';
    const app = taoApp();
    expect((await lay(app, '/api/qlts/ca?tuNgay=2026-12-01&denNgay=2026-12-02')).status).toBe(401);
    expect((await lay(app, '/api/qlts/ca?tuNgay=2026-12-01&denNgay=2026-12-02', { 'x-service-key': 'khoa-sai-0000' })).status).toBe(401);
  });

  test('đúng khóa nhưng ngày sai → 400; đúng cả hai → 200', async () => {
    process.env.QLTS_SERVICE_KEY = 'khoa-dung-1234';
    const app = taoApp();
    const h = { 'x-service-key': 'khoa-dung-1234' };
    expect((await lay(app, '/api/qlts/ca?tuNgay=abc&denNgay=2026-12-02', h)).status).toBe(400);
    const Order = require('../models/Order');
    const ShiftReport = require('../models/ShiftReport');
    const chain = (v) => { const c = { populate: () => c, sort: () => c, lean: () => Promise.resolve(v) }; return c; };
    Order.find.mockReturnValue(chain([]));
    ShiftReport.find.mockReturnValue(chain([]));
    require('../models/Report').find.mockReturnValue({ select: () => chain([]) });
    const r = await lay(app, '/api/qlts/ca?tuNgay=2026-12-01&denNgay=2026-12-02', h);
    expect(r.status).toBe(200);
    expect(r.body.data).toEqual([]);
  });
});
