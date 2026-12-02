// Hồi quy 2026-12-01: /auth/login từng ghi nguyên văn mật khẩu gõ sai vào log, /auth/register ghi mật khẩu khi tạo
// người dùng, /users/changepass ghi cả mật khẩu cũ/mới/nhập lại. Quét mã nguồn: không lệnh ghi log nào được chèn biến
// mật khẩu.
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const DIRS = ['routes', 'services', 'middleware', 'utils', 'config', 'data-seeder'];
const LOG_CALL = /(logger\.\w+|console\.\w+)\s*\(([^;]*)/g;
const PASSWORD_VAR = /\$\{\s*[\w.]*(password|passWord|pass|matKhau)\b[^}]*\}|[,(+]\s*[\w.]*\b(password|newPassword|oldPassword)\b\s*[,)+]/i;

const jsFiles = (dir) => {
  const abs = path.join(ROOT, dir);
  if (!fs.existsSync(abs)) return [];
  return fs.readdirSync(abs, { withFileTypes: true }).flatMap((e) =>
    e.isDirectory() ? jsFiles(path.join(dir, e.name)) : e.name.endsWith('.js') ? [path.join(dir, e.name)] : []
  );
};

describe('không ghi mật khẩu vào log', () => {
  test('mọi lệnh logger/console trong mã backend không chèn biến mật khẩu', () => {
    const offenders = [];
    for (const file of DIRS.flatMap(jsFiles)) {
      const src = fs.readFileSync(path.join(ROOT, file), 'utf8');
      for (const m of src.matchAll(LOG_CALL)) {
        if (PASSWORD_VAR.test(m[2])) offenders.push(`${file}: ${m[0].slice(0, 120)}`);
      }
    }
    expect(offenders).toEqual([]);
  });

  test('bộ quét bắt được đúng mẫu lỗi cũ', () => {
    const bad = ['req.logger.error(`❌ Mật khẩu ${password} không đúng cho ${username}`)', 'req.logger.info(`user${username} pass${password}`)'];
    for (const s of bad) {
      const m = [...s.matchAll(LOG_CALL)][0];
      expect(PASSWORD_VAR.test(m[2])).toBe(true);
    }
    expect(PASSWORD_VAR.test('`❌ Mật khẩu không đúng cho ${username}`)')).toBe(false);
  });
});
