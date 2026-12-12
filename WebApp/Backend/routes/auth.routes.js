const express = require('express');
const router = express.Router();
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const { AppError } = require('../utils/errorHandler');
const { sendPasswordResetEmail } = require('../utils/email');
const User = require('../models/User');
const { findUserForLogin } = require('../services/loginLookup');
const { verifyToken, restrictTo } = require('../middleware/auth.middleware');
const { permissionsForClient, DEPARTMENT_ACCESS_POPULATE } = require("../services/permissions");
const portalSso = require("../services/portalSso");
const { escapeRegex } = require("../utils/escapeRegex");
const { resolveRegisterAccess, optionalActor } = require("../services/registerAccess");
const { ROLE } = require("../config/config");

/**
 * @swagger
 * /api/auth/register:
 *   post:
 *     summary: Register a new user
 *     tags: [Auth]
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required:
 *               - username
 *               - password
 *               - email
 *               - fullName
 *               - position
 *               - department
 *             properties:
 *               username:
 *                 type: string
 *               password:
 *                 type: string
 *               email:
 *                 type: string
 *               fullName:
 *                 type: string
 *               position:
 *                 type: string
 *                 enum: [admin, manager, supervisor, employee]
 *               department:
 *                 type: string
 */
router.post('/register', async (req, res) => {
    try {
        const { username, password, email, gender, fullName, phone, avatar, signature,
            salaryCode, department, position, role, active } = req.body;

        // Check if user already exists
        let user = await User.findOne({ username });
        if (user) {
            req.logger.error(`❌ Tên đăng nhập đã tồn tại ${username}`);
            return res.status(400).json({
                status: 'error',
                message: 'Tên đăng nhập đã tồn tại'
            });
        }

        if (phone) {
            let exitsPhone = await User.findOne({ phone });
            if (exitsPhone) {
                req.logger.error(`❌ Số điện thoại đã tồn tại ${phone}`);
                return res.status(400).json({
                    status: 'error',
                    message: 'Số điện thoại đã tồn tại'
                });
            }
        }
        if (email) {
            let exitsEmail = await User.findOne({ email });
            if (exitsEmail) {
                req.logger.error(`❌ Email đã tồn tại ${email}`);
                return res.status(400).json({
                    status: 'error',
                    message: 'Email đã tồn tại'
                });
            }
        }
        if (salaryCode) {
            let exitsSalaryCode = await User.findOne({ salaryCode });
            if (exitsSalaryCode) {
                req.logger.error(`❌ Mã thẻ lương đã tồn tại ${salaryCode}`);
                return res.status(400).json({
                    status: 'error',
                    message: 'Mã thẻ lương đã tồn tại'
                });
            }
        }

        // Vai trò/trạng thái chỉ nhận từ admin/manager/dispatcher đã đăng nhập; còn lại luôn là nhân viên (xem services/registerAccess.js)
        const access = resolveRegisterAccess(await optionalActor(req, jwt, User), { role, active });

        // Create new user
        user = new User({
            username,
            password,
            email,
            phone,
            avatar,
            signature,
            fullName,
            department,
            salaryCode,
            position,
            gender,
            // 2026-12-11: API này không cần đăng nhập (app đăng ký nhân viên) — vai trò/active chỉ theo access (xem trên)
            role: access.role,
            active: access.active
        });

        // Hash password
        const salt = await bcrypt.genSalt(10);
        user.password = await bcrypt.hash(password, salt);

        // Save user
        await user.save();

        // Create token
        const token = jwt.sign(
            { userId: user._id },
            process.env.JWT_SECRET,
            { expiresIn: '1d' }
        );
        // Không bao giờ ghi mật khẩu vào log (2026-12-01)
        req.logger.info(`🔥  Tạo người dùng thành công user ${username}`);
        res.status(201).json({
            success: true,
            data: {
                token,
                user: {
                    _id: user._id,
                    username: user.username,
                    email: user.email,
                    fullName: user.fullName,
                    position: user.position,
                }
            }
        });
    } catch (err) {
        req.logger.error("❌ Lỗi khi tạo người dùng", err);
        res.status(500).send({ status: 'error', message: err.message, stack: err.stack })
    }
});

/**
 * @swagger
 * /api/auth/login:
 *   post:
 *     summary: Login user
 *     tags: [Auth]
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required:
 *               - username
 *               - password
 *             properties:
 *               username:
 *                 type: string
 *               password:
 *                 type: string
 */
