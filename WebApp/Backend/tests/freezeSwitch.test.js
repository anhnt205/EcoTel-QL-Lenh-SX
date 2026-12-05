// Công tắc chốt lệnh (ORDER_FREEZE_ENABLED, mặc định TẮT) + sửa lỗi dữ liệu thiết bị có `material` là chữ tự do.
jest.mock('../models/DeviceModel', () => {
    const find = jest.fn();
    return Object.assign(function DeviceModel() {}, { find });
});
const DeviceModel = require('../models/DeviceModel');
const { isFreezeEnabled } = require('../services/freezeConfig');
const { applyFrozen, applyFrozenAll } = require('../services/orderSnapshot');
const { applyFrozenReport, applyFrozenReportAll } = require('../services/reportSnapshot');
const { resolveDeviceMaterials } = require('../services/orderFreeze');

const OID = (c) => String(c).repeat(24).slice(0, 24);
const leanFind = (docs) => DeviceModel.find.mockReturnValue({ select: () => ({ lean: () => Promise.resolve(docs) }) });

afterEach(() => {
    delete process.env.ORDER_FREEZE_ENABLED;
    jest.clearAllMocks();
});

describe('isFreezeEnabled — mặc định TẮT', () => {
    test('không đặt / rỗng / giá trị lạ -> tắt', () => {
        expect(isFreezeEnabled()).toBe(false);
        for (const v of ['', 'false', '0', 'no', 'off', 'maybe', '  ']) {
            process.env.ORDER_FREEZE_ENABLED = v;
            expect(isFreezeEnabled()).toBe(false);
        }
    });
    test('true / 1 / yes / on (không phân biệt hoa thường) -> bật', () => {
        for (const v of ['true', 'TRUE', '1', 'yes', 'On', ' true ']) {
            process.env.ORDER_FREEZE_ENABLED = v;
            expect(isFreezeEnabled()).toBe(true);
        }
    });
});

describe('công tắc TẮT: dữ liệu trả về NGUYÊN BẢN như trước khi có tính năng chốt lệnh', () => {
    const frozenOrder = { _id: 'o1', status: 'completed', device: { _id: 'd-now', code: 'LIVE' }, frozen: { at: new Date(), source: 'completion', data: { device: { _id: 'd-now', code: 'SNAP' } } } };
    const frozenReport = { _id: 'r1', device: { _id: 'd-now', code: 'LIVE' }, frozen: { at: new Date(), data: { device: { _id: 'd-now', code: 'SNAP' } } } };

    test('lệnh đã có bản chụp vẫn trả đúng đối tượng gốc (cùng tham chiếu, còn nguyên `frozen`)', () => {
        expect(applyFrozen(frozenOrder)).toBe(frozenOrder);
        const list = [frozenOrder];
        expect(applyFrozenAll(list)[0]).toBe(frozenOrder);
        expect(applyFrozen(frozenOrder).device.code).toBe('LIVE');
    });
    test('chuyến đã có bản chụp trả nguyên bản', () => {
        expect(applyFrozenReport(frozenReport)).toBe(frozenReport);
        expect(applyFrozenReportAll([frozenReport])[0]).toBe(frozenReport);
    });
    test('công tắc BẬT: lệnh được phủ bản chụp (có frozenAt, bỏ frozen)', () => {
        process.env.ORDER_FREEZE_ENABLED = 'true';
        const out = applyFrozen(frozenOrder);
        expect(out).not.toBe(frozenOrder);
        expect(out.device.code).toBe('SNAP');
        expect(out.frozenAt).toBeDefined();
        expect(out.frozen).toBeUndefined();
    });
});

describe('resolveDeviceMaterials — thiết bị có material là chữ tự do (dữ liệu thật) không làm hỏng việc chốt', () => {
    test('chuỗi tự do giữ nguyên, mã hợp lệ thành { _id, name }, mã không tồn tại thành null, không đụng phòng ban', async () => {
        leanFind([{ _id: OID('a'), name: 'CAT 777E' }]);
        const dept = { _id: 'dp', code: 'PXVT1', name: 'Phân xưởng 1' };
        const order = {
            device: { code: 'V1', material: 'Hino', department: dept },
            excavator: [{ device: { code: 'E1', material: OID('a') } }, { device: { code: 'E2', material: OID('b') } }],
            shiftReport: { vehicleSummaries: [{ vehicle: { code: 'V2', material: 'CAT 14M ' } }] },
            material: { _id: 'mat', name: 'Than' }, // vật liệu của lệnh (đã populate): không phải thiết bị
        };
        await resolveDeviceMaterials(order);
        expect(order.device.material).toBe('Hino');
        expect(order.shiftReport.vehicleSummaries[0].vehicle.material).toBe('CAT 14M ');
        expect(order.excavator[0].device.material).toEqual({ _id: OID('a'), name: 'CAT 777E' });
        expect(order.excavator[1].device.material).toBeNull();
        expect(order.device.department).toBe(dept);
        expect(order.material).toEqual({ _id: 'mat', name: 'Than' });
        expect(DeviceModel.find).toHaveBeenCalledTimes(1); // một truy vấn cho tất cả
        expect(DeviceModel.find.mock.calls[0][0]).toEqual({ _id: { $in: [OID('a'), OID('b')] } });
    });
    test('chỉ có chuỗi tự do / không có material -> KHÔNG truy vấn CSDL', async () => {
        const docs = [{ device: { code: 'V1', material: 'Fortuner' } }, { device: { code: 'V2' } }, null];
        await resolveDeviceMaterials(docs);
        expect(DeviceModel.find).not.toHaveBeenCalled();
        expect(docs[0].device.material).toBe('Fortuner');
    });
    test('null / mảng rỗng không lỗi; thiết bị lặp lại cùng một đối tượng chỉ xử lý một lần', async () => {
        await expect(resolveDeviceMaterials(null)).resolves.toBeNull();
        await expect(resolveDeviceMaterials([])).resolves.toEqual([]);
        leanFind([{ _id: OID('c'), name: 'HD785' }]);
        const shared = { code: 'S', material: OID('c') };
        const doc = { a: shared, b: [shared] };
        await resolveDeviceMaterials(doc);
        expect(shared.material).toEqual({ _id: OID('c'), name: 'HD785' });
    });
});
