// Kiểm tra TÍCH HỢP với MongoDB thật (chạy tay trong container, không thuộc jest): node tests/integration_smoke.js
// Xác nhận: populate "+positionGrants", migration 3 cấp -> 2 cấp, quyền hiệu lực, ẩn positionGrants khỏi JSON, API /api/permissions.
const assert = require('assert');
const mongoose = require('mongoose');
const express = require('express');
const request = require('supertest');

process.env.JWT_SECRET = 'x';
const Department = require('../models/Department');
const Position = require('../models/Position');
const User = require('../models/User');
const AppSetting = require('../models/AppSetting');
const { effectivePermissions, DEPARTMENT_ACCESS_POPULATE } = require('../services/permissions');
const { migratePositionPermissions } = require('../services/permissionMigration');

const row = (module, c, r, u, d) => ({ module, c, r, u, d });

(async () => {
  await mongoose.connect(process.env.MONGODB_URI);
  await Promise.all([Department.deleteMany({}), Position.deleteMany({}), User.deleteMany({}), AppSetting.deleteMany({})]);

  const d1 = await Department.create({ name: 'PB1', code: 'PB1', allowedModules: ['orders', 'jobs'] });
  const d2 = await Department.create({ name: 'PB2', code: 'PB2' });
  // dữ liệu cũ (3 cấp): chức vụ thuộc d1, có quyền cho orders + users (users nằm ngoài phạm vi d1)
  const p1 = await Position.create({ name: 'CV1', department: d1._id, permissions: [row('orders', true, true, false, false), row('users', true, true, true, true)] });
  const p2 = await Position.create({ name: 'CV2' });
  const u1 = await User.create({ username: 'u1', password: 'x', fullName: 'U1', salaryCode: '1', department: d1._id, position: p1._id, role: 'employee' });
  const u2 = await User.create({ username: 'u2', password: 'x', fullName: 'U2', salaryCode: '2', department: d2._id, position: p1._id, role: 'employee' }); // phòng ban khác phòng ban của chức vụ
  const u3 = await User.create({ username: 'u3', password: 'x', fullName: 'U3', salaryCode: '3', department: d1._id, position: p2._id, role: 'employee' }); // chức vụ chưa phân quyền

  // 1. migration
  const m1 = await migratePositionPermissions();
  assert.strictEqual(m1.skipped, false);
  assert.strictEqual(m1.added, 2, 'thêm mục cho (d1,p1) và (d2,p1)');
  const m2 = await migratePositionPermissions();
  assert.strictEqual(m2.skipped, true, 'chạy lần 2 phải bỏ qua');

  const load = (id) => User.findById(id).populate(DEPARTMENT_ACCESS_POPULATE).populate('position');
  const e1 = effectivePermissions(await load(u1._id));
  assert.strictEqual(e1.mode, 'custom');
  assert.deepStrictEqual(Object.keys(e1.modules), ['orders'], 'users bị cắt theo phạm vi phòng ban d1');
  assert.deepStrictEqual(e1.modules.orders, { c: true, r: true, u: false, d: false });
  const e2 = effectivePermissions(await load(u2._id));
  assert.strictEqual(e2.mode, 'custom', 'cán bộ ở phòng ban khác vẫn giữ quyền như cũ');
  assert.deepStrictEqual(Object.keys(e2.modules), ['orders'], 'quyền lúc chuyển đã cắt theo phạm vi phòng ban cũ (d1); d2 chưa giới hạn nên không cắt thêm');
  const e3 = effectivePermissions(await load(u3._id));
  assert.strictEqual(e3.mode, 'legacy', 'chức vụ chưa phân quyền -> vai trò cũ');

  // 2. JSON phòng ban không lộ positionGrants; không nạp thì không có
  const plain = await Department.findById(d1._id);
  assert.strictEqual(plain.positionGrants, undefined, 'select:false -> không nạp mặc định');
  const withGrants = await Department.findById(d1._id).select('+positionGrants');
  assert.ok(Array.isArray(withGrants.positionGrants) && withGrants.positionGrants.length === 1);
  assert.ok(!('positionGrants' in withGrants.toJSON()), 'toJSON phải ẩn positionGrants');
  const populatedUser = await load(u1._id);
  assert.ok(!('positionGrants' in JSON.parse(JSON.stringify(populatedUser)).department), 'JSON của cán bộ không lộ positionGrants');

  // 3. API /api/permissions với MongoDB thật
  const router = require('../routes/permission.routes');
  const auth = require('../middleware/auth.middleware');
  const app = express();
  app.use(express.json());
  app.use((req, res, next) => { req.logger = { info() {}, error() {}, warn() {} }; req.user = { role: 'admin', username: 'adm' }; next(); });
  // thay verifyToken bằng middleware qua (đã gán req.user ở trên)
  const origVerify = auth.verifyToken;
  auth.verifyToken = (req, res, next) => next();
  delete require.cache[require.resolve('../routes/permission.routes')];
  app.use('/api/permissions', require('../routes/permission.routes'));
  auth.verifyToken = origVerify;

  let r = await request(app).get('/api/permissions/overview');
  assert.strictEqual(r.status, 200);
  const ov = r.body.data.departments.find((d) => d.name === 'PB1');
  assert.deepStrictEqual(ov.allowedModules, ['orders', 'jobs']);
  assert.strictEqual(ov.positions.length, 1);
  assert.strictEqual(ov.positions[0].configured, true);

  // cấp 1: thêm CV2 vào PB1, giữ CV1; bỏ module jobs
  r = await request(app).put(`/api/permissions/departments/${d1._id}`).send({ allowedModules: ['orders'], positionIds: [String(p1._id), String(p2._id)] });
  assert.strictEqual(r.status, 200, JSON.stringify(r.body));
  const after1 = await Department.findById(d1._id).select('+positionGrants');
  assert.deepStrictEqual(after1.allowedModules, ['orders']);
  assert.strictEqual(after1.positionGrants.length, 2);
  const g2 = after1.positionGrants.find((g) => String(g.position) === String(p2._id));
  assert.strictEqual(g2.permissions, undefined, 'chức vụ mới thêm: chưa cấu hình');
  assert.strictEqual(effectivePermissions(await load(u3._id)).mode, 'legacy', 'thêm vào phòng ban chưa tick quyền vẫn legacy');

  // cấp 2: tick quyền cho CV2 ở PB1 (jobs bị cắt vì ngoài phạm vi)
  r = await request(app).put(`/api/permissions/departments/${d1._id}/positions/${p2._id}`).send({ permissions: [row('orders', false, true, true, false), row('jobs', true, true, true, true)] });
  assert.strictEqual(r.status, 200, JSON.stringify(r.body));
  const e3b = effectivePermissions(await load(u3._id));
  assert.strictEqual(e3b.mode, 'custom');
  assert.deepStrictEqual(e3b.modules, { orders: { c: false, r: true, u: true, d: false } });

  // chức vụ chưa được phòng ban chọn -> 400
  r = await request(app).put(`/api/permissions/departments/${d2._id}/positions/${p2._id}`).send({ permissions: [] });
  assert.strictEqual(r.status, 400);

  // bỏ chọn CV2 ở PB1 -> mất quyền
  r = await request(app).put(`/api/permissions/departments/${d1._id}`).send({ allowedModules: ['orders'], positionIds: [String(p1._id)] });
  assert.strictEqual(r.status, 200);
  assert.strictEqual(effectivePermissions(await load(u3._id)).mode, 'legacy');

  // 4. xoá chức vụ -> gỡ khỏi mọi phòng ban (cùng truy vấn như position.routes)
  await Position.deleteMany({ _id: { $in: [String(p1._id)] } });
  await Department.updateMany({}, { $pull: { positionGrants: { position: { $in: [String(p1._id)] } } } });
  const after2 = await Department.findById(d1._id).select('+positionGrants');
  assert.strictEqual(after2.positionGrants.length, 0, 'gỡ chức vụ đã xoá khỏi phòng ban');
  const after3 = await Department.findById(d2._id).select('+positionGrants');
  assert.strictEqual(after3.positionGrants.length, 0);

  // 5. bỏ quyền riêng cũ
  await User.updateOne({ _id: u1._id }, { $set: { customPermissions: true, permissions: [row('jobs', true, true, true, true)] } });
  r = await request(app).delete(`/api/permissions/users/${u1._id}/custom-permissions`);
  assert.strictEqual(r.status, 200);
  const cleared = await User.findById(u1._id);
  assert.strictEqual(cleared.customPermissions, false);
  assert.strictEqual(cleared.permissions, undefined);

  await Promise.all([Department.deleteMany({}), Position.deleteMany({}), User.deleteMany({}), AppSetting.deleteMany({})]);
  console.log('INTEGRATION_OK');
  await mongoose.disconnect();
})().catch(async (e) => { console.error('INTEGRATION_FAIL', e); try { await mongoose.disconnect(); } catch (_) {} process.exit(1); });
