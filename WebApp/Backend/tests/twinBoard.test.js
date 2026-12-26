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

describe('buildTwin: vật liệu và bãi của máy xúc theo lệnh', () => {
    const devs = [dev('1'), dev('3', { group: 'excavator', code: 'MX01' }), dev('4', { group: 'excavator', code: 'MX02' }), dev('5', { group: 'drill', code: 'MK01' })];
    const M = (name) => ({ _id: OID(name[0]), name });

    test('máy xúc lấy vật liệu + bãi của lệnh ưu tiên cao nhất; lệnh cùng mức thì gộp, bỏ trùng; chỉ máy xúc có work', () => {
        const orders = [
            { _id: OID('a'), status: 'completed', device: [], excavator: [{ device: OID('3'), status: true }], material: [M('Đất đá')], location: [M('Bãi cũ')] },
            { _id: OID('b'), status: 'in_progress', device: [OID('1')], excavator: [{ device: OID('3'), status: true }], material: [M('Than'), M('Đất đá')], location: [M('Bãi thải Nam')] },
            { _id: OID('c'), status: 'in_progress', device: [], excavator: [{ device: OID('3'), status: true }], material: [M('Than')], location: [M('Bãi thải Bắc')] },
            { _id: OID('d'), status: 'in_progress', device: [], excavator: [{ device: OID('4'), status: false }], material: [M('Than')], location: [M('X')] }, // máy tắt → bỏ
        ];
        const { devices: rows } = buildTwin({ devices: devs, orders });
        const by = (c) => rows.find((r) => r.id === OID(c));
        expect(by('3').work).toEqual({ status: 'in_progress', materials: ['Than', 'Đất đá'], locations: ['Bãi thải Nam', 'Bãi thải Bắc'], fromLocations: [] });
        expect(by('4').work).toBeNull(); // chưa có lệnh hiệu lực
        expect(by('1').work).toBeNull(); // xe tải không có work
        expect(by('5').work).toBeNull(); // máy khoan cũng không
    });

    test('lệnh chưa chọn vật liệu / bãi, hoặc tham chiếu chưa populate → danh sách rỗng, không lỗi', () => {
        const orders = [{ _id: OID('a'), status: 'pending', device: [], excavator: [{ device: OID('3') }], material: [OID('9')], location: undefined }];
        const { devices: rows } = buildTwin({ devices: devs, orders });
        expect(rows.find((r) => r.id === OID('3')).work).toEqual({ status: 'pending', materials: [], locations: [], fromLocations: [] });
    });

    test('điểm xúc / tầng lấy từ báo chuyến của máy xúc; bãi lấy từ lệnh, lệnh không ghi bãi thì lấy nơi đổ trong báo chuyến', () => {
        const locations = new Map([[OID('x'), 'Tầng +10'], [OID('y'), 'Vỉa 7'], [OID('z'), 'Bãi thải Nam']]);
        const orders = [{ _id: OID('a'), status: 'in_progress', device: [OID('1')], excavator: [{ device: OID('3'), status: true }], material: [M('Than')], location: [] }];
        const reports = [
            { orderId: OID('a'), device: OID('1'), excavator: OID('3'), quantity: 2, fromLocation: OID('x'), toLocation: OID('z') },
            { orderId: OID('a'), device: OID('1'), excavator: OID('3'), quantity: 1, fromLocation: OID('y'), toLocation: OID('z') },
            { orderId: OID('w'), device: OID('1'), excavator: OID('3'), quantity: 9, fromLocation: OID('x'), toLocation: OID('z') }, // lệnh ngoài ngày → bỏ
        ];
        const { devices: rows } = buildTwin({ devices: devs, orders, reports, locations });
        const ex = rows.find((r) => r.id === OID('3'));
        expect(ex.work).toEqual({ status: 'in_progress', materials: ['Than'], locations: ['Bãi thải Nam'], fromLocations: ['Tầng +10', 'Vỉa 7'] });
        expect(ex.trips).toBe(3);
    });

    test('work mang trạng thái lệnh được chọn: chỉ còn lệnh đã hoàn thành → status completed (giao diện không ghi "Đang xúc")', () => {
        const orders = [{ _id: OID('a'), status: 'completed', device: [], excavator: [{ device: OID('3'), status: true }], material: [M('Than')], location: [M('Bãi A')] }];
        const { devices: rows } = buildTwin({ devices: devs, orders });
        expect(rows.find((r) => r.id === OID('3')).work).toEqual({ status: 'completed', materials: ['Than'], locations: ['Bãi A'], fromLocations: [] });
    });
});
