// Mô phỏng vận chuyển trên ảnh phối cảnh (SIMULATED): xe đỗ kho → tới máy xúc được phân công → chờ (FIFO) → nhận tải → chở tới điểm đổ (1 slot) → đổ → quay lại máy xúc ...
// Chạy HOÀN TOÀN trên polyline của mạng đường trong ảnh (pixel); tốc độ là pixel/giây DEMO, không suy ra km/h thật. Không nối tắt: xe luôn nằm trên tuyến (chỉ lệch làn LANE px sang phải).
// Chu trình lấy theo excavator_id từ layout.json (đi: depot_to_load, chở: load_to_dump, về: dump_to_load, hết ca: load_to_depot).
import { DEMO_ASSIGNMENTS, DEMO_EQUIPMENT, DEMO_PARAMS, DEPOT, DOZER_NODE, DRILL_NODE, DUMP, PCycle, PCYCLES, PRoute, TIER_COLOR, concatRoutes, cycleOf, pedgeById, pnodeById, pointAt, segAt } from './perspModel';
import { TruckState } from '../demoSim';

export type { TruckState };
export { STATE_COLOR, STATE_LABEL } from '../demoSim';

export const STEP = 0.5; // bước mô phỏng cố định (s mô phỏng)
const MAX_STEPS = 40000;
export const LANE = 3.5; // xe chạy sát lề phải: lệch tim đường (px ảnh)
const LANE_BLOCK = 8;
const GAP_LOOK = 90; // tầm nhìn tới xe phía trước (px)
export const MIN_GAP = 20; // giãn cách tối thiểu giữa hai xe cùng làn (px ảnh) — THAM SỐ DEMO
const SLOT_GAP = MIN_GAP + 4;
const ACCEL = 30; // px/s²
const DECEL = 38;
export const SPEED_EMPTY = 12; // px/s (rất chậm, mắt theo dõi được)
export const SPEED_LOADED = 9;
const SPEED_YARD = 6;
export const EXC_OFFSET = 15; // máy xúc đứng lệch về phía trái đường (px) so với điểm xúc
/** Số vị trí đổ tải tại điểm đổ chung — THAM SỐ DEMO. Gói gốc mô tả 1 slot; với 24 xe và 12 máy xúc, 1 slot (30 s/xe) làm gần như mọi xe xếp hàng chờ đổ. Đặt 1 để về đúng gói gốc. */
export const DUMP_BAYS = 6;

export interface PTruck {
    id: string;
    model?: string;
    excId: string | null;
    cycle: PCycle | null;
    state: TruckState;
    route: PRoute | null;
    s: number;
    v: number;
    x: number;
    y: number;
    hx: number;
    hy: number;
    /** hướng nhìn của sprite: -1 = quay sang trái (mặc định của ảnh), 1 = quay sang phải */
    face: 1 | -1;
    slot: { x: number; y: number; hx: number; hy: number };
    waitLeft: number;
    departAt: number;
    load: number; // 0 rỗng … 1 đầy (DEMO)
    stopAt: number | null;
    /** độ dài đoạn dẫn từ ô đỗ tới đầu tuyến (px) — đi chậm trong bãi */
    leadLen: number;
    recall: boolean;
    trips: number;
    /** vị trí đổ đang dùng (0..DUMP_BAYS-1), -1 nếu không */
    bay: number;
}
export interface PExc {
    id: string;
    model?: string;
    tier: string;
    node: string;
    x: number;
    y: number;
    face: 1 | -1;
    truckId: string | null;
    progress: number;
    service: number;
    loads: number;
    assigned: string[];
}
export interface PSim {
    t: number;
    acc: number;
    trucks: PTruck[];
    excs: PExc[];
    dump: { node: string; bays: (string | null)[]; progress: number[]; dumps: number; x: number; y: number };
    drill: { x: number; y: number; phase: number };
    dozer: { x: number; y: number; face: 1 | -1 };
}

const right = (hx: number, hy: number): [number, number] => [-hy, hx];
const left = (hx: number, hy: number): [number, number] => [hy, -hx];

/** Bãi kho: lưới 7 × 4 trên mặt bãi (hình bình hành nghiêng nhẹ theo ảnh), không nằm trên đường. */
export function parkingSlots(n: number): { x: number; y: number; hx: number; hy: number }[] {
    const x0 = 1082;
    const y0 = 187;
    return Array.from({ length: n }, (_, k) => {
        const col = k % 7;
        const row = Math.floor(k / 7);
        return { x: x0 + col * 16.5 + row * 4, y: y0 + row * 10 + col * 1.6, hx: -1, hy: 0 };
    });
}

