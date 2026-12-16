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
    openOrderCutoff,
} = require('../services/deviceStatusSync');

const OID = (c) => String(c).repeat(24).slice(0, 24);
const XE = OID('a');
const XE2 = OID('b');
// workingDate mặc định = hôm nay (nằm trong mốc "từ hôm qua")
const order = (id, status, devices, type = 'Vận hành xe') => ({ _id: OID(id), status, device: devices, job: { type }, workingDate: new Date() });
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

describe('lệnh cũ bị bỏ quên không giữ xe (chỉ tính từ hôm qua, giờ VN)', () => {
    test('mốc = 00:00 ngày hôm qua theo giờ Việt Nam', () => {
        // 06/12 01:30 giờ VN = 05/12 18:30Z -> hôm qua (VN) = 05/12
        expect(openOrderCutoff(new Date('2026-12-05T18:30:00Z')).toISOString()).toBe('2026-12-05T00:00:00.000Z');
        // 06/12 08:00 giờ VN = 06/12 01:00Z -> 05/12
        expect(openOrderCutoff(new Date('2026-12-06T01:00:00Z')).toISOString()).toBe('2026-12-05T00:00:00.000Z');
        // 06/12 23:59 giờ VN = 06/12 16:59Z -> 05/12
        expect(openOrderCutoff(new Date('2026-12-06T16:59:00Z')).toISOString()).toBe('2026-12-05T00:00:00.000Z');
    });
    test('lệnh đang nhận cũ hơn mốc -> không giữ; từ mốc trở đi -> giữ', () => {
        const cutoff = new Date('2026-12-05T00:00:00Z');
        const cu = { ...order('2', 'in_progress', [XE]), workingDate: new Date('2025-09-04T00:00:00Z') };
        const homQua = { ...order('3', 'in_progress', [XE]), workingDate: new Date('2026-12-05T00:00:00Z') };
        expect(hasOtherOpenOrder([cu], XE, [], cutoff)).toBe(false);
        expect(hasOtherOpenOrder([homQua], XE, [], cutoff)).toBe(true);
        expect(hasOtherOpenOrder([{ ...homQua, workingDate: undefined }], XE, [], cutoff)).toBe(false);
    });
    test('truy vấn CSDL lọc workingDate >= mốc', async () => {
        mockOpen([]);
        await statusAfterRelease(XE);
        const q = Order.find.mock.calls[0][0];
        expect(q.status).toBe('in_progress');
        expect(q.workingDate.$gte).toBeInstanceOf(Date);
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

describe('máy sửa xong (lệnh "theo xe sửa chữa" kết thúc) — lỗi thật 2026-12-16', () => {
    test('máy vừa nhận lệnh vận hành, lệnh sửa chữa kết thúc -> vẫn in_use, KHÔNG về Chờ', async () => {
        const lenhVanHanh = order('2', 'in_progress', [XE]);
        mockOpen([lenhVanHanh]);
        // order.routes.js: releaseDevice(item.device, { excludeOrderIds: [id lệnh sửa chữa] })
        const st = await releaseDevice(XE, { excludeOrderIds: [OID('9')] });
        expect(st).toBe('in_use');
        expect(Device.updateOne).toHaveBeenCalledWith({ _id: XE }, { status: 'in_use' });
    });
    test('không còn lệnh vận hành nào giữ -> máy sửa xong về available', async () => {
        mockOpen([]);
        expect(await releaseDevice(XE, { excludeOrderIds: [OID('9')] })).toBe('available');
        expect(Device.updateOne).toHaveBeenCalledWith({ _id: XE }, { status: 'available' });
    });
});
