// Mô phỏng vận chuyển của cảnh demo v2 (SIMULATED): xe đỗ kho → tới máy xúc được phân công → chờ (FIFO) → nhận tải → chở tới điểm đổ → chờ (1 slot) → đổ → quay lại máy xúc ...
// Giờ mô phỏng tách khỏi giờ hệ thống: `advanceSim(sim, giây mô phỏng)` do giao diện gọi theo tốc độ đã chọn / tạm dừng.
// Chỉ chạy trên mạng đường của gói (demoGraph); không có đường → NO_ROUTE, đứng yên. Giãn cách tối thiểu giữa xe là THAM SỐ DEMO, không phải thông số an toàn thực tế.
import { DEMO_ASSIGNMENTS, DEMO_CYCLES, DEMO_EQUIPMENT, DEMO_PARAMS, DEMO_WORKPOINTS, DemoCycle, nodeById, roadById } from './demoModel';
import { pointAt, rerouteFrom, Route, route, segAt } from './demoGraph';

export type TruckState = 'PARKED' | 'TO_LOAD' | 'QUEUED_LOAD' | 'LOADING' | 'HAUL_LOADED' | 'QUEUED_DUMP' | 'DUMPING' | 'RETURN_EMPTY' | 'RETURN_DEPOT' | 'NO_ROUTE';

export const STATE_LABEL: Record<TruckState, string> = {
    PARKED: 'Đỗ kho',
    TO_LOAD: 'Đi nhận tải',
    QUEUED_LOAD: 'Chờ nhận tải',
    LOADING: 'Đang nhận tải',
    HAUL_LOADED: 'Chở đi đổ',
    QUEUED_DUMP: 'Chờ đổ tải',
    DUMPING: 'Đang đổ tải',
    RETURN_EMPTY: 'Quay lại máy xúc',
    RETURN_DEPOT: 'Về kho',
    NO_ROUTE: 'Không có đường',
};
export const STATE_COLOR: Record<TruckState, string> = {
    PARKED: '#94a3b8',
    TO_LOAD: '#38bdf8',
    QUEUED_LOAD: '#fbbf24',
    LOADING: '#4ade80',
    HAUL_LOADED: '#f97316',
    QUEUED_DUMP: '#fbbf24',
    DUMPING: '#e879f9',
    RETURN_EMPTY: '#38bdf8',
    RETURN_DEPOT: '#94a3b8',
    NO_ROUTE: '#f87171',
};

export const STEP = 0.5; // bước mô phỏng cố định (s mô phỏng)
const MAX_STEPS = 40000; // chặn treo máy nếu được yêu cầu tiến quá nhiều (giao diện tự giới hạn dt mỗi khung hình)
export const LANE = 6; // xe chạy sát lề phải: lệch tim đường (m) — hai chiều ngược nhau không đè lên nhau
const LANE_BLOCK = 9; // lệch ngang tối đa (m) để coi xe khác là xe phía trước cùng làn
const SLOT_GAP = DEMO_PARAMS.minGap + 3; // khoảng cách giữa các xe trong hàng chờ (m)
const ACCEL = 1.4; // m/s²
const DECEL = 1.8; // m/s²
const YARD_SPEED = 5; // m/s trong bãi kho