export function createPerspSim(): PSim {
    const hauls = DEMO_EQUIPMENT.filter((e) => e.type === 'haul_truck');
    const slots = parkingSlots(hauls.length);
    const asg = new Map(DEMO_ASSIGNMENTS.map((a) => [a.truckId, a]));
    const trucks: PTruck[] = hauls.map((e, i) => {
        const a = asg.get(e.id);
        const cyc = a ? cycleOf(a.excavatorId) ?? null : null;
        return {
            id: e.id,
            model: e.model,
            excId: a?.excavatorId ?? null,
            cycle: cyc,
            state: 'PARKED',
            route: null,
            s: 0,
            v: 0,
            x: slots[i].x,
            y: slots[i].y,
            hx: -1,
            hy: 0,
            face: -1,
            slot: slots[i],
            waitLeft: 0,
            departAt: a?.startDelay ?? Infinity,
            load: 0,
            stopAt: null,
            leadLen: 0,
            recall: false,
            trips: 0,
            bay: -1,
        };
    });
    const eqById = new Map(DEMO_EQUIPMENT.map((e) => [e.id, e]));
    const excs: PExc[] = PCYCLES.map((c) => {
        const n = pnodeById.get(c.loadNode)!;
        const k = c.toLoad.x.length;
        // hướng tiến vào điểm xúc → máy xúc đứng bên trái đường, quay mặt ra đường
        const hx0 = n.x - c.toLoad.x[Math.max(0, k - 2)];
        const hy0 = n.y - c.toLoad.y[Math.max(0, k - 2)];
        const l = Math.hypot(hx0, hy0) || 1;
        const [lx, ly] = left(hx0 / l, hy0 / l);
        const x = n.x + lx * EXC_OFFSET;
        const y = n.y + ly * EXC_OFFSET;
        const eq = eqById.get(c.excId);
        return {
            id: c.excId,
            model: eq?.model,
            tier: c.tier,
            node: c.loadNode,
            x,
            y,
            face: n.x >= x ? 1 : -1,
            truckId: null,
            progress: 0,
            service: DEMO_PARAMS.loadingSeconds,
            loads: 0,
            assigned: DEMO_ASSIGNMENTS.filter((a) => a.excavatorId === c.excId).map((a) => a.truckId),
        };
    });
    const dn = pnodeById.get(DUMP)!;
    const dr = pnodeById.get(DRILL_NODE)!;
    const sim: PSim = {
        t: 0,
        acc: 0,
        trucks,
        excs,
        dump: { node: DUMP, bays: Array<string | null>(DUMP_BAYS).fill(null), progress: Array<number>(DUMP_BAYS).fill(0), dumps: 0, x: dn.x, y: dn.y },
        drill: { x: dr.x, y: dr.y, phase: 0 },
        dozer: { x: 0, y: 0, face: -1 },
    };
    updateOthers(sim);
    return sim;
}

/** Máy gạt đi lại trong đoạn ngắn cuối nhánh dẫn tới nó; máy khoan đứng tại điểm khoan (chỉ có nhịp để hoạt ảnh). */
const dozerEdge = [...pedgeById.values()].find((e) => e.from === DOZER_NODE || e.to === DOZER_NODE);
const dozerRoute: PRoute | null = (() => {
    if (!dozerEdge) return null;
    const pts = dozerEdge.to === DOZER_NODE ? dozerEdge.pts : [...dozerEdge.pts].reverse(); // đầu = nút cuối đường cụt
    const x = pts.map((p) => p[0]).reverse();
    const y = pts.map((p) => p[1]).reverse();
    const cum = [0];
    for (let i = 1; i < x.length; i++) cum.push(cum[i - 1] + Math.hypot(x[i] - x[i - 1], y[i] - y[i - 1]));
    return { x, y, cum, total: cum[cum.length - 1], edgeIds: [dozerEdge.id], nodeIds: [] }; // x[0] = nút máy gạt
})();
function updateOthers(sim: PSim) {
    sim.drill.phase = (sim.t / 1.8) % 1;
    if (dozerRoute) {
        const span = Math.min(34, dozerRoute.total * 0.6);
        const k = (Math.sin(sim.t / 9) + 1) / 2;
        const p = pointAt(dozerRoute, k * span);
        sim.dozer = { x: p.x, y: p.y, face: Math.cos(sim.t / 9) * p.hx >= 0 ? 1 : -1 };
    }
}

