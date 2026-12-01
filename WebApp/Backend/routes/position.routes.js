const express = require('express');
const router = express.Router();
const { AppError } = require('../utils/errorHandler');
const Position = require('../models/Position');
const Department = require('../models/Department');
const OfficialPosition = require('../models/OfficialPosition');
const mongoose = require('mongoose');

// Chức vụ của chức danh (2026-11-30): cán bộ ăn theo. Giao diện chọn ở danh mục CHỨC VỤ (1 chức vụ gồm nhiều chức
// danh, xem officialPosition.routes.js); API này vẫn nhận trường officialPosition nếu được gửi.
// Trả id hợp lệ, null (bỏ chọn), undefined (không gửi) hoặc false (không hợp lệ).
const cleanOfficialPosition = async (v) => {
    if (v === undefined) return undefined;
    if (v === null || String(v).trim() === '') return null;
    if (!mongoose.isValidObjectId(String(v))) return false;
    return (await OfficialPosition.exists({ _id: v })) ? v : false;
};
const { verifyToken, restrictTo } = require('../middleware/auth.middleware');
const multer = require('multer');
const upload = multer({ storage: multer.memoryStorage() });
const ExcelJS = require('exceljs');
const xlsx = require('xlsx');
const { ROLE } = require('../config/config');
const { safeRegex } = require('../utils/escapeRegex');

router.post('/', verifyToken, restrictTo(ROLE.MANAGER, ROLE.ADMIN), async (req, res, next) => {
    try {
        const { name, note } = req.body;
        const code = String(req.body.code ?? '').trim();
        const officialPosition = await cleanOfficialPosition(req.body.officialPosition);
        if (officialPosition === false) return res.status(400).send({ status: 'error', message: 'Chức vụ không hợp lệ' });

        const existingPosition = await Position.findOne({ name });
        if (existingPosition) {
            req.logger.warn(`⚠️ Chức danh đã tồn tại: ${name}`);
            return res.status(400).send({ status: 'error', message: 'Chức danh đã tồn tại' });
        }
        if (code && await Position.findOne({ code }).collation({ locale: 'vi', strength: 2 })) {
            return res.status(400).send({ status: 'error', message: 'Mã chức danh đã tồn tại' });
        }

        const newPosition = new Position({
            code: code || undefined,
            name,
            note,
            officialPosition: officialPosition || undefined,
        });
        await newPosition.save();
        req.logger.info(`✅ Tạo chức danh thành công: ${newPosition.name}`);
        res.status(200).send({ status: 'success', message: 'Tạo thành công' });
    } catch (err) {
        req.logger.error('❌ Lỗi khi tạo chức danh', err);
        res.status(500).send({ status: 'error', message: err.message, stack: err.stack });
    }
});

router.delete('/', verifyToken, restrictTo(ROLE.MANAGER, ROLE.ADMIN), async (req, res, next) => {
    try {
        const user = req.user;
        const { ids } = req.body;
        if (!ids || !Array.isArray(ids) || ids.length === 0) {
            req.logger.warn('⚠️ Yêu cầu xóa không có IDs hợp lệ');
            return res.status(400).send({ status: 'error', message: 'Vui lòng chọn bản ghi cần xóa' });
        }

        const result = await Position.deleteMany({ _id: { $in: ids } });
        if (result.deletedCount > 0) {
            // chức vụ bị xoá thì các phòng ban không còn "chọn" chức vụ đó (kèm quyền) nữa
            await Department.updateMany({}, { $pull: { positionGrants: { position: { $in: ids } } } });
        }
        if (result.deletedCount === 0) {
            req.logger.info('ℹ️ Không tìm thấy bản ghi để xóa');
            return res.status(200).send({ status: 'error', message: 'Không tìm thấy bản ghi để xóa' });
        }

        req.logger.info(`✅ ${user?.username}  Xóa thành công ${result.deletedCount} bản ghi`);
        res.status(200).json({
            status: 'success',
            message: `Đã xóa ${result.deletedCount} bản ghi`
        });
    } catch (err) {
        req.logger.error('❌ Lỗi khi xóa chức danh', err);
        res.status(500).send({ status: 'error', message: err.message, stack: err.stack });
    }
});

