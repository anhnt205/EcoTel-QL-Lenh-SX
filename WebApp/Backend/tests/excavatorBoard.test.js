// Bảng điều hành theo máy xúc: dựng từ LỆNH (xe + máy xúc + điểm đổ) và BÁO CHUYẾN (chuyến, m³, tấn). Thuần, không cần DB.
const { buildExcavatorBoard, buildActiveFleet } = require('../services/excavatorBoard');

const OID = (c) => String(c).repeat(24).slice(0, 24);
const devices = {
    [OID('a')]: { code: 'V6', name: 'Máy xúc', model: 'Volvo', department: { _id: OID('d1'), code: 'STTT', name: 'Sàng tuyển' } },
    [OID('b')]: { code: 'HT6', name: 'Máy xúc', model: 'Hitachi', department: { _id: OID('d2'), code: 'CTKT1', name: 'Khai thác 1' } },
    [OID('1')]: { code: '00912', vehicleNumber: '14HC 009.12', model: 'CAT 773E', name: 'Ô tô', department: { code: 'PXVT6', name: 'Vận tải 6' } },
    [OID('2')]: { code: '00108', model: '', name: 'Ô tô', department: { code: 'PXVT4', name: 'Vận tải 4' } },
    [OID('3')]: { code: '00200', model: 'HD785', name: 'Ô tô', department: { code: 'PXVT9', name: 'Vận tải 9' } },
};
const locations = { [OID('l1')]: 'Sàng 2A', [OID('l2')]: 'Bãi thải Tây' };
const exa = (id, status = true) => ({ device: OID(id), status });