export interface TruckSim {
    id: string;
    model?: string;
    excId: string | null; // máy xúc được phân công (null = không nhận lệnh, đỗ kho)
    cycle: DemoCycle | null;
    state: TruckState;
    route: Route | null;
    s: number;
    v: number;
    /** vị trí hiển thị (đã lệch làn) và hướng tiếp tuyến */
    x: number;
    z: number;
    hx: number;
    hz: number;
    /** vị trí/hướng ô đỗ trong kho */
    slot: { x: number; z: number; hx: number; hz: number };
    waitLeft: number; // giây còn lại khi LOADING / DUMPING
    departAt: number;
    load: number; // 0 rỗng … 1 đầy
    stopAt: number | null; // khoảng cách dừng chờ (vị trí trong hàng chờ) trên tuyến hiện tại
    recall: boolean; // lệnh về kho (hết ca)
    trips: number; // số chuyến đã đổ
    retryAt: number;
    /** việc đang chờ có đường (NO_ROUTE): thử lại định kỳ */
    pending: { from: string | null; dest: string; state: TruckState; lead?: { x: number; z: number } } | null;
}
export interface ExcSim {
    id: string;
    model?: string;
    tier: string;
    node: string;
    x: number;
    z: number;
    hx: number;
    hz: number;
    truckId: string | null; // xe đang nạp (khoá cặp máy xúc + xe)
    progress: number; // 0..1 tiến độ nạp xe hiện tại
    service: number;
    loads: number; // số xe đã nạp xong
    assigned: string[]; // xe được phân công
}
export interface DumpSim {
    node: string;
    occupant: string | null;
    progress: number;
    dumps: number;
}
export interface DemoSim {
    t: number;
    acc: number;
    trucks: TruckSim[];
    excs: ExcSim[];
    dumps: DumpSim[];
    disabled: Set<string>;
    drill: { x: number; z: number; phase: number };
    dozer: { x: number; z: number; hx: number; hz: number };
    depot: string;
}

const right = (hx: number, hz: number): [number, number] => [-hz, hx];

/** Ô đỗ trong bãi kho: lưới 7 × 4 phía sau nút kho (ngược chiều tuyến rời kho), không nằm trên đường. */
function parkingSlots(n: number): { x: number; z: number; hx: number; hz: number }[] {
    const yard = nodeById.get(DEMO_PARAMS.depotNode)!;
    const out = route(DEMO_PARAMS.depotNode, 'north') ?? route(DEMO_PARAMS.depotNode, [...nodeById.keys()].find((k) => k !== DEMO_PARAMS.depotNode)!);
    const d = out ? pointAt(out, 5) : { hx: 1, hz: 0 };
    const [rx, rz] = right(d.hx, d.hz);
    return Array.from({ length: n }, (_, k) => {
        const col = k % 7;
        const row = Math.floor(k / 7);
        const back = 32 + col * 30;
        const side = (row - 1.5) * 30 + 40;
        return { x: yard.x - d.hx * back + rx * side, z: yard.z - d.hz * back + rz * side, hx: d.hx, hz: d.hz };
    });
}

export function createDemoSim(): DemoSim {
    const hauls = DEMO_EQUIPMENT.filter((e) => e.type === 'haul_truck');
    const slots = parkingSlots(hauls.length);
    const asg = new Map(DEMO_ASSIGNMENTS.map((a) => [a.truckId, a]));
    const trucks: TruckSim[] = hauls.map((e, i) => {
        const a = asg.get(e.id);
        const cyc = a ? DEMO_CYCLES.find((c) => c.id === a.cycleId) ?? null : null;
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
            z: slots[i].z,
            hx: slots[i].hx,
            hz: slots[i].hz,
            slot: slots[i],
            waitLeft: 0,
            departAt: a?.startDelay ?? Infinity,
            load: 0,
            stopAt: null,
            recall: false,
            trips: 0,
            retryAt: 0,
            pending: null,
        };
    });
    const wp = new Map(DEMO_WORKPOINTS.map((w) => [w.nodeId, w]));
    const excs: ExcSim[] = DEMO_EQUIPMENT.filter((e) => e.type === 'excavator').map((e) => {
        const n = nodeById.get(e.nodeId)!;
        // máy xúc quay về phía đường vào điểm xúc (nơi xe tới)
        const cyc = DEMO_CYCLES.find((c) => c.excavatorId === e.id);
        const lead = cyc?.legs[0]?.nodeIds ?? [];
        const prev = nodeById.get(lead[lead.length - 2] ?? '');
        let hx = 1;
        let hz = 0;
        if (prev) {
            const l = Math.hypot(prev.x - n.x, prev.z - n.z) || 1;
            hx = (prev.x - n.x) / l;
            hz = (prev.z - n.z) / l;
        }
        return {
            id: e.id,
            model: e.model,
            tier: e.tier ?? 'L0',
            node: e.nodeId,
            x: n.x,
            z: n.z,
            hx,
            hz,
            truckId: null,
            progress: 0,
            service: wp.get(e.nodeId)?.serviceSeconds ?? DEMO_PARAMS.loadingSeconds,
            loads: 0,
            assigned: DEMO_ASSIGNMENTS.filter((a) => a.excavatorId === e.id).map((a) => a.truckId),
        };
    });
    const dumpNodes = [...new Set(DEMO_CYCLES.map((c) => c.dumpNode))];
    const drillEq = DEMO_EQUIPMENT.find((e) => e.type === 'drill');
    const drillNode = drillEq ? nodeById.get(drillEq.nodeId) : undefined;
    const sim: DemoSim = {
        t: 0,
        acc: 0,
        trucks,
        excs,
        dumps: dumpNodes.map((node) => ({ node, occupant: null, progress: 0, dumps: 0 })),
        disabled: new Set(),
        drill: { x: drillNode?.x ?? 0, z: drillNode?.z ?? 0, phase: 0 },
        dozer: { x: 0, z: 0, hx: 1, hz: 0 },
        depot: DEMO_PARAMS.depotNode,
    };
    updateOthers(sim);
    return sim;
}

