// "Bảng điều hành" theo MÁY XÚC trên Tổng quan: mỗi máy xúc đang xúc cho bao nhiêu xe, xe nào (mã, kiểu, đơn vị), đổ ở
// đâu và sản lượng bao nhiêu — căn cứ theo LỆNH SẢN XUẤT của một ngày.
//
// Nguồn:
//  - quan hệ máy xúc ⇄ xe: lệnh của xe (order.device[] = xe, order.excavator[] = máy xúc đang phục vụ, order.location[] =
//    điểm đổ). Bỏ lệnh đã huỷ ở bước truy vấn; máy xúc bị tắt trong lệnh (excavator.status === false) không tính.
//  - sản lượng: báo chuyến (Report) của các lệnh đó: số chuyến (quantity), m³ (totalCubicMeter), tấn (totalTon) — cộng
//    theo máy xúc ghi trên báo chuyến, và theo từng xe cho danh sách xe.
// Hàm này THUẦN (không truy cập CSDL) để dễ kiểm thử; route nạp dữ liệu rồi gọi vào đây.

// Mức ưu tiên khi một xe có nhiều lệnh trong ngày: hiện trạng "đang chạy" trước
const STATUS_RANK = { in_progress: 4, pending: 3, warning: 2, completed: 1 };

const idOf = (v) => (v && typeof v === "object" && v._id ? String(v._id) : v ? String(v) : "");
const num = (v) => (typeof v === "number" && Number.isFinite(v) ? v : 0);
const round = (v) => Math.round(v * 100) / 100;

/**
 * @param {object} input
 * @param {Array} input.orders   lệnh (lean): { _id, status, device:[id], excavator:[{device,status}], location:[id] }
 * @param {Array} input.reports  báo chuyến (lean): { orderId, device, excavator, material, quantity, totalCubicMeter, totalTon, fromLocation, toLocation }
 * @param {Map|object} [input.materials] id vật liệu -> "land" (Đất) | "coal" (Than); khác/không có thì chỉ vào tổng, không vào đất/than
 * @param {Map|object} input.devices    id -> { code, name, vehicleNumber, model, department:{code,name}, category:{name} }
 * @param {Map|object} input.locations  id -> tên điểm
 * @param {Array} [input.roster]        id các máy xúc cần hiện dù hôm nay chưa có lệnh gắn xe (máy chưa có lệnh hiện 0 xe, chưa chạy)
 * @param {Set|Array} [input.working]   id máy xúc đang tự làm việc trong ngày (nằm ở ô "thiết bị" của lệnh đang chạy, không phục vụ xe nào)
 * @param {string} [input.department]   chỉ giữ máy xúc thuộc đơn vị (id) này
 */