describe('buildExcavatorBoard', () => {
    test('mỗi máy xúc gom các xe từ lệnh; trạng thái xe lấy mức ưu tiên cao nhất; điểm đổ gộp từ lệnh', () => {
        const orders = [
            { _id: OID('o1'), status: 'completed', device: [OID('1')], excavator: [exa('a')], location: [OID('l1')] },
            { _id: OID('o2'), status: 'in_progress', device: [OID('1')], excavator: [exa('a')], location: [OID('l1')] }, // cùng xe, lệnh thứ 2 đang chạy
            { _id: OID('o3'), status: 'pending', device: [OID('2')], excavator: [exa('a'), exa('b')], location: [OID('l2')] }, // xe phục vụ 2 máy xúc
        ];
        const { excavators, totals } = buildExcavatorBoard({ orders, reports: [], devices, locations });
        const v6 = excavators.find((e) => e.code === 'V6');
        expect(v6.vehicleCount).toBe(2);
        expect(v6.vehicles.map((v) => [v.code, v.status])).toEqual([['00912', 'in_progress'], ['00108', 'pending']]);
        expect(v6.activeCount).toBe(1);
        expect(v6.locations.sort()).toEqual(['Bãi thải Tây', 'Sàng 2A']);
        expect(v6.department).toEqual({ code: 'STTT', name: 'Sàng tuyển' });
        expect(v6.vehicles[0]).toMatchObject({ vehicleNumber: '14HC 009.12', model: 'CAT 773E', department: { code: 'PXVT6', name: 'Vận tải 6' } });
        expect(excavators.find((e) => e.code === 'HT6').vehicleCount).toBe(1);
        expect(totals).toMatchObject({ excavators: 2, vehicles: 2 }); // xe 00108 phục vụ 2 máy xúc nhưng chỉ đếm 1 lần
    });

    test('máy xúc bị tắt trong lệnh (status=false) không tính; lệnh không có máy xúc bị bỏ qua', () => {
        const orders = [
            { _id: OID('o1'), status: 'in_progress', device: [OID('1')], excavator: [exa('a', false)], location: [] },
            { _id: OID('o2'), status: 'in_progress', device: [OID('2')], excavator: [], location: [] },
        ];
        expect(buildExcavatorBoard({ orders, devices, locations }).excavators).toEqual([]);
    });

    test('sản lượng cộng từ báo chuyến theo máy xúc ghi trên chuyến và theo từng xe; chuyến của lệnh khác ngày bị bỏ', () => {
        const orders = [{ _id: OID('o1'), status: 'in_progress', device: [OID('1'), OID('3')], excavator: [exa('a')], location: [OID('l1')] }];
        const reports = [
            { orderId: OID('o1'), device: OID('1'), excavator: OID('a'), quantity: 2, totalCubicMeter: 74.5, totalTon: 0, toLocation: OID('l1') },
            { orderId: OID('o1'), device: OID('1'), excavator: OID('a'), quantity: 1, totalCubicMeter: 37, totalTon: 10 },
            { orderId: OID('o1'), device: OID('3'), excavator: OID('a'), quantity: 4, totalCubicMeter: 100, totalTon: 0 },
            { orderId: OID('xx'), device: OID('1'), excavator: OID('a'), quantity: 99, totalCubicMeter: 9999 }, // lệnh không thuộc ngày
            { orderId: OID('o1'), device: OID('1'), quantity: 5, totalCubicMeter: 500 }, // chuyến không ghi máy xúc: không gán được
        ];
        const { excavators, totals } = buildExcavatorBoard({ orders, reports, devices, locations });
        const v6 = excavators[0];
        expect(v6).toMatchObject({ code: 'V6', trips: 7, cubicMeter: 211.5, ton: 10 });
        expect(v6.vehicles.find((v) => v.code === '00912')).toMatchObject({ trips: 3, cubicMeter: 111.5, ton: 10 });
        expect(v6.vehicles.find((v) => v.code === '00200')).toMatchObject({ trips: 4, cubicMeter: 100 });
        expect(totals).toMatchObject({ excavators: 1, vehicles: 2, trips: 7, cubicMeter: 211.5, ton: 10 });
    });

    test('máy xúc chỉ có trên báo chuyến (lệnh không ghi) vẫn hiện; xe thiếu dữ liệu hiện mã "—" thay vì lỗi', () => {
        const orders = [{ _id: OID('o1'), status: 'in_progress', device: [OID('9')], excavator: [exa('b')], location: [] }];
        const reports = [{ orderId: OID('o1'), device: OID('9'), excavator: OID('a'), quantity: 1, totalCubicMeter: 10 }];
        const { excavators } = buildExcavatorBoard({ orders, reports, devices, locations });
        expect(excavators.map((e) => e.code).sort()).toEqual(['HT6', 'V6']);
        expect(excavators.find((e) => e.code === 'HT6').vehicles[0].code).toBe('—');
    });

    test('sắp xếp: nhiều xe nhất trước, rồi sản lượng; lọc theo đơn vị của máy xúc', () => {
        const orders = [
            { _id: OID('o1'), status: 'in_progress', device: [OID('1')], excavator: [exa('a')], location: [] },
            { _id: OID('o2'), status: 'in_progress', device: [OID('1'), OID('2'), OID('3')], excavator: [exa('b')], location: [] },
        ];
        const all = buildExcavatorBoard({ orders, devices, locations }).excavators;
        expect(all.map((e) => e.code)).toEqual(['HT6', 'V6']);
        expect(buildExcavatorBoard({ orders, devices, locations, department: OID('d1') }).excavators.map((e) => e.code)).toEqual(['V6']);
    });

    test('sản lượng tách Đất / Than theo vật liệu của chuyến; vật liệu lạ hoặc thiếu chỉ vào tổng; điểm xúc lấy từ chuyến', () => {
        const orders = [{ _id: OID('o1'), status: 'in_progress', device: [OID('1'), OID('3')], excavator: [exa('a')], location: [] }];
        const materials = { [OID('m1')]: 'land', [OID('m2')]: 'coal', [OID('m3')]: 'other' };
        const reports = [
            { orderId: OID('o1'), device: OID('1'), excavator: OID('a'), material: OID('m1'), quantity: 3, totalCubicMeter: 111, totalTon: 0, fromLocation: OID('l1') },
            { orderId: OID('o1'), device: OID('1'), excavator: OID('a'), material: OID('m2'), quantity: 1, totalCubicMeter: 37, totalTon: 40 },
            { orderId: OID('o1'), device: OID('3'), excavator: OID('a'), material: OID('m2'), quantity: 2, totalCubicMeter: 80, totalTon: 85 },
            { orderId: OID('o1'), device: OID('3'), excavator: OID('a'), material: OID('m3'), quantity: 1, totalCubicMeter: 10, totalTon: 0 },
            { orderId: OID('o1'), device: OID('3'), excavator: OID('a'), quantity: 1, totalCubicMeter: 5, totalTon: 0 },
        ];
        const { excavators, totals } = buildExcavatorBoard({ orders, reports, devices, locations, materials });
        const v6 = excavators[0];
        expect(v6).toMatchObject({ trips: 8, cubicMeter: 243, ton: 125, fromLocations: ['Sàng 2A'] });
        expect(v6.land).toEqual({ trips: 3, cubicMeter: 111, ton: 0 });
        expect(v6.coal).toEqual({ trips: 3, cubicMeter: 117, ton: 125 });
        expect(v6.vehicles.find((v) => v.code === '00912')).toMatchObject({ land: { trips: 3, cubicMeter: 111, ton: 0 }, coal: { trips: 1, cubicMeter: 37, ton: 40 } });
        expect(totals.land.cubicMeter).toBe(111);
        expect(totals.coal.ton).toBe(125);
    });

    test('đầu vào rỗng / Map thay cho object / id là đối tượng populate đều không lỗi', () => {
        const zero = { trips: 0, cubicMeter: 0, ton: 0 };
        expect(buildExcavatorBoard()).toEqual({ excavators: [], totals: { excavators: 0, vehicles: 0, trips: 0, cubicMeter: 0, ton: 0, land: zero, coal: zero } });
        const m = new Map(Object.entries(devices));
        const orders = [{ _id: OID('o1'), status: 'in_progress', device: [{ _id: OID('1') }], excavator: [{ device: { _id: OID('a') } }], location: [] }];
        expect(buildExcavatorBoard({ orders, devices: m, locations: new Map() }).excavators[0].code).toBe('V6');
    });

    test('máy xúc trong danh sách (roster) hiện cả khi hôm nay chưa có lệnh: 0 xe, chưa chạy; máy tự làm việc thì selfActive', () => {
        const ck = { [OID('c')]: { code: 'H6', name: 'Máy xúc', model: 'Komatsu', department: { code: 'CKCĐ', name: 'Cơ khí Cầu đường' } }, [OID('e')]: { code: 'C3', name: 'Máy xúc', model: '', department: { code: 'CKCĐ', name: 'Cơ khí Cầu đường' } } };
        const orders = [{ _id: OID('o1'), status: 'in_progress', device: [OID('1')], excavator: [exa('a')], location: [] }];
        const { excavators, totals } = buildExcavatorBoard({ orders, devices: { ...devices, ...ck }, locations, roster: [OID('a'), OID('c'), OID('e')], working: new Set([OID('c')]) });
        const h6 = excavators.find((e) => e.code === 'H6');
        expect(h6).toMatchObject({ vehicleCount: 0, activeCount: 0, trips: 0, cubicMeter: 0, selfActive: true, department: { code: 'CKCĐ', name: 'Cơ khí Cầu đường' } });
        expect(excavators.find((e) => e.code === 'C3')).toMatchObject({ vehicleCount: 0, selfActive: false });
        expect(excavators.find((e) => e.code === 'V6')).toMatchObject({ vehicleCount: 1, selfActive: false }); // máy có lệnh không bị nhân đôi
        expect(excavators).toHaveLength(3);
        expect(excavators[0].code).toBe('V6'); // máy có xe xếp trước máy chưa có lệnh
        expect(totals.excavators).toBe(3);
        expect(totals.vehicles).toBe(1);
    });

    test('lọc theo đơn vị cũng áp dụng cho máy trong roster', () => {
        const ck = { [OID('c')]: { code: 'H6', name: 'Máy xúc', model: '', department: { _id: OID('d9'), code: 'CKCĐ', name: 'Cơ khí Cầu đường' } } };
        const { excavators } = buildExcavatorBoard({ devices: { ...devices, ...ck }, roster: [OID('a'), OID('c')], department: OID('d9') });
        expect(excavators.map((e) => e.code)).toEqual(['H6']);
    });
});

