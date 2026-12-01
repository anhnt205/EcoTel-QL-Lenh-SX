const express = require('express');
const router = express.Router();
const mongoose = require('mongoose');
const OfficialPosition = require('../models/OfficialPosition');
const Department = require('../models/Department');
const Position = require('../models/Position');
const { verifyToken, restrictTo } = require('../middleware/auth.middleware');
const multer = require('multer');
const upload = multer({ storage: multer.memoryStorage() });
const ExcelJS = require('exceljs');
const xlsx = require('xlsx');
const { ROLE } = require('../config/config');
const { safeRegex } = require('../utils/escapeRegex');

// Danh mục Chức vụ: Mã chức vụ (duy nhất), Chức vụ, các CHỨC DANH thuộc chức vụ, Ghi chú. Mã so khớp không phân biệt
// hoa thường.
// 2026-11-30: một chức vụ gồm NHIỀU chức danh, chọn ở đây. Lưu ở phía chức danh (Position.officialPosition) — mỗi
// chức danh thuộc đúng 1 chức vụ (cán bộ ăn theo chức vụ của chức danh để tính quyền). Chọn một chức danh đang thuộc
// chức vụ khác thì chức danh đó CHUYỂN sang chức vụ này.
const COLLATION = { locale: 'vi', strength: 2 };
const clean = (v) => (v === undefined || v === null ? '' : String(v).trim());

/** `positionIds` từ body: mảng hoặc chuỗi "id1,id2"; undefined = không gửi (giữ nguyên). */
const parsePositionIds = (v) => {
    if (v === undefined) return undefined;
    if (v === null) return [];
    const list = Array.isArray(v) ? v : String(v).split(',');
    return [...new Set(list.map((x) => String(x).trim()).filter(Boolean))];
};

/** Kiểm tra id chức danh; trả thông báo lỗi hoặc null. */
const invalidPositions = async (ids) => {
    if (!ids || ids.length === 0) return null;
    if (ids.some((id) => !mongoose.isValidObjectId(id))) return 'Có chức danh không hợp lệ';
    const found = await Position.countDocuments({ _id: { $in: ids } });
    return found === ids.length ? null : 'Có chức danh không tồn tại';
};

/** Đặt đúng tập chức danh của chức vụ: chức danh bỏ chọn thì gỡ chức vụ, chức danh được chọn thì gắn (chuyển) về đây. */
const setPositions = async (officialPositionId, ids) => {
    if (ids === undefined) return;
    await Position.updateMany(
        { officialPosition: officialPositionId, _id: { $nin: ids } },
        { $unset: { officialPosition: 1 } },
    );
    if (ids.length) await Position.updateMany({ _id: { $in: ids } }, { $set: { officialPosition: officialPositionId } });
};

router.post('/', verifyToken, restrictTo(ROLE.MANAGER, ROLE.ADMIN), async (req, res) => {
    try {
        const code = clean(req.body.code);
        const name = clean(req.body.name);
        const note = clean(req.body.note);
        if (!code) return res.status(400).send({ status: 'error', message: 'Vui lòng nhập mã chức vụ' });
        if (!name) return res.status(400).send({ status: 'error', message: 'Vui lòng nhập chức vụ' });
        const positionIds = parsePositionIds(req.body.positionIds);
        const badPos = await invalidPositions(positionIds);
        if (badPos) return res.status(400).send({ status: 'error', message: badPos });

        const existing = await OfficialPosition.findOne({ code }).collation(COLLATION);
        if (existing) {
            req.logger.warn(`⚠️ Mã chức vụ đã tồn tại: ${code}`);
            return res.status(400).send({ status: 'error', message: 'Mã chức vụ đã tồn tại' });
        }

        const created = await new OfficialPosition({ code, name, note }).save();
        await setPositions(created._id, positionIds);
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
        if (result.deletedCount > 0) {
            // chức vụ bị xoá: phòng ban không còn chọn chức vụ đó (kèm quyền), chức danh không còn gắn chức vụ đó
            await Department.updateMany({}, { $pull: { officialPositionGrants: { officialPosition: { $in: ids } } } });
            await Position.updateMany({ officialPosition: { $in: ids } }, { $unset: { officialPosition: 1 } });
        }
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
        const positionIds = parsePositionIds(req.body.positionIds);
        const badPos = await invalidPositions(positionIds);
        if (badPos) return res.status(400).send({ status: 'error', message: badPos });

        const dup = await OfficialPosition.findOne({ code, _id: { $ne: req.params.id } }).collation(COLLATION);
        if (dup) return res.status(400).send({ status: 'error', message: 'Mã chức vụ đã tồn tại' });

        // chỉ nhận các trường của danh mục, không cho ghi field khác từ body
        const item = await OfficialPosition.findByIdAndUpdate(
            req.params.id,
            { code, name, note: clean(req.body.note) },
            { new: true },
        );
        if (!item) {
            return res.status(404).send({ status: 'error', message: 'Sửa thất bại ' });
        }
        await setPositions(item._id, positionIds);
        req.logger.info(`✅ ${req.user?.username} cập nhật chức vụ ${req.params.id}`);
        res.status(200).json({ status: 'success', message: 'Sửa thành công' });
    } catch (err) {
        req.logger.error('❌ Lỗi khi cập nhật chức vụ', err);
        res.status(500).send({ status: 'error', message: err.message });
    }
});

/** Gắn danh sách chức danh (`positions: [{_id, code, name}]`) vào từng chức vụ. */
const withPositions = async (items) => {
    const ids = items.map((i) => i._id);
    const positions = await Position.find({ officialPosition: { $in: ids } })
        .select('code name officialPosition')
        .collation({ locale: 'vi', strength: 1 })
        .sort({ name: 1 })
        .lean();
    const byOp = new Map();
    for (const p of positions) {
        const k = String(p.officialPosition);
        if (!byOp.has(k)) byOp.set(k, []);
        byOp.get(k).push({ _id: String(p._id), code: p.code || '', name: p.name });
    }
    return items.map((i) => ({ ...i, positions: byOp.get(String(i._id)) || [] }));
};

