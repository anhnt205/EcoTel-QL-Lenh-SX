// Trạng thái xe/máy theo lệnh (services/deviceStatusSync.js). Lỗi thật 2026-12-06: kết thúc lệnh ca trước trả xe về
// "Chờ" dù xe vẫn đang chạy lệnh ca sau (111/112 xe lệch trên bản thật) -> dashboard không khớp bảng Lệnh sản xuất.
jest.mock('../models/Order', () => ({ find: jest.fn() }));
jest.mock('../models/Device', () => ({ updateOne: jest.fn() }));
const Order = require('../models/Order');
const Device = require('../models/Device');
const {
    hasOtherOpenOrder,
    statusAfterRelease,
    releaseDevice,
    markInUse,
    isOperatingJobType,
    lastDevice,
} = require('../services/deviceStatusSync');

const OID = (c) => String(c).repeat(24).slice(0, 24);
const XE = OID('a');
const XE2 = OID('b');
const order = (id, status, devices, type = 'Vận hành xe') => ({ _id: OID(id), status, device: devices, job: { type } });
const mockOpen = (docs) =>
    Order.find.mockReturnValue({ select: () => ({ populate: () => ({ lean: () => Promise.resolve(docs) }) }) });

afterEach(() => jest.clearAllMocks());

describe('hasOtherOpenOrder (thuần)', () => {
    test('LỖI CŨ: xe còn lệnh khác đang nhận -> vẫn giữ (không về Chờ)', () => {
        const caSau = order('2', 'in_progress', [XE]);
        expect(hasOtherOpenOrder([caSau], XE, [OID('1')])).toBe(true);
    });
    test('chỉ còn chính lệnh đang kết thúc -> không giữ', () => {
        expect(hasOtherOpenOrder([order('1', 'in_progress', [XE])], XE, [OID('1')])).toBe(false);
    });
    test('xe chỉ là phần tử CŨ (không phải cuối) của lệnh khác -> không giữ', () => {
        expect(hasOtherOpenOrder([order('2', 'in_progress', [XE, XE2])], XE, [])).toBe(false);
        expect(hasOtherOpenOrder([order('2', 'in_progress', [XE, XE2])], XE2, [])).toBe(true);
    });
    test('lệnh khác chưa nhận / đã xong / loại công việc "Khác" -> không giữ', () => {
        expect(hasOtherOpenOrder([order('2', 'pending', [XE])], XE)).toBe(false);
        expect(hasOtherOpenOrder([order('2', 'completed', [XE])], XE)).toBe(false);
        expect(hasOtherOpenOrder([order('2', 'in_progress', [XE], 'Khác')], XE)).toBe(false);
    });
    test('device dạng đối tượng populate {_id, code} vẫn so đúng', () => {
        expect(hasOtherOpenOrder([order('2', 'in_progress', [{ _id: XE, code: 'K15' }])], { _id: XE })).toBe(true);
    });
});

describe('loại công việc + phần tử cuối', () => {
    test('so loại công việc không phân biệt hoa thường', () => {
        expect(isOperatingJobType('VẬN HÀNH XÚC')).toBe(true);
        expect(isOperatingJobType('Khác')).toBe(false);
        expect(isOperatingJobType(undefined)).toBe(false);
    });
    test('lastDevice', () => {
        expect(lastDevice([XE, XE2])).toBe(XE2);
        expect(lastDevice([])).toBeNull();
        expect(lastDevice(undefined)).toBeNull();
    });
});

describe('statusAfterRelease / releaseDevice', () => {
    test('kết thúc lệnh ca trước khi ca sau đã nhận -> xe vẫn in_use', async () => {
        mockOpen([order('1', 'in_progress', [XE]), order('2', 'in_progress', [XE])]);
        expect(await releaseDevice(XE, { excludeOrderIds: [OID('1')] })).toBe('in_use');
        expect(Device.updateOne).toHaveBeenCalledWith({ _id: XE }, { status: 'in_use' });
    });
    test('không còn lệnh nào giữ -> available (như cũ)', async () => {
        mockOpen([order('1', 'in_progress', [XE])]);
        expect(await releaseDevice(XE, { excludeOrderIds: [OID('1')] })).toBe('available');
        expect(Device.updateOne).toHaveBeenCalledWith({ _id: XE }, { status: 'available' });
    });
    test('onlyIfInUse: chỉ đổi khi xe đang in_use (không đè SC;BD / niêm cất)', async () => {
        mockOpen([]);
        await releaseDevice(XE, { onlyIfInUse: true });
        expect(Device.updateOne).toHaveBeenCalledWith({ _id: XE, status: 'in_use' }, { status: 'available' });
    });
    test('lỗi CSDL không ném ra ngoài (không được làm hỏng nhận lệnh / kết thúc lệnh)', async () => {
        Order.find.mockImplementation(() => {
            throw new Error('db down');
        });
        await expect(statusAfterRelease(XE)).resolves.toBe('available');
        Device.updateOne.mockRejectedValueOnce(new Error('write fail'));
        await expect(releaseDevice(XE)).resolves.toBeNull();
        Device.updateOne.mockRejectedValueOnce(new Error('write fail'));
        await expect(markInUse(XE)).resolves.toBeNull();
    });
    test('không có xe -> không làm gì', async () => {
        expect(await releaseDevice(null)).toBeNull();
        expect(await markInUse(undefined)).toBeNull();
        expect(Device.updateOne).not.toHaveBeenCalled();
    });
});