function buildExcavatorBoard({ orders = [], reports = [], devices = {}, locations = {}, materials = {}, roster = [], working = [], department } = {}) {
  const workingSet = working instanceof Set ? working : new Set((working || []).map(String));
  const dev = (id) => (devices instanceof Map ? devices.get(id) : devices[id]) || null;
  const loc = (id) => (locations instanceof Map ? locations.get(id) : locations[id]) || null;
  const kindOf = (id) => (id && (materials instanceof Map ? materials.get(id) : materials[id])) || "";
  const byEx = new Map();

  // Sản lượng tách theo loại vật liệu: Đất (land) / Than (coal); vật liệu khác chỉ nằm trong tổng
  const bucket = () => ({ trips: 0, cubicMeter: 0, ton: 0 });
  const addTo = (b, trips, m3, ton) => {
    b.trips += trips;
    b.cubicMeter += m3;
    b.ton += ton;
  };
  const addKind = (o, kind, trips, m3, ton) => {
    if (kind === "land" || kind === "coal") addTo(o[kind], trips, m3, ton);
  };
  const roundBucket = (b) => ({ trips: b.trips, cubicMeter: round(b.cubicMeter), ton: round(b.ton) });
  const sumBuckets = (list) => list.reduce((s, b) => (addTo(s, b.trips, b.cubicMeter, b.ton), s), bucket());

  const ensureEx = (exId) => {
    if (!byEx.has(exId))
      byEx.set(exId, { id: exId, vehicles: new Map(), locations: new Map(), fromLocations: new Map(), trips: 0, cubicMeter: 0, ton: 0, land: bucket(), coal: bucket() });
    return byEx.get(exId);
  };
  const ensureVeh = (ex, vId) => {
    if (!ex.vehicles.has(vId)) ex.vehicles.set(vId, { id: vId, status: null, trips: 0, cubicMeter: 0, ton: 0, land: bucket(), coal: bucket() });
    return ex.vehicles.get(vId);
  };
  const addLoc = (ex, lId) => {
    const name = lId && loc(lId);
    if (name) ex.locations.set(lId, name);
  };
  const addFrom = (ex, lId) => {
    const name = lId && loc(lId);
    if (name) ex.fromLocations.set(lId, name);
  };

  // 1) Quan hệ máy xúc ⇄ xe theo lệnh
  const orderById = new Map();
  orders.forEach((o) => {
    orderById.set(String(o._id), o);
    const exs = (o.excavator || []).filter((e) => e && e.status !== false).map((e) => idOf(e.device)).filter(Boolean);
    if (exs.length === 0) return;
    exs.forEach((exId) => {
      const ex = ensureEx(exId);
      (o.device || []).map(idOf).filter(Boolean).forEach((vId) => {
        const v = ensureVeh(ex, vId);
        if ((STATUS_RANK[o.status] || 0) > (STATUS_RANK[v.status] || 0)) v.status = o.status;
      });
      (o.location || []).map(idOf).forEach((lId) => addLoc(ex, lId));
    });
  });

  // 2) Sản lượng theo báo chuyến (chỉ của các lệnh trong ngày)
  reports.forEach((r) => {
    if (!orderById.has(String(r.orderId))) return;
    const exId = idOf(r.excavator);
    if (!exId) return;
    const ex = ensureEx(exId);
    const trips = num(r.quantity);
    const m3 = num(r.totalCubicMeter);
    const ton = num(r.totalTon);
    ex.trips += trips;
    ex.cubicMeter += m3;
    ex.ton += ton;
    const kind = kindOf(idOf(r.material));
    addKind(ex, kind, trips, m3, ton);
    addLoc(ex, idOf(r.toLocation));
    addFrom(ex, idOf(r.fromLocation));
    const vId = idOf(r.device);
    if (vId) {
      const v = ensureVeh(ex, vId);
      v.trips += trips;
      v.cubicMeter += m3;
      v.ton += ton;
      addKind(v, kind, trips, m3, ton);
    }
  });

  // Máy xúc trong danh sách đơn vị nhưng hôm nay chưa có lệnh/báo chuyến: vẫn hiện (0 xe, 0 sản lượng)
  (roster || []).map(String).forEach((id) => id && ensureEx(id));

  // 3) Dựng kết quả
  const excavators = [];
  byEx.forEach((ex) => {
    const d = dev(ex.id);
    if (department && idOf(d && d.department) !== String(department)) return;
    const vehicles = [...ex.vehicles.values()]
      .map((v) => {
        const vd = dev(v.id);
        return {
          id: v.id,
          code: (vd && vd.code) || "—",
          vehicleNumber: (vd && vd.vehicleNumber) || "",
          model: (vd && vd.model) || (vd && vd.name) || "",
          department: vd && vd.department ? { code: vd.department.code || "", name: vd.department.name || "" } : null,
          status: v.status,
          trips: v.trips,
          cubicMeter: round(v.cubicMeter),
          ton: round(v.ton),
          land: roundBucket(v.land),
          coal: roundBucket(v.coal),
        };
      })
      .sort((a, b) => (STATUS_RANK[b.status] || 0) - (STATUS_RANK[a.status] || 0) || String(a.code).localeCompare(String(b.code), "vi", { numeric: true }));
    excavators.push({
      id: ex.id,
      code: (d && d.code) || "—",
      name: (d && d.name) || "",
      model: (d && d.model) || "",
      department: d && d.department ? { code: d.department.code || "", name: d.department.name || "" } : null,
      locations: [...ex.locations.values()],
      fromLocations: [...ex.fromLocations.values()], // điểm xúc (nơi máy xúc đang làm), theo báo chuyến
      vehicleCount: vehicles.length,
      activeCount: vehicles.filter((v) => v.status === "in_progress").length,
      selfActive: workingSet.has(ex.id), // đang làm việc nhưng không phục vụ xe vận tải (vd. máy của Cơ khí Cầu đường)
      trips: ex.trips,
      cubicMeter: round(ex.cubicMeter),
      ton: round(ex.ton),
      land: roundBucket(ex.land),
      coal: roundBucket(ex.coal),
      vehicles,
    });
  });

  // Nhiều xe nhất trước, rồi sản lượng, rồi mã
  excavators.sort(
    (a, b) => b.vehicleCount - a.vehicleCount || b.cubicMeter - a.cubicMeter || String(a.code).localeCompare(String(b.code), "vi", { numeric: true }),
  );
  const vehicleIds = new Set();
  excavators.forEach((e) => e.vehicles.forEach((v) => vehicleIds.add(v.id)));
  return {
    excavators,
    totals: {
      excavators: excavators.length,
      vehicles: vehicleIds.size,
      trips: excavators.reduce((s, e) => s + e.trips, 0),
      cubicMeter: round(excavators.reduce((s, e) => s + e.cubicMeter, 0)),
      ton: round(excavators.reduce((s, e) => s + e.ton, 0)),
      land: roundBucket(sumBuckets(excavators.map((e) => e.land))),
      coal: roundBucket(sumBuckets(excavators.map((e) => e.coal))),
    },
  };
}

