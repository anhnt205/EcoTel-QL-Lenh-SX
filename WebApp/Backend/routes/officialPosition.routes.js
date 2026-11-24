const express = require('express');
const router = express.Router();
const OfficialPosition = require('../models/OfficialPosition');
const { verifyToken, restrictTo } = require('../middleware/auth.middleware');
const multer = require('multer');
const upload = multer({ storage: multer.memoryStorage() });
const ExcelJS = require('exceljs');
const xlsx = require('xlsx');
const { ROLE } = require('../config/config');
const { safeRegex } = require('../utils/escapeRegex');

// Danh mục Chức vụ: Mã chức vụ (duy nhất), Chức vụ, Ghi chú. Mã so khớp không phân biệt hoa thường.
const COLLATION = { locale: 'vi', strength: 2 };
const clean = (v) => (v === undefined || v === null ? '' : String(v).trim());

router.post('/', verifyToken, restrictTo(ROLE.MANAGER, ROLE.ADMIN), async (req, res) => {
    try {
        const code = clean(req.body.code);
        const name = clean(req.body.name);
        const note = clean(req.body.note);
        if (!code) return res.status(400).send({ status: 'error', message: 'Vui lòng nhập mã chức vụ' });
        if (!name) return res.status(400).send({ status: 'error', message: 'Vui lòng nhập chức vụ' });

        const existing = await OfficialPosition.findOne({ code }).collation(COLLATION);
        if (existing) {
            req.logger.warn(`⚠️ Mã chức vụ đã tồn tại: ${code}`);
            return res.status(400).send({ status: 'error', message: 'Mã chức vụ đã tồn tại' });
        }

        await new OfficialPosition({ code, name, note }).save();
        req.logger.info(`✅ Tạo chức vụ thành công: ${code} - ${name}`);
        res.status(200).send({ status: 'success', message: 'Tạo thành công' });
    } catch (err) {
        req.logger.error('❌ Lỗi khi tạo chức vụ', err);
        res.status(500).send({ status: 'error', message: err.message });
    }
});

router.delete('/', verifyToken, restrictTo(ROLE.MANAGER, ROLE.ADMIN), async (req, res) => {
    try {
        const { ids } = req.body;
        if (!ids || !Array.isArray(ids) || ids.length === 0) {
            return res.status(400).send({ status: 'error', message: 'Vui lòng chọn bản ghi cần xóa' });
        }
        const result = await OfficialPosition.deleteMany({ _id: { $in: ids } });
        if (result.deletedCount === 0) {
            return res.status(200).send({ status: 'error', message: 'Không tìm thấy bản ghi để xóa' });
        }
        req.logger.info(`✅ ${req.user?.username} xóa ${result.deletedCount} chức vụ`);
        res.status(200).json({ status: 'success', message: `Đã xóa ${result.deletedCount} bản ghi` });
    } catch (err) {
        req.logger.error('❌ Lỗi khi xóa chức vụ', err);
        res.status(500).send({ status: 'error', message: err.message });
    }
});

router.put('/:id', verifyToken, restrictTo(ROLE.MANAGER, ROLE.ADMIN), async (req, res) => {
    try {
        const code = clean(req.body.code);
        const name = clean(req.body.name);
        if (!code) return res.status(400).send({ status: 'error', message: 'Vui lòng nhập mã chức vụ' });
        if (!name) return res.status(400).send({ status: 'error', message: 'Vui lòng nhập chức vụ' });

        const dup = await OfficialPosition.findOne({ code, _id: { $ne: req.params.id } }).collation(COLLATION);
        if (dup) return res.status(400).send({ status: 'error', message: 'Mã chức vụ đã tồn tại' });

        // chỉ nhận 3 trường của danh mục, không cho ghi field khác từ body
        const item = await OfficialPosition.findByIdAndUpdate(
            req.params.id,
            { code, name, note: clean(req.body.note) },
            { new: true },
        );
        if (!item) {
            return res.status(404).send({ status: 'error', message: 'Sửa thất bại ' });
        }
        req.logger.info(`✅ ${req.user?.username} cập nhật chức vụ ${req.params.id}`);
        res.status(200).json({ status: 'success', message: 'Sửa thành công' });
    } catch (err) {
        req.logger.error('❌ Lỗi khi cập nhật chức vụ', err);
        res.status(500).send({ status: 'error', message: err.message });
    }
});