router.put('/:id', verifyToken, restrictTo(ROLE.MANAGER, ROLE.ADMIN), async (req, res, next) => {
    try {
        const user = req.user;
        if ('officialPosition' in req.body) {
            const op = await cleanOfficialPosition(req.body.officialPosition);
            if (op === false) return res.status(400).send({ status: 'error', message: 'Chức vụ không hợp lệ' });
            req.body.officialPosition = op;
        }
        if (req.body.code !== undefined) {
            req.body.code = String(req.body.code ?? '').trim();
            if (req.body.code && await Position.findOne({ code: req.body.code, _id: { $ne: req.params.id } }).collation({ locale: 'vi', strength: 2 })) {
                return res.status(400).send({ status: 'error', message: 'Mã chức danh đã tồn tại' });
            }
        }
        const position = await Position.findByIdAndUpdate(req.params.id, req.body, { new: true });

        if (!position) {
            req.logger.warn(`⚠️ Cập nhật thất bại - Không tìm thấy chức danh với ID: ${req.params.id}`);
            return res.status(404).send({ status: 'error', message: 'Sửa thất bại ' });
        }

        req.logger.info(`✅ ${user?.username} Cập nhật chức danh thành công cho ID: ${req.params.id}`);
        res.status(200).json({
            status: 'success',
            message: 'Sửa thành công'
        });
    } catch (err) {
        req.logger.error('❌ Lỗi khi cập nhật chức danh', err);
        res.status(500).send({ status: 'error', message: err.message, stack: err.stack });
    }
});