function setPose(tr: PTruck) {
    if (!tr.route) return;
    const p = pointAt(tr.route, tr.s);
    const [rx, ry] = right(p.hx, p.hy);
    tr.x = p.x + rx * LANE;
    tr.y = p.y + ry * LANE;
    tr.hx = p.hx;
    tr.hy = p.hy;
    if (Math.abs(p.hx) > 0.2) tr.face = p.hx > 0 ? 1 : -1; // chỉ đổi hướng nhìn khi có thành phần ngang đủ lớn (tránh nháy)
}

/** Thêm đoạn dẫn từ ô đỗ tới đầu tuyến (đi trong bãi, không qua mặt đường). */
function withLeadIn(r: PRoute, x: number, y: number): PRoute {
    const d = Math.hypot(r.x[0] - x, r.y[0] - y);
    if (d < 1) return r;
    return { ...r, x: [x, ...r.x], y: [y, ...r.y], cum: [0, ...r.cum.map((c) => c + d)], total: r.total + d };
}

function startRoute(tr: PTruck, r: PRoute, state: TruckState, lead?: { x: number; y: number }) {
    tr.route = lead ? withLeadIn(r, lead.x, lead.y) : r;
    tr.leadLen = tr.route.total - r.total;
    tr.s = 0;
    tr.v = 0;
    tr.stopAt = null;
    tr.state = state;
    setPose(tr);
}

const approachLoad = (st: TruckState) => st === 'TO_LOAD' || st === 'RETURN_EMPTY' || st === 'QUEUED_LOAD';
const approachDump = (st: TruckState) => st === 'HAUL_LOADED' || st === 'QUEUED_DUMP';

function assignQueue(group: PTruck[], free: number) {
    const sorted = [...group].sort((a, b) => a.route!.total - a.s - (b.route!.total - b.s));
    sorted.forEach((tr, k) => {
        const slots = Math.max(0, k + 1 - free); // free = số chỗ nạp/đổ còn trống: các xe đầu hàng đi thẳng vào, xe sau xếp hàng
        tr.stopAt = slots === 0 ? null : Math.max(0, tr.route!.total - slots * SLOT_GAP);
    });
}

/** Xe `o` nằm phía trước xe `a` trên tuyến của `a` (chiếu theo polyline, không theo đường thẳng — đúng ở khúc cua và ngã ba nhập đường): trả khoảng cách dọc tuyến và độ lệch ngang (dương = bên phải tim đường). */
export function aheadOf(a: PTruck, o: PTruck): { arc: number; lat: number } | null {
    const r = a.route;
    if (!r) return null;
    let best = Infinity;
    let bestLat = 0;
    for (let i = segAt(r, a.s); i + 1 < r.x.length && r.cum[i] - a.s <= GAP_LOOK; i++) {
        const ax = r.x[i];
        const ay = r.y[i];
        const dx = r.x[i + 1] - ax;
        const dy = r.y[i + 1] - ay;
        const l2 = dx * dx + dy * dy || 1;
        const t = Math.max(0, Math.min(1, ((o.x - ax) * dx + (o.y - ay) * dy) / l2));
        const len = Math.sqrt(l2);
        const px = o.x - (ax + t * dx);
        const py = o.y - (ay + t * dy);
        const lat = Math.sign(px * -dy + py * dx) * Math.hypot(px, py); // khoảng cách thật tới đoạn, dấu dương = bên phải tim đường
        const arc = r.cum[i] + t * len - a.s;
        if (Math.abs(lat) <= LANE_BLOCK && arc > 0 && arc < best) {
            best = arc;
            bestLat = lat;
        }
    }
    return best > GAP_LOOK || bestLat < -1.8 ? null : { arc: best, lat: bestLat }; // lệch sang làn trái = xe ngược chiều / không cản
}

export function gapLimit(sim: PSim, tr: PTruck): number {
    let allow = Infinity;
    for (const o of sim.trucks) {
        if (o === tr || o.state === 'PARKED' || o.state === 'DUMPING' || o.state === 'LOADING') continue; // xe đang nạp/đổ đứng ở chỗ riêng (hàng chờ lo phần này)
        if (o.hx * tr.hx + o.hy * tr.hy < -0.2) continue; // ngược chiều: làn khác
        const f = aheadOf(tr, o);
        if (!f) continue;
        // hai xe cùng thấy nhau ở phía trước (nhập đường ở ngã ba): xe mã nhỏ đi trước, xe kia nhường — phá thế kẹt chéo
        if (tr.id < o.id && aheadOf(o, tr)) continue;
        allow = Math.min(allow, f.arc - MIN_GAP);
    }
    return allow;
}