router.get('/', verifyToken, async (req, res) => {
    try {
        const query = {};
        if (req.query.name) query.name = safeRegex(req.query.name);
        const items = await OfficialPosition.find(query).collation({ locale: 'vi', strength: 1 }).sort({ code: 1 });
        res.status(200).send({ status: 'success', data: items });
    } catch (err) {
        req.logger.error('❌ Lỗi khi lấy danh sách chức vụ', err);
        res.status(500).send({ status: 'error', message: err.message });
    }
});

const columnMapping = {
    'Mã chức vụ': 'code',
    'Chức vụ': 'name',
    'Ghi chú': 'note',
};
router.post('/importFile', upload.single('file'), verifyToken, restrictTo(ROLE.MANAGER, ROLE.ADMIN), async (req, res) => {
    try {
        if (!req.file) {
            return res.status(400).json({ status: 'error', message: 'Vui lòng chọn file' });
        }
        const workbook = xlsx.read(req.file.buffer, { type: 'buffer' });
        const worksheet = workbook.Sheets[workbook.SheetNames[0]];
        const headers = xlsx.utils.sheet_to_json(worksheet, { header: 1, range: 0, raw: true })[0] || [];
        const mappedHeaders = headers.map((h) => columnMapping[clean(h)] || h);
        const data = xlsx.utils.sheet_to_json(worksheet, { header: mappedHeaders, range: 1 });

        const rows = data
            .map((r) => ({ code: clean(r.code), name: clean(r.name), note: clean(r.note) }))
            .filter((r) => r.code && r.name);
        if (rows.length === 0) {
            return res.status(400).json({ status: 'error', message: 'Không tìm thấy dữ liệu hợp lệ trong file (cần cột Mã chức vụ và Chức vụ).' });
        }

        // Cùng mã trong file: dòng cuối thắng. Mã đã có trong danh mục thì cập nhật, chưa có thì thêm.
        const byCode = new Map();
        rows.forEach((r) => byCode.set(r.code.toLowerCase(), r));
        const operations = [...byCode.values()].map((r) => ({
            updateOne: {
                filter: { code: r.code },
                update: { $set: { name: r.name, note: r.note } },
                upsert: true,
                collation: COLLATION,
            },
        }));
        await OfficialPosition.bulkWrite(operations);
        req.logger.info(`✅ ${req.user?.username} import chức vụ: ${operations.length} bản ghi`);
        res.status(200).json({ status: 'success', message: `Import file thành công. Đã xử lý ${operations.length} bản ghi.` });
    } catch (error) {
        req.logger.error('❌ Lỗi khi import file chức vụ', error);
        res.status(500).json({ status: 'error', message: 'Tải thất bại', error: error.message });
    }
});

router.post('/exportFile', verifyToken, restrictTo(ROLE.MANAGER, ROLE.ADMIN, ROLE.DISPATCHER), async (req, res) => {
    try {
        const data = await OfficialPosition.find().sort({ code: 1 });
        const workbook = new ExcelJS.Workbook();
        const worksheet = workbook.addWorksheet('Chuc_vu');
        worksheet.columns = [
            { header: 'Mã chức vụ', key: 'code', width: 20 },
            { header: 'Chức vụ', key: 'name', width: 30 },
            { header: 'Ghi chú', key: 'note', width: 30 },
        ];
        worksheet.addRows((data || []).map((i) => ({ code: i?.code || '', name: i?.name || '', note: i?.note || '' })));
        worksheet.eachRow((row, rowNumber) => {
            row.eachCell((cell) => {
                cell.font = { size: 9, bold: rowNumber === 1 };
                cell.alignment = { vertical: 'middle', wrapText: true };
            });
        });
        const buffer = await workbook.xlsx.writeBuffer();
        res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
        res.setHeader('Content-Disposition', 'attachment; filename=danh_sach_chuc_vu.xlsx');
        res.send(buffer);
    } catch (err) {
        req.logger.error('❌ Lỗi khi xuất file chức vụ', err);
        res.status(500).send({ status: 'error', message: err.message });
    }
});
module.exports = router;