/** Máy khoan đứng yên tại điểm khoan (chỉ có nhịp "khoan" để hoạt ảnh); máy gạt đi lại trong vùng làm việc riêng ngắn cuối nhánh dẫn tới nó. */
const dozerRoute = (() => {
    const eq = DEMO_EQUIPMENT.find((e) => e.type === 'bulldozer');
    if (!eq) return null;
    const road = [...roadById.values()].find((r) => r.from === eq.nodeId || r.to === eq.nodeId);
    if (!road) return null;
    const r = route(eq.nodeId, road.from === eq.nodeId ? road.to : road.from);
    return r;
})();
function updateOthers(sim: DemoSim) {
    sim.drill.phase = (sim.t / 1.8) % 1;
    if (dozerRoute) {
        const span = Math.min(55, dozerRoute.total * 0.4);
        const k = (Math.sin(sim.t / 9) + 1) / 2; // 0..1
        const p = pointAt(dozerRoute, 8 + k * span);
        const dir = Math.cos(sim.t / 9) >= 0 ? 1 : -1; // đang tiến ra hay lùi vào
        sim.dozer = { x: p.x, z: p.z, hx: p.hx * dir, hz: p.hz * dir };
    }
}

function setPose(tr: TruckSim) {
    if (!tr.route) return;
    const p = pointAt(tr.route, tr.s);
    const [rx, rz] = right(p.hx, p.hz);
    tr.x = p.x + rx * LANE;
    tr.z = p.z + rz * LANE;
    tr.hx = p.hx;
    tr.hz = p.hz;
}

/** Thêm đoạn dẫn từ vị trí hiện tại (trong bãi kho) tới đầu tuyến. */
function withLeadIn(r: Route, x: number, z: number): Route {
    const d = Math.hypot(r.x[0] - x, r.z[0] - z);
    if (d < 1) return r;
    const cum = [0, ...r.cum.map((c) => c + d)];
    return { ...r, x: [x, ...r.x], z: [z, ...r.z], cum, total: r.total + d, segRoad: ['YARD', ...r.segRoad], segSpeed: [YARD_SPEED, ...r.segSpeed], nodeS: r.nodeS.map((c) => c + d) };
}

/** Không tìm được đường: xe ĐỨNG YÊN tại chỗ (không dịch chuyển, không nối tắt), thử lại sau vài giây. */
function failRoute(sim: DemoSim, tr: TruckSim, from: string | null, dst: string, state: TruckState, lead?: { x: number; z: number }) {
    tr.state = 'NO_ROUTE';
    tr.stopAt = null;
    tr.v = 0;
    tr.retryAt = sim.t + 5;
    tr.pending = { from, dest: dst, state, lead };
}