router.post('/login', async (req, res) => {
    try {
        const { username, password } = req.body;


        // Check if user exists
        // khớp đúng trước; không thấy thì bỏ phân biệt hoa/thường (bàn phím điện thoại tự viết hoa) — services/loginLookup.js
        const user = await findUserForLogin(User, username, (q) => q.populate("position").populate("department"))
        if (!user) {
            req.logger.error(`❌ Không tìm thấy người dùng ${username}`);
            return res.status(404).send({
                status: 'error', message: 'Không tìm thấy người dùng'
            });
        }

        // Check password
        const isMatch = await bcrypt.compare(password, user.password);
        if (!isMatch) {
            // Không ghi mật khẩu gõ sai vào log — thường gần giống mật khẩu thật (2026-12-01)
            req.logger.error(`❌ Mật khẩu không đúng cho ${username}`);
            return res.status(400).send({
                status: 'error', message: 'Mật khẩu không đúng'
            });
        }

        if (user.active === false) {
            req.logger.error(`❌ Tài khoàn ${username} không hoạt động vui lòng chờ hoặc liên hệ admin để giải quyết.`);
            return res.status(403).send({
                status: 'error', message: 'Tài khoàn không hoạt động vui lòng chờ hoặc liên hệ admin để giải quyết.'
            });
        }

        // Create token
        const token = jwt.sign(
            { userId: user._id },
            process.env.JWT_SECRET,
            { expiresIn: '7d' }
        );
        req.logger.info(`🔥 Login thành công user ${user.username}`);
        res.json({
            success: true,
            data: {
                token,
                user: {
                    _id: user._id,
                    username: user.username,
                    email: user.email,
                    fullName: user.fullName,
                    salaryCode: user.salaryCode,
                    phone: user.phone,
                    department: user.department,
                    role: user.role,
                    // 2026-12-01: web cho nhân viên vào khi đã tick "Phần mềm Thống kê" (xem Login.tsx)
                    thongKeAccess: user.thongKeAccess === true
                }
            }
        });
    } catch (error) {
        req.logger.error("❌ Đăng nhập thất bại", error);
        res.status(500).send({ status: 'error', message: error.message, stack: error.stack })

    }
});

/**
 * Đăng nhập một lần từ Portal: đổi mã dùng một lần (`?code=` Portal gắn vào URL khi mở phần mềm) lấy phiên Điều phối.
 * Public (chưa có phiên). Chi tiết luồng và biến môi trường: services/portalSso.js.
 * Chỉ đăng nhập được tài khoản Điều phối ĐÃ CÓ cùng `username` với tài khoản Portal — không tự tạo tài khoản.
 */
router.post('/portal/exchange-code', async (req, res) => {
    try {
        if (!portalSso.isEnabled()) {
            return res.status(503).send({ status: 'error', message: 'Đăng nhập qua Portal chưa được bật trên hệ thống này' });
        }
        const claims = await portalSso.exchangeCode(req.body && req.body.code);
        const user = await User.findOne({
            username: { $regex: `^${escapeRegex(String(claims.username))}$`, $options: 'i' },
        }).populate('position').populate('department');
        if (!user) {
            req.logger.error(`❌ SSO Portal: tài khoản Portal "${claims.username}" chưa có tài khoản Điều phối cùng tên đăng nhập`);
            return res.status(403).send({
                status: 'error',
                message: `Tài khoản Portal "${claims.username}" chưa có tài khoản tương ứng trong Điều phối. Vui lòng liên hệ quản trị viên.`,
            });
        }
        if (user.active === false) {
            return res.status(403).send({ status: 'error', message: 'Tài khoản không hoạt động, vui lòng liên hệ quản trị viên.' });
        }
        const token = jwt.sign({ userId: user._id }, process.env.JWT_SECRET, { expiresIn: '7d' });
        req.logger.info(`🔥 SSO Portal thành công user ${user.username}`);
        res.json({
            success: true,
            data: {
                token,
                user: {
                    _id: user._id,
                    username: user.username,
                    email: user.email,
                    fullName: user.fullName,
                    salaryCode: user.salaryCode,
                    phone: user.phone,
                    department: user.department,
                    role: user.role,
                    thongKeAccess: user.thongKeAccess === true,
                },
            },
        });
    } catch (error) {
        if (error instanceof portalSso.PortalSsoError) {
            req.logger.error(`❌ SSO Portal thất bại: ${error.message}`);
            return res.status(error.status).send({ status: 'error', message: error.message });
        }
        req.logger.error('❌ SSO Portal lỗi', error);
        res.status(500).send({ status: 'error', message: error.message });
    }
});

/**
 * @swagger
 * /api/auth/forgot-password:
 *   post:
 *     summary: Request password reset
 *     tags: [Auth]
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required:
 *               - email
 *             properties:
 *               email:
 *                 type: string
 */
router.post('/forgot-password', async (req, res, next) => {
    try {
        const user = await User.findOne({ email: req.body.email });
        if (!user) {
            return res.status(404).send({ status: 'error', message: 'There is no user with that email address' });
        }

        // Generate random reset token
        const resetToken = user.createPasswordResetToken();
        await user.save({ validateBeforeSave: false });

        // Send reset email
        await sendPasswordResetEmail(user, resetToken);

        res.status(200).json({
            status: 'success',
            message: 'Token sent to email!'
        });
    } catch (err) {
        res.status(500).send({ status: 'error', message: err.message, stack: err.stack })
    }
});