function moveTruck(sim: PSim, tr: PTruck, dt: number) {
    const r = tr.route!;
    const stop = Math.min(r.total, tr.stopAt ?? r.total);
    const remain = Math.max(0, stop - tr.s);
    const inYard = tr.s < tr.leadLen ? SPEED_YARD : Infinity; // đoạn dẫn trong bãi kho đi chậm
    const vWant = Math.min(inYard, tr.state === 'HAUL_LOADED' || tr.state === 'QUEUED_DUMP' ? SPEED_LOADED : SPEED_EMPTY);
    const vBrake = Math.sqrt(2 * DECEL * remain);
    const v = Math.min(vWant, vBrake, tr.v + ACCEL * dt);
    let adv = Math.min(v * dt, remain);
    const gap = gapLimit(sim, tr);
    if (gap < adv) adv = Math.max(0, gap);
    tr.s += adv;
    tr.v = adv / dt;
    if (remain - adv < 0.05) tr.s = stop;
    setPose(tr);
}

function enterQueueStates(tr: PTruck) {
    if (tr.stopAt !== null && tr.route && tr.s >= tr.stopAt - 0.6 && tr.v < 0.5 && tr.s < tr.route.total - 0.6) {
        if (approachLoad(tr.state)) tr.state = 'QUEUED_LOAD';
        else if (approachDump(tr.state)) tr.state = 'QUEUED_DUMP';
    }
}

export function stepSim(sim: PSim, dt: number) {
    sim.t += dt;
    const tNow = sim.t;
    const excById = new Map(sim.excs.map((e) => [e.id, e]));

    // 1) xuất phát
    sim.trucks.forEach((tr) => {
        if (tr.state === 'PARKED' && tr.cycle && !tr.recall && tNow >= tr.departAt) startRoute(tr, tr.cycle.toLoad, 'TO_LOAD', { x: tr.slot.x, y: tr.slot.y });
    });

    // 2) hàng chờ (FIFO) tại từng điểm xúc / điểm đổ
    sim.excs.forEach((ex) => assignQueue(sim.trucks.filter((t) => t.route && approachLoad(t.state) && t.excId === ex.id), ex.truckId !== null ? 0 : 1));
    assignQueue(sim.trucks.filter((t) => t.route && approachDump(t.state)), sim.dump.bays.filter((b) => b === null).length);

    // 3) chuyển động và chuyển trạng thái
    sim.trucks.forEach((tr) => {
        if (tr.route && (approachLoad(tr.state) || approachDump(tr.state) || tr.state === 'RETURN_DEPOT')) {
            moveTruck(sim, tr, dt);
            enterQueueStates(tr);
            if (tr.s >= tr.route.total - 0.05) arrive(sim, tr, excById);
        } else if (tr.state === 'LOADING') {
            const ex = excById.get(tr.excId ?? '');
            tr.waitLeft -= dt;
            if (ex) ex.progress = 1 - Math.max(0, tr.waitLeft) / ex.service;
            if (tr.waitLeft <= 0 && ex && tr.cycle) {
                ex.truckId = null;
                ex.progress = 0;
                ex.loads += 1;
                tr.load = 1;
                if (tr.recall) startRoute(tr, tr.cycle.toDepot, 'RETURN_DEPOT');
                else startRoute(tr, tr.cycle.haul, 'HAUL_LOADED');
            }
        } else if (tr.state === 'DUMPING') {
            const d = sim.dump;
            tr.waitLeft -= dt;
            d.progress[tr.bay] = 1 - Math.max(0, tr.waitLeft) / DEMO_PARAMS.dumpingSeconds;
            tr.load = Math.max(0, tr.waitLeft / DEMO_PARAMS.dumpingSeconds);
            if (tr.waitLeft <= 0 && tr.cycle) {
                const exit = BAY_POS[tr.bay]; // rời vị trí đổ: chạy ra tuyến từ chính vị trí đó
                d.bays[tr.bay] = null;
                d.progress[tr.bay] = 0;
                tr.bay = -1;
                d.dumps += 1;
                tr.load = 0;
                tr.trips += 1;
                if (tr.recall) startRoute(tr, concatRoutes(tr.cycle.ret, tr.cycle.toDepot), 'RETURN_DEPOT', exit);
                else startRoute(tr, tr.cycle.ret, 'RETURN_EMPTY', exit);
            }
        }
    });
    updateOthers(sim);
}