function setRoute(sim: DemoSim, tr: TruckSim, from: string, dst: string, state: TruckState, lead?: { x: number; z: number }): boolean {
    const r = route(from, dst, sim.disabled);
    if (!r) {
        tr.route = null;
        failRoute(sim, tr, from, dst, state, lead);
        return false;
    }
    tr.route = lead ? withLeadIn(r, lead.x, lead.z) : r;
    tr.s = 0;
    tr.v = 0;
    tr.stopAt = null;
    tr.pending = null;
    tr.state = state;
    setPose(tr);
    return true;
}

/** Đổi đích khi xe đang chạy dở: giữ tuyến tới nút kế tiếp hợp lệ rồi tìm lại; không có đường thì đứng yên chờ (NO_ROUTE) mà vẫn giữ vị trí. */
function rerouteTruck(sim: DemoSim, tr: TruckSim, dst: string, state: TruckState): boolean {
    if (!tr.route) return false;
    const nr = rerouteFrom(tr.route, tr.s, dst, sim.disabled);
    if (!nr) {
        failRoute(sim, tr, null, dst, state);
        return false;
    }
    tr.route = nr;
    tr.stopAt = null;
    tr.pending = null;
    tr.state = state;
    return true;
}

const dest = (tr: TruckSim): string => tr.route?.nodeIds[tr.route.nodeIds.length - 1] ?? DEMO_PARAMS.depotNode;
const approachLoad = (st: TruckState) => st === 'TO_LOAD' || st === 'RETURN_EMPTY' || st === 'QUEUED_LOAD';
const approachDump = (st: TruckState) => st === 'HAUL_LOADED' || st === 'QUEUED_DUMP';

/** Xếp hàng chờ: các xe cùng đích, gần đích nhất vào trước (FIFO theo thứ tự tới, vì xe không vượt nhau); trả về vị trí dừng của từng xe. */
function assignQueue(group: TruckSim[], busy: boolean) {
    const sorted = [...group].sort((a, b) => (a.route!.total - a.s) - (b.route!.total - b.s));
    sorted.forEach((tr, k) => {
        const slots = k + (busy ? 1 : 0);
        tr.stopAt = slots === 0 ? null : Math.max(0, tr.route!.total - slots * SLOT_GAP);
    });
}

/** Giới hạn tiến lên do xe phía trước cùng làn (cùng chiều, trong nón phía trước, lệch ngang nhỏ). */
function gapLimit(sim: DemoSim, tr: TruckSim): number {
    let allow = Infinity;
    for (const o of sim.trucks) {
        if (o === tr || o.state === 'PARKED' || o.state === 'NO_ROUTE') continue;
        if (o.hx * tr.hx + o.hz * tr.hz < 0.3) continue; // ngược chiều: khác làn
        const dx = o.x - tr.x;
        const dz = o.z - tr.z;
        const ahead = dx * tr.hx + dz * tr.hz;
        if (ahead <= 0 || ahead > 120) continue;
        const lat = Math.abs(-dx * tr.hz + dz * tr.hx);
        if (lat > LANE_BLOCK) continue;
        allow = Math.min(allow, ahead - DEMO_PARAMS.minGap);
    }
    return allow;
}