/**
 * @swagger
 * /api/auth/reset-password/{token}:
 *   patch:
 *     summary: Reset password
 *     tags: [Auth]
 *     parameters:
 *       - in: path
 *         name: token
 *         required: true
 *         schema:
 *           type: string
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required:
 *               - password
 *               - passwordConfirm
 *             properties:
 *               password:
 *                 type: string
 *               passwordConfirm:
 *                 type: string
 */
router.patch('/reset-password/:token', async (req, res, next) => {
    try {
        const user = await User.findOne({
            passwordResetToken: req.params.token,
            passwordResetExpires: { $gt: Date.now() }
        });

        if (!user) {
            return res.status(400).send({ status: 'error', message: 'Token is invalid or has expired' });
        }

        user.password = req.body.password;
        user.passwordConfirm = req.body.passwordConfirm;
        user.passwordResetToken = undefined;
        user.passwordResetExpires = undefined;
        await user.save();

        // Generate new JWT token
        const token = jwt.sign({ id: user._id }, process.env.JWT_SECRET, {
            expiresIn: process.env.JWT_EXPIRES_IN
        });

        res.status(200).json({
            status: 'success',
            token
        });
    } catch (err) {
        next(err);
    }
});

/**
 * @swagger
 * /api/auth/me:
 *   get:
 *     summary: Get current user profile
 *     tags: [Auth]
 *     security:
 *       - bearerAuth: []
 */
/**
 * Cấp token cho khung Thống kê nhúng (đăng nhập một lần) — xem services/tkToken.js.
 * Chỉ admin/manager/dispatcher; employee không được vào Thống kê.
 */
router.get("/tk-token", verifyToken, async (req, res) => {
    try {
        const { canAccessThongKe, signTkToken } = require("../services/tkToken");
        // verifyToken chỉ populate phòng ban nhẹ; tính quyền cần thêm `positionGrants` của phòng ban -> nạp lại ở đây.
        const actor = (await User.findById(req.userId).populate(DEPARTMENT_ACCESS_POPULATE).populate("position")) || req.user;
        // 2026-11-30 (chủ dự án: "ở phần nhân viên, tôi active tài khoản nào thì tài khoản đó mới vào được PM thống kê"):
        // tài khoản Tạm dừng không được cấp quyền vào Thống kê — kể cả khi phiên Điều phối cũ vẫn còn hạn.
        if (actor && actor.active === false) {
            return res.status(403).send({ status: "error", message: "Tài khoản đang Tạm dừng — không được dùng phần mềm Thống kê. Liên hệ quản trị." });
        }
        // Nút tắt/bật "Dùng Thống kê" ở danh mục Cán bộ nhân viên (mặc định tắt; admin luôn được)
        if (actor && actor.role !== "admin" && actor.thongKeAccess !== true) {
            return res.status(403).send({ status: "error", message: "Tài khoản chưa được bật quyền dùng phần mềm Thống kê. Liên hệ quản trị." });
        }
        if (!canAccessThongKe(actor)) {
            return res.status(403).send({ status: "error", message: "Tài khoản không có quyền dùng phần mềm Thống kê" });
        }
        const secret = process.env.TK_AUTH_JWT_SECRET;
        if (!secret) {
            return res.status(503).send({ status: "error", message: "Chưa cấu hình liên thông Thống kê (TK_AUTH_JWT_SECRET)" });
        }
        const { token, expiresIn } = signTkToken(actor, secret);
        res.status(200).json({ status: "success", data: { appToken: token, expiresIn } });
    } catch (err) {
        req.logger.error("❌ Lỗi cấp token Thống kê", err);
        res.status(500).send({ status: "error", message: err.message });
    }
});

router.get('/me', verifyToken, async (req, res, next) => {
    try {
        const user = await User.findById(req.userId).populate(DEPARTMENT_ACCESS_POPULATE).populate({ path: "position", populate: { path: "officialPosition", select: "code name" } })
        req.logger.info(`🔥 Load dữ liệu  người dùng thành công ${user.username}`);
        res.status(200).json({
            status: 'success',
            data: {
                user: {
                    _id: user._id,
                    username: user.username,
                    email: user.email,
                    fullName: user.fullName,
                    salaryCode: user.salaryCode,
                    position: user.position,
                    // Chức vụ ăn theo Chức danh (danh mục Chức danh)
                    officialPosition: user.position?.officialPosition || null,
                    department: user.department,
                    role: user.role,
                    signature: user.signature,
                    avatar: user.avatar,
                    // quyền mới theo Phòng ban -> Chức vụ -> Cán bộ (mode: full|custom|legacy), xem services/permissions.js
                    ...permissionsForClient(user),
                    customPermissions: user.customPermissions === true
                }
            }
        });
    } catch (err) {
        req.logger.error("❌ Lỗi khi load dữ liệu người dùng", err);
        res.status(500).send({ status: 'error', message: err.message, stack: err.stack })
    }
});

module.exports = router; 