function arrive(sim: PSim, tr: PTruck, excById: Map<string, PExc>) {
    if (tr.state === 'RETURN_DEPOT') {
        tr.state = 'PARKED';
        tr.route = null;
        tr.x = tr.slot.x;
        tr.y = tr.slot.y;
        tr.hx = tr.slot.hx;
        tr.hy = tr.slot.hy;
        tr.face = -1;
        tr.v = 0;
        tr.load = 0;
        return;
    }
    if (approachLoad(tr.state)) {
        const ex = excById.get(tr.excId ?? '');
        if (!ex || !tr.cycle) return;
        if (tr.recall) {
            startRoute(tr, tr.cycle.toDepot, 'RETURN_DEPOT'); // hết ca: không nhận tải nữa
            return;
        }
        if (ex.truckId === null) {
            ex.truckId = tr.id;
            tr.state = 'LOADING';
            tr.waitLeft = ex.service;
            tr.v = 0;
            tr.stopAt = null;
        } else {
            tr.s = Math.max(0, tr.route!.total - SLOT_GAP);
            tr.stopAt = tr.s;
            tr.state = 'QUEUED_LOAD';
        }
    } else if (approachDump(tr.state)) {
        const d = sim.dump;
        const b = d.bays.findIndex((o) => o === null);
        if (b >= 0) {
            d.bays[b] = tr.id;
            tr.bay = b;
            tr.x = BAY_POS[b].x;
            tr.y = BAY_POS[b].y;
            tr.hx = dumpDir[0];
            tr.hy = dumpDir[1];
            tr.state = 'DUMPING';
            tr.waitLeft = DEMO_PARAMS.dumpingSeconds;
            tr.v = 0;
            tr.stopAt = null;
        } else {
            tr.s = Math.max(0, tr.route!.total - SLOT_GAP);
            tr.stopAt = tr.s;
            tr.state = 'QUEUED_DUMP';
        }
    }
}

/** Tiến mô phỏng `seconds` giây mô phỏng (bước cố định STEP; phần dư giữ lại cho lần sau). */
export function advanceSim(sim: PSim, seconds: number) {
    sim.acc += seconds;
    let n = 0;
    while (sim.acc >= STEP && n < MAX_STEPS) {
        stepSim(sim, STEP);
        sim.acc -= STEP;
        n++;
    }
    if (n >= MAX_STEPS) sim.acc = 0;
}

/** Hết ca: các xe được phân công về kho — xe đang nạp / đổ xong việc đó rồi về; xe đang chạy tới điểm xúc không nhận tải nữa (về kho từ điểm xúc). */
export function recallToDepot(sim: PSim) {
    sim.trucks.forEach((tr) => {
        if (tr.cycle) tr.recall = true;
    });
}

/** Ca mới: xe đã về kho nhận lệnh trở lại (so le theo startDelay); xe đang về kho sẽ đỗ rồi xuất phát lại. */
export function resumeShift(sim: PSim) {
    sim.trucks.forEach((tr) => {
        if (!tr.cycle) return;
        tr.recall = false;
        const d = (DEMO_ASSIGNMENTS.find((a) => a.truckId === tr.id)?.startDelay ?? 0) / 4;
        if (tr.state === 'PARKED' || tr.state === 'RETURN_DEPOT') tr.departAt = sim.t + d;
    });
}

export const trucksOf = (sim: PSim, excId: string): PTruck[] => sim.trucks.filter((t) => t.excId === excId);

/** Thứ tự phục vụ tại máy xúc: đang nạp = 0, rồi các xe chờ theo thứ tự tới. */
export function serviceOrder(sim: PSim, excId: string): PTruck[] {
    const own = trucksOf(sim, excId);
    const loading = own.filter((t) => t.state === 'LOADING');
    const queued = own.filter((t) => t.route && approachLoad(t.state)).sort((a, b) => a.route!.total - a.s - (b.route!.total - b.s));
    return [...loading, ...queued];
}

export { DEPOT, TIER_COLOR };

/** Hướng tiến vào điểm đổ (từ tuyến chở) và vị trí các vị trí đổ xếp ngang trước điểm đổ. */
const dumpDir: [number, number] = (() => {
    const r = PCYCLES[0].haul;
    const k = r.x.length;
    const dx = r.x[k - 1] - r.x[k - 2];
    const dy = r.y[k - 1] - r.y[k - 2];
    const l = Math.hypot(dx, dy) || 1;
    return [dx / l, dy / l];
})();
export const BAY_POS: { x: number; y: number }[] = (() => {
    const n = pnodeById.get(DUMP)!;
    const [rx, ry] = right(dumpDir[0], dumpDir[1]);
    return Array.from({ length: DUMP_BAYS }, (_, b) => {
        const o = ((b % 3) - 1) * 33; // 3 cột ngang (cách nhau vừa đủ để sprite không đè nhau)
        const back = Math.floor(b / 3) * 24; // hàng sau lùi về phía đường vào
        return { x: n.x + rx * o - dumpDir[0] * back, y: n.y + ry * o - dumpDir[1] * back };
    });
})();