module.exports = { buildExcavatorBoard };

/**
 * Xe vận tải ĐANG HOẠT ĐỘNG (2026-12-22, chủ dự án: số xe trên thẻ "Xe vận tải" phải là TỔNG tất cả xe, xe hoạt động = xe đang ở
 * trạng thái "Đang hoạt động" tức đã nhập lệnh — cùng nguồn với bảng đơn vị ở Tổng quan). Trước đây thẻ chỉ đếm xe có máy xúc
 * trong lệnh (78) nên lệch với bảng đơn vị (117): xe phục vụ/cẩu/nâng và lệnh xe thiếu máy xúc bị bỏ sót.
 * @param {Array}  input.ids          id các xe (Device.status = in_use, loại "Vận tải")
 * @param {Map|object} input.devices  id -> { code, name, vehicleNumber, model, department:{_id,code,name} }
 * @param {string} [input.department] chỉ giữ xe thuộc đơn vị (id) này
 */
function buildActiveFleet({ ids = [], devices = {}, department } = {}) {
  const dev = (id) => (devices instanceof Map ? devices.get(id) : devices[id]) || null;
  const vehicles = [...new Set(ids.map(idOf).filter(Boolean))]
    .map((id) => {
      const d = dev(id);
      return {
        id,
        code: (d && d.code) || "—",
        vehicleNumber: (d && d.vehicleNumber) || "",
        model: (d && d.model) || (d && d.name) || "",
        deptId: d && d.department ? idOf(d.department) : "",
        department: d && d.department ? { code: d.department.code || "", name: d.department.name || "" } : null,
      };
    })
    .filter((v) => !department || v.deptId === String(department))
    .sort((a, b) => String(a.code).localeCompare(String(b.code), "vi", { numeric: true }))
    .map(({ deptId, ...v }) => v);
  return { count: vehicles.length, vehicles };
}

module.exports.buildActiveFleet = buildActiveFleet;