router.get('/', verifyToken, async (req, res) => {
    try {
        const query = {};

        if (req.query.name) {
            query.name = safeRegex(req.query.name); // không phân biệt hoa thường
        }

        const positions = await Position.find(query).collation({ locale: "vi", strength: 1 })
            .populate('officialPosition', 'code name')
            .sort({ name: 1 });
        req.logger.info(`✅ Load thành công`);
        res.status(200).send({ status: 'success', data: positions });
    } catch (err) {
        req.logger.error('❌ Lỗi khi lấy danh sách chức danh', err);
        res.status(500).send({ status: 'error', message: err.message, stack: err.stack });
    }
});
const columnMapping = {
    'Mã chức danh': 'code',
    'Chức danh': 'name',
    'Tên chức danh': 'name', // tên cột cũ — vẫn nhận file Excel xuất trước đây
    'Mô tả': 'note',
};
router.post('/importFile', upload.single('file'), verifyToken, async (req, res) => {
    try {
        const user = req.user;
        if (!req.file) {
            req.logger.warn("⚠️ Import file thất bại - Không có file được chọn.");
            return res.status(400).json({ status: 'error', message: 'Vui lòng chọn file' });
        }

        const workbook = xlsx.read(req.file.buffer, { type: 'buffer' });
        const sheetName = workbook.SheetNames[0];
        const worksheet = workbook.Sheets[sheetName];

        const headers = xlsx.utils.sheet_to_json(worksheet, { header: 1, range: 0, raw: true })[0];
        const mappedHeaders = headers.map(header => columnMapping[header] || header);
        const data = xlsx.utils.sheet_to_json(worksheet, { header: mappedHeaders, range: 1 });
        const dataImport = data.filter(row => row.name);
        dataImport.forEach(row => { if (row.code !== undefined) row.code = String(row.code).trim(); });

        // Cột "Chức vụ" (file xuất ra) chỉ để xem: chức danh thuộc chức vụ nào được chọn ở danh mục Chức vụ
        dataImport.forEach(row => { delete row['Chức vụ']; delete row.officialPosition; });

        // Mã chức danh không được trùng giữa các dòng trong file, hay với chức danh KHÁC đã có
        const codeOwner = new Map();
        for (const row of dataImport) {
            if (!row.code) { delete row.code; continue; }
            const key = row.code.toLowerCase();
            if (codeOwner.has(key) && codeOwner.get(key) !== row.name) {
                return res.status(400).json({ status: 'error', message: `Mã chức danh "${row.code}" bị trùng trong file` });
            }
            codeOwner.set(key, row.name);
        }
        for (const [key, ownerName] of codeOwner) {
            const clash = await Position.findOne({ code: key, name: { $ne: ownerName } }).collation({ locale: 'vi', strength: 2 });
            if (clash) {
                return res.status(400).json({ status: 'error', message: `Mã chức danh "${clash.code}" đã dùng cho chức danh "${clash.name}"` });
            }
        }

        if (dataImport.length === 0) {
            req.logger.warn("⚠️ Import file thất bại - Không tìm thấy dữ liệu hợp lệ.");
            return res.status(400).json({ status: 'error', message: 'Không tìm thấy dữ liệu hợp lệ trong file.' });
        }

        const operations = dataImport.map(item => {
            const { name, ...updateData } = item;

            if (name) { // Kiểm tra nếu có trường 'name'
                return {
                    updateOne: {
                        filter: { name: name }, // Sửa từ 'cleanedId' thành 'name'
                        update: { $set: updateData }, // Sử dụng $set để cập nhật dữ liệu
                        upsert: true
                    }
                };
            } else {
                return {
                    insertOne: {
                        document: item
                    }
                };
            }
        });

        await Position.bulkWrite(operations);
        req.logger.info(`✅ ${user?.username}  Import file thành công. Đã xử lý ${dataImport.length} bản ghi.`);
        res.status(200).json({
            status: 'success',
            message: `Import file thành công. Đã xử lý ${dataImport.length} bản ghi.`,
        });
    } catch (error) {
        req.logger.error("❌ Lỗi khi import file biện pháp an toàn", error);
        res.status(500).json({
            status: 'error',
            message: 'Tải thất bại',
            error: error.message
        });
    }
});

router.post('/exportFile', verifyToken, restrictTo(ROLE.MANAGER,ROLE.ADMIN,ROLE.DISPATCHER), async (req, res, next) => {
    try {
        const data = await Position.find().populate('officialPosition', 'code name');

        const workbook = new ExcelJS.Workbook();
        const worksheet = workbook.addWorksheet('DS.vat_lieu');

        worksheet.columns = [
            { header: 'Mã chức danh', key: 'code', width: 20 },
            { header: 'Chức danh', key: 'name', width: 20 },
            { header: 'Mô tả', key: 'note', width: 20 },
            { header: 'Chức vụ', key: 'officialPosition', width: 20 },
        ];

        const formattedDevices = (data || []).map(item => ({
            code: item?.code || '',
            name: item?.name || '',
            note: item?.note || '',
            officialPosition: item?.officialPosition?.name || '',
        }));
        worksheet.addRows(formattedDevices);

        worksheet.eachRow((row, rowNumber) => {
            row.eachCell(cell => {
                cell.font = { size: 9, bold: (rowNumber === 1) };
                cell.alignment = { vertical: 'middle', wrapText: true, };
            });
        });

        const buffer = await workbook.xlsx.writeBuffer();
        res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
        res.setHeader('Content-Disposition', 'attachment; filename=' + 'danh_sach_nguoi_dung.xlsx');
        res.send(buffer);
        req.logger.info("✅ Xuất file thành công.");

    } catch (err) {
        req.logger.error("❌ Lỗi khi xuất file chức danh", err);
        res.status(500).send({ status: 'error', message: err.message, stack: err.stack });
    }
});
module.exports = router;