describe('buildActiveFleet — tổng xe vận tải đang hoạt động', () => {
    const dev2 = {
        ...devices,
        [OID('4')]: { code: 'XPV1', name: 'Xe phục vụ', model: 'Hino', department: { _id: OID('d9'), code: 'PXVT1', name: 'Vận tải 1' } },
    };
    test('đếm mọi xe đang hoạt động (cả xe không gắn máy xúc), mỗi xe một lần, xếp theo mã', () => {
        const r = buildActiveFleet({ ids: [OID('4'), OID('1'), OID('4'), OID('2')], devices: dev2 });
        expect(r.count).toBe(3);
        expect(r.vehicles.map((v) => v.code)).toEqual(['00108', '00912', 'XPV1']);
        expect(r.vehicles.find((v) => v.code === 'XPV1')).toMatchObject({ model: 'Hino', department: { code: 'PXVT1', name: 'Vận tải 1' } });
        expect(r.vehicles.find((v) => v.code === '00912')).toMatchObject({ vehicleNumber: '14HC 009.12', model: 'CAT 773E' });
    });
    test('lọc theo đơn vị; Map thay object; thiếu thiết bị thì mã "—"; rỗng thì 0', () => {
        expect(buildActiveFleet({ ids: [OID('4'), OID('2')], devices: dev2, department: OID('d9') }).vehicles.map((v) => v.code)).toEqual(['XPV1']);
        expect(buildActiveFleet({ ids: [OID('9')], devices: new Map() }).vehicles[0]).toMatchObject({ code: '—', model: '' });
        expect(buildActiveFleet({})).toEqual({ count: 0, vehicles: [] });
    });
});
