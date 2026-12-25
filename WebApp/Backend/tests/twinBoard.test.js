// Màn Digital Twin: gộp thiết bị + lệnh + báo chuyến + báo cáo ca của một ngày. Thuần, không cần DB.
const { buildTwin, groupOfTypeName, fuelUsedOf } = require('../services/twinBoard');

const OID = (c) => String(c).repeat(24).slice(0, 24);
const dev = (c, extra = {}) => ({ _id: OID(c), code: `D${c}`, vehicleNumber: `14C-${c}`, name: 'Ô tô', status: 'in_use', group: 'truck', department: { code: 'PXVT1', name: 'Vận tải 1' }, ...extra });

describe('groupOfTypeName', () => {
    test('nhận 4 nhóm theo tên loại thiết bị, bỏ loại khác', () => {
        expect(groupOfTypeName('Vận tải')).toBe('truck');
        expect(groupOfTypeName('Xe vận tải')).toBe('truck');
        expect(groupOfTypeName('Máy xúc')).toBe('excavator');
        expect(groupOfTypeName('Máy khoan')).toBe('drill');
        expect(groupOfTypeName('Máy gạt')).toBe('dozer');
        expect(groupOfTypeName('Máy ủi')).toBe('dozer');
        expect(groupOfTypeName('Xe cẩu')).toBe('');
        expect(groupOfTypeName(undefined)).toBe('');
    });
});

describe('fuelUsedOf', () => {
    test('tồn đầu + nhận − tồn cuối; chưa có tồn cuối thì chưa biết', () => {
        expect(fuelUsedOf({ fuelRemain: 100, fuelReceived: 50, fuelRemainEnd: 30 })).toBe(120);
        expect(fuelUsedOf({ fuelRemain: 100, fuelRemainEnd: 100 })).toBe(0);
        expect(fuelUsedOf({ fuelRemain: 100, fuelReceived: 50 })).toBeNull();
        expect(fuelUsedOf({ fuelRemain: 10, fuelRemainEnd: 40 })).toBe(0); // không âm
        expect(fuelUsedOf(null)).toBeNull();
    });
});

describe('buildTwin', () => {
    const devices = [dev('1'), dev('2', { status: 'available' }), dev('3', { group: 'excavator', vehicleNumber: '', code: 'MX01' }), dev('4', { group: '' })];

    test('lấy biển số, trạng thái thiết bị, trạng thái lệnh cao nhất, bỏ thiết bị ngoài 4 nhóm', () => {
        const orders = [
            { _id: OID('a'), status: 'completed', device: [OID('1')], excavator: [] },
            { _id: OID('b'), status: 'in_progress', device: [OID('1')], excavator: [{ device: OID('3'), status: true }] },
        ];
        const { devices: rows, counts } = buildTwin({ devices, orders });
        expect(rows.map((r) => r.code)).toEqual(['D1', 'D2', 'MX01']); // xếp theo mã
        const r1 = rows.find((r) => r.id === OID('1'));
        expect(r1).toMatchObject({ vehicleNumber: '14C-1', deviceStatus: 'in_use', orderStatus: 'in_progress', group: 'truck' });
        expect(rows.find((r) => r.id === OID('2')).orderStatus).toBeNull();
        expect(rows.find((r) => r.id === OID('3')).orderStatus).toBe('in_progress'); // máy xúc ghi trong lệnh
        expect(counts).toEqual({ truck: 2, excavator: 1 });
    });

    test('sản lượng cộng theo xe và theo máy xúc, chỉ tính báo chuyến của lệnh trong ngày', () => {
        const orders = [{ _id: OID('a'), status: 'in_progress', device: [OID('1')], excavator: [{ device: OID('3') }] }];
        const reports = [
            { orderId: OID('a'), device: OID('1'), excavator: OID('3'), quantity: 3, totalCubicMeter: 30.5, totalTon: 10 },
            { orderId: OID('a'), device: OID('1'), excavator: OID('3'), quantity: 2, totalCubicMeter: 20, totalTon: 5.25 },
            { orderId: OID('z'), device: OID('1'), excavator: OID('3'), quantity: 9, totalCubicMeter: 999, totalTon: 999 }, // lệnh ngoài ngày
        ];
        const { devices: rows } = buildTwin({ devices, orders, reports });
        expect(rows.find((r) => r.id === OID('1'))).toMatchObject({ trips: 5, cubicMeter: 50.5, ton: 15.25 });
        expect(rows.find((r) => r.id === OID('3'))).toMatchObject({ trips: 5, cubicMeter: 50.5, ton: 15.25 });
        expect(rows.find((r) => r.id === OID('2'))).toMatchObject({ trips: 0, cubicMeter: 0, ton: 0, fuelUsed: null });
    });

    test('nhiên liệu cộng các ca trong ngày; ca chưa nhập tồn cuối không tính; không có báo cáo ca → null', () => {
        const orders = [{ _id: OID('a'), status: 'completed', device: [OID('1'), OID('2')] }, { _id: OID('b'), status: 'completed', device: [OID('1')] }];
        const shiftReports = [
            { orderId: OID('a'), vehicleSummaries: [{ vehicle: OID('1'), fuelRemain: 100, fuelReceived: 0, fuelRemainEnd: 60 }, { vehicle: OID('2'), fuelRemain: 50 }] },
            { orderId: OID('b'), vehicleSummaries: [{ vehicle: OID('1'), fuelRemain: 60, fuelReceived: 40, fuelRemainEnd: 70 }] },
            { orderId: OID('z'), vehicleSummaries: [{ vehicle: OID('1'), fuelRemain: 500, fuelRemainEnd: 0 }] }, // ngoài ngày
        ];
        const { devices: rows } = buildTwin({ devices, orders, shiftReports });
        expect(rows.find((r) => r.id === OID('1')).fuelUsed).toBe(70); // 40 + 30
        expect(rows.find((r) => r.id === OID('2')).fuelUsed).toBeNull();
        expect(rows.find((r) => r.id === OID('3')).fuelUsed).toBeNull();
    });

    test('đầu vào rỗng không lỗi', () => {
        expect(buildTwin()).toEqual({ devices: [], counts: {} });
    });
});

describe('buildTwin: xe được máy xúc nào phục vụ', () => {
    const devs = [dev('1'), dev('2'), dev('3', { group: 'excavator', code: 'MX01' }), dev('4', { group: 'excavator', code: 'MX02' })];

    test('xe lấy máy xúc của lệnh có mức ưu tiên cao nhất; máy xúc tắt trong lệnh không tính; chỉ xe tải có excavatorId', () => {
        const orders = [
            { _id: OID('a'), status: 'completed', device: [OID('1')], excavator: [{ device: OID('4'), status: true }] },
            { _id: OID('b'), status: 'in_progress', device: [OID('1'), OID('2')], excavator: [{ device: OID('3'), status: true }] },
            { _id: OID('c'), status: 'in_progress', device: [OID('2')], excavator: [{ device: OID('4'), status: false }] }, // máy tắt → bỏ
        ];
        const { devices: rows } = buildTwin({ devices: devs, orders });
        const by = (c) => rows.find((r) => r.id === OID(c));
        expect(by('1').excavatorId).toBe(OID('3'));
        expect(by('2').excavatorId).toBe(OID('3'));
        expect(by('3').excavatorId).toBeNull(); // máy xúc không có "máy xúc phục vụ"
        expect(buildTwin({ devices: devs, orders: [] }).devices.every((r) => r.excavatorId === null)).toBe(true);
    });
});