router.get('/', verifyToken, async (req, res) => {
    try {
        const query = {};
        if (req.query.name) query.name = safeRegex(req.query.name);
        const items = await OfficialPosition.find(query).collation({ locale: 'vi', strength: 1 }).sort({ code: 1 }).lean();
        res.status(200).send({ status: 'success', data: await withPositions(items) });
    } catch (err) {
        req.logger.error('❌ Lỗi khi lấy danh sách chức vụ', err);
        res.status(500).send({ status: 'error', message: err.message });
    }
});

const columnMapping = {
    'Mã chức vụ': 'code',
    'Chức vụ': 'name',
    'Chức danh': 'positions', // nhiều chức danh, cách nhau bằng dấu ";" (mã hoặc tên)
    'Ghi chú': 'note',
};
const splitList = (v) => clean(v).split(/[;\n]/).map((x) => x.trim()).filter(Boolean);

router.post('/importFile', upload.single('file'), verifyToken, restrictTo(ROLE.MANAGER, ROLE.ADMIN), async (req, res) => {
    try {
        if (!req.file) {
            return res.status(400).json({ status: 'error', message: 'Vui lòng chọn file' });
        }
        const workbook = xlsx.read(req.file.buffer, { type: 'buffer' });
        const worksheet = workbook.Sheets[workbook.SheetNames[0]];
        const headers = xlsx.utils.sheet_to_json(worksheet, { header: 1, range: 0, raw: true })[0] || [];
        const mappedHeaders = headers.map((h) => columnMapping[clean(h)] || h);
        const hasPositionsColumn = mappedHeaders.includes('positions');
        const data = xlsx.utils.sheet_to_json(worksheet, { header: mappedHeaders, range: 1 });

        const rows = data
            .map((r) => ({ code: clean(r.code), name: clean(r.name), note: clean(r.note), positions: splitList(r.positions) }))
            .filter((r) => r.code && r.name);
        if (rows.length === 0) {
            return res.status(400).json({ status: 'error', message: 'Không tìm thấy dữ liệu hợp lệ trong file (cần cột Mã chức vụ và Chức vụ).' });
        }

        // Cùng mã trong file: dòng cuối thắng. Mã đã có trong danh mục thì cập nhật, chưa có thì thêm.
        const byCode = new Map();
        rows.forEach((r) => byCode.set(r.code.toLowerCase(), r));

        // Chức danh: khớp theo mã hoặc tên (không phân biệt hoa thường); 1 chức danh chỉ được thuộc 1 chức vụ trong file
        const posKey = (v) => String(v ?? '').trim().toLowerCase();
        const allPos = hasPositionsColumn ? await Position.find().select('code name').lean() : [];
        const posMap = new Map();
        allPos.forEach((p) => posMap.set(posKey(p.name), String(p._id)));
        allPos.forEach((p) => { if (p.code) posMap.set(posKey(p.code), String(p._id)); });
        const owner = new Map();
        for (const r of byCode.values()) {
            r.positionIds = [];
            for (const label of r.positions) {
                const pid = posMap.get(posKey(label));
                if (!pid) return res.status(400).json({ status: 'error', message: `Chức danh không tồn tại: "${label}" (chức vụ ${r.code})` });
                if (owner.has(pid) && owner.get(pid) !== r.code) {
                    return res.status(400).json({ status: 'error', message: `Chức danh "${label}" bị gán cho 2 chức vụ trong file (${owner.get(pid)}, ${r.code})` });
                }
                owner.set(pid, r.code);
                r.positionIds.push(pid);
            }
        }

        const operations = [...byCode.values()].map((r) => ({
            updateOne: {
                filter: { code: r.code },
                update: { $set: { name: r.name, note: r.note } },
                upsert: true,
                collation: COLLATION,
            },
        }));
        await OfficialPosition.bulkWrite(operations);

        if (hasPositionsColumn) {
            for (const r of byCode.values()) {
                const op = await OfficialPosition.findOne({ code: r.code }).collation(COLLATION).select('_id').lean();
                if (op) await setPositions(op._id, [...new Set(r.positionIds)]);
            }
        }
        req.logger.info(`✅ ${req.user?.username} import chức vụ: ${operations.length} bản ghi`);
        res.status(200).json({ status: 'success', message: `Import file thành công. Đã xử lý ${operations.length} bản ghi.` });
    } catch (error) {
        req.logger.error('❌ Lỗi khi import file chức vụ', error);
        res.status(500).json({ status: 'error', message: 'Tải thất bại', error: error.message });
    }
});

router.post('/exportFile', verifyToken, restrictTo(ROLE.MANAGER, ROLE.ADMIN, ROLE.DISPATCHER), async (req, res) => {
    try {
        const data = await withPositions(await OfficialPosition.find().sort({ code: 1 }).lean());
        const workbook = new ExcelJS.Workbook();
        const worksheet = workbook.addWorksheet('Chuc_vu');
        worksheet.columns = [
            { header: 'Mã chức vụ', key: 'code', width: 20 },
            { header: 'Chức vụ', key: 'name', width: 30 },
            { header: 'Chức danh', key: 'positions', width: 50 },
            { header: 'Ghi chú', key: 'note', width: 30 },
        ];
        worksheet.addRows((data || []).map((i) => ({
            code: i?.code || '',
            name: i?.name || '',
            positions: (i.positions || []).map((p) => p.name).join('; '),
            note: i?.note || '',
        })));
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