function moveTruck(sim: DemoSim, tr: TruckSim, dt: number) {
    const r = tr.route!;
    const stop = Math.min(r.total, tr.stopAt ?? r.total);
    const remain = Math.max(0, stop - tr.s);
    const vWant = r.segSpeed[segAt(r, tr.s)] ?? 5;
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

function enterQueueStates(tr: TruckSim) {
    // đã dừng đúng chỗ chờ → trạng thái chờ tương ứng
    if (tr.stopAt !== null && tr.route && tr.s >= tr.stopAt - 0.6 && tr.v < 0.2 && tr.s < tr.route.total - 0.6) {
        if (approachLoad(tr.state)) tr.state = 'QUEUED_LOAD';
        else if (approachDump(tr.state)) tr.state = 'QUEUED_DUMP';
    }
}

export function stepSim(sim: DemoSim, dt: number) {
    sim.t += dt;
    const tNow = sim.t;
    const excById = new Map(sim.excs.map((e) => [e.id, e]));
    const dumpByNode = new Map(sim.dumps.map((d) => [d.node, d]));

    // 1) xuất phát / thử lại đường
    sim.trucks.forEach((tr) => {
        if (tr.state === 'PARKED' && tr.cycle && !tr.recall && tNow >= tr.departAt) {
            setRoute(sim, tr, DEMO_PARAMS.depotNode, tr.cycle.loadingNode, 'TO_LOAD', { x: tr.slot.x, z: tr.slot.z });
        } else if (tr.state === 'NO_ROUTE' && tr.pending && tNow >= tr.retryAt) {
            const p = tr.pending;
            if (p.from !== null) setRoute(sim, tr, p.from, p.dest, p.state, p.lead);
            else rerouteTruck(sim, tr, p.dest, p.state);
            if (tr.state === 'NO_ROUTE') tr.retryAt = tNow + 5;
        }
    });

    // 2) hàng chờ (FIFO) tại từng điểm xúc / điểm đổ
    sim.excs.forEach((ex) => {
        const group = sim.trucks.filter((t) => t.route && approachLoad(t.state) && t.excId === ex.id && dest(t) === ex.node);
        assignQueue(group, ex.truckId !== null);
    });
    sim.dumps.forEach((d) => {
        const group = sim.trucks.filter((t) => t.route && approachDump(t.state) && dest(t) === d.node);
        assignQueue(group, d.occupant !== null);
    });

    // 3) chuyển động và chuyển trạng thái
    sim.trucks.forEach((tr) => {
        const wasMoving = tr.state === 'TO_LOAD' || tr.state === 'QUEUED_LOAD' || tr.state === 'RETURN_EMPTY' || tr.state === 'HAUL_LOADED' || tr.state === 'QUEUED_DUMP' || tr.state === 'RETURN_DEPOT';
        if (wasMoving && tr.route) {
            moveTruck(sim, tr, dt);
            enterQueueStates(tr);
            if (tr.s >= tr.route.total - 0.05) arrive(sim, tr, excById, dumpByNode);
        } else if (tr.state === 'LOADING') {
            const ex = excById.get(tr.excId ?? '');
            tr.waitLeft -= dt;
            if (ex) ex.progress = 1 - Math.max(0, tr.waitLeft) / ex.service;
            if (tr.waitLeft <= 0 && ex && tr.cycle) {
                ex.truckId = null;
                ex.progress = 0;
                ex.loads += 1;
                tr.load = 1;
                if (tr.recall) setRoute(sim, tr, ex.node, DEMO_PARAMS.depotNode, 'RETURN_DEPOT');
                else setRoute(sim, tr, ex.node, tr.cycle.dumpNode, 'HAUL_LOADED');
            }
        } else if (tr.state === 'DUMPING') {
            const d = dumpByNode.get(tr.cycle?.dumpNode ?? '');
            tr.waitLeft -= dt;
            if (d) d.progress = 1 - Math.max(0, tr.waitLeft) / DEMO_PARAMS.dumpingSeconds;
            tr.load = Math.max(0, tr.waitLeft / DEMO_PARAMS.dumpingSeconds);
            if (tr.waitLeft <= 0 && d && tr.cycle) {
                d.occupant = null;
                d.progress = 0;
                d.dumps += 1;
                tr.load = 0;
                tr.trips += 1;
                if (tr.recall) setRoute(sim, tr, d.node, DEMO_PARAMS.depotNode, 'RETURN_DEPOT');
                else setRoute(sim, tr, d.node, tr.cycle.loadingNode, 'RETURN_EMPTY');
            }
        }
    });
    updateOthers(sim);
}

function arrive(sim: DemoSim, tr: TruckSim, excById: Map<string, ExcSim>, dumpByNode: Map<string, DumpSim>) {
    const node = dest(tr);
    if (tr.state === 'RETURN_DEPOT') {
        tr.state = 'PARKED';
        tr.route = null;
        tr.x = tr.slot.x;
        tr.z = tr.slot.z;
        tr.hx = tr.slot.hx;
        tr.hz = tr.slot.hz;
        tr.v = 0;
        tr.load = 0;
        return;
    }
    if (approachLoad(tr.state)) {
        const ex = excById.get(tr.excId ?? '');
        if (!ex || ex.node !== node) return;
        if (ex.truckId === null) {
            ex.truckId = tr.id;
            tr.state = 'LOADING';
            tr.waitLeft = ex.service;
            tr.v = 0;
            tr.stopAt = null;
        } else {
            tr.s = Math.max(0, tr.route!.total - SLOT_GAP); // phòng khi lệch: lùi về chỗ chờ
            tr.stopAt = tr.s;
            tr.state = 'QUEUED_LOAD';
        }
    } else if (approachDump(tr.state)) {
        const d = dumpByNode.get(node);
        if (!d) return;
        if (d.occupant === null) {
            d.occupant = tr.id;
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
export function advanceSim(sim: DemoSim, seconds: number) {
    sim.acc += seconds;
    let n = 0;
    while (sim.acc >= STEP && n < MAX_STEPS) {
        stepSim(sim, STEP);
        sim.acc -= STEP;
        n++;
    }
    if (n >= MAX_STEPS) sim.acc = 0;
}

/** Cấm / mở lại một đoạn đường: xe đang đi qua đoạn đó được tìm lại đường từ nút kế tiếp hợp lệ; không còn đường thì NO_ROUTE. */
export function setRoadDisabled(sim: DemoSim, roadId: string, disabled: boolean) {
    if (disabled) sim.disabled.add(roadId);
    else sim.disabled.delete(roadId);
    sim.trucks.forEach((tr) => {
        if (!tr.route || tr.state === 'PARKED') return;
        if (!disabled) return; // mở lại đường: xe đang chạy giữ tuyến cũ; xe NO_ROUTE tự thử lại
        const ahead = tr.route.traversals.some((t, i) => t.edgeId === roadId && tr.route!.nodeS[i + 1] > tr.s);
        if (ahead) rerouteTruck(sim, tr, dest(tr), tr.state);
    });
}

/** Hết ca / hết lệnh: các xe được phân công về kho (xe đang nạp / đổ xong việc đó rồi về). */
export function recallToDepot(sim: DemoSim) {
    sim.trucks.forEach((tr) => {
        if (!tr.cycle) return;
        tr.recall = true;
        if (tr.state === 'PARKED') return;
        if (tr.route && (approachLoad(tr.state) || approachDump(tr.state) || tr.state === 'HAUL_LOADED' || tr.state === 'RETURN_EMPTY')) {
            rerouteTruck(sim, tr, DEMO_PARAMS.depotNode, 'RETURN_DEPOT');
        }
    });
}

/** Ca mới: các xe đã về kho (hoặc đang về) nhận lệnh trở lại. */
export function resumeShift(sim: DemoSim) {
    sim.trucks.forEach((tr) => {
        if (!tr.cycle) return;
        tr.recall = false;
        if (tr.state === 'PARKED') tr.departAt = sim.t + (DEMO_ASSIGNMENTS.find((a) => a.truckId === tr.id)?.startDelay ?? 0) / 4;
        else if (tr.state === 'RETURN_DEPOT' && tr.route) {
            if (tr.load > 0) rerouteTruck(sim, tr, tr.cycle.dumpNode, 'HAUL_LOADED');
            else rerouteTruck(sim, tr, tr.cycle.loadingNode, 'TO_LOAD');
        }
    });
}

export const trucksOf = (sim: DemoSim, excId: string): TruckSim[] => sim.trucks.filter((t) => t.excId === excId);

/** Thứ tự phục vụ của xe tại máy xúc (đang nạp = 0, rồi các xe chờ theo thứ tự tới) để hiển thị hàng chờ. */
export function serviceOrder(sim: DemoSim, excId: string): TruckSim[] {
    const own = trucksOf(sim, excId);
    const loading = own.filter((t) => t.state === 'LOADING');
    const queued = own.filter((t) => t.route && approachLoad(t.state) && t.route.nodeIds[t.route.nodeIds.length - 1] === sim.excs.find((e) => e.id === excId)?.node).sort((a, b) => a.route!.total - a.s - (b.route!.total - b.s));
    return [...loading, ...queued];
}

