// Màn "Digital Twin" trên Tổng quan: mỗi thiết bị (xe tải, máy xúc, máy khoan, máy gạt) một dòng gồm biển số, trạng thái, sản lượng
// và nhiên liệu tiêu thụ của NGÀY SẢN XUẤT. GPS chưa có — vị trí trên ảnh do giao diện tự xếp tạm.
// Hàm THUẦN (không truy cập CSDL) để dễ kiểm thử; route nạp dữ liệu rồi gọi vào đây.
//
// Nguồn:
//  - thiết bị: Device (loại thiết bị quyết định nhóm: vận tải / máy xúc / máy khoan / máy gạt);
//  - trạng thái lệnh trong ngày: Order.device[] và Order.excavator[].device (mức ưu tiên như bảng điều hành máy xúc);
//  - sản lượng: báo chuyến (Report) — cộng theo xe (r.device) và theo máy xúc (r.excavator);
//  - nhiên liệu tiêu thụ: báo cáo ca (ShiftReport.vehicleSummaries) = tồn đầu + nhận − tồn cuối, cộng các ca trong ngày.
//    Ca chưa nhập tồn cuối coi như chưa biết (không tính), tránh hiện cả lượng dầu đang có là "đã tiêu thụ".

const STATUS_RANK = { in_progress: 4, pending: 3, warning: 2, completed: 1 };

const idOf = (v) => (v && typeof v === "object" && v._id ? String(v._id) : v ? String(v) : "");
const isNum = (v) => typeof v === "number" && Number.isFinite(v);
const num = (v) => (isNum(v) ? v : 0);
const round = (v) => Math.round(v * 100) / 100;
/** Tên của danh sách tham chiếu đã populate (Material / Location) — bỏ phần tử rỗng, trùng. */
const namesOf = (arr) => [...new Set((arr || []).map((x) => (x && typeof x === "object" ? String(x.name || "").trim() : "")).filter(Boolean))];

/** Nhóm thiết bị theo tên loại thiết bị (DeviceType.name). Trả "" nếu không thuộc 4 nhóm của màn Digital Twin. */
function groupOfTypeName(name) {
  const n = String(name || "").toLowerCase();
  if (/máy xúc/.test(n)) return "excavator";
  if (/khoan/.test(n)) return "drill";
  if (/gạt|ủi/.test(n)) return "dozer";
  if (/vận tải/.test(n)) return "truck";
  return "";
}

/** Nhiên liệu đã tiêu thụ của một dòng báo cáo ca (lít); null nếu ca chưa nhập tồn cuối. */
function fuelUsedOf(s) {
  if (!s || !isNum(s.fuelRemainEnd)) return null;
  return Math.max(0, num(s.fuelRemain) + num(s.fuelReceived) - s.fuelRemainEnd);
}

/**
 * @param {object} input
 * @param {Array} input.devices       thiết bị (lean): { _id, code, name, vehicleNumber, status, department:{code,name}, model, group }
 * @param {Array} input.orders        lệnh trong ngày (lean): { _id, status, device:[id], excavator:[{device,status}] }
 * @param {Array} input.reports       báo chuyến (lean): { orderId, device, excavator, quantity, totalCubicMeter, totalTon }
 * @param {Map|object} input.locations  id điểm -> tên (Location.name) để đổi fromLocation / toLocation của báo chuyến thành tên
 * @param {Array} input.shiftReports  báo cáo ca (lean): { orderId, vehicleSummaries:[{vehicle, fuelRemain, fuelReceived, fuelRemainEnd}] }
 */
function buildTwin({ devices = [], orders = [], reports = [], shiftReports = [], locations = {} } = {}) {
  const orderIds = new Set(orders.map((o) => String(o._id)));
  const locName = (id) => (locations instanceof Map ? locations.get(id) : locations[id]) || "";
  const info = new Map(); // id thiết bị -> số liệu ngày
  const ensure = (id) => {
    if (!info.has(id)) info.set(id, { orderStatus: null, trips: 0, cubicMeter: 0, ton: 0, fuelUsed: null, excavatorId: null, excavatorRank: 0, work: null, from: new Set(), to: new Set() });
    return info.get(id);
  };
  const raise = (id, status) => {
    if (!id) return;
    const it = ensure(id);
    if ((STATUS_RANK[status] || 0) > (STATUS_RANK[it.orderStatus] || 0)) it.orderStatus = status;
  };

  orders.forEach((o) => {
    const devIds = (o.device || []).map(idOf).filter(Boolean);
    const exIds = (o.excavator || []).filter((e) => e && e.status !== false).map((e) => idOf(e.device)).filter(Boolean);
    devIds.forEach((id) => raise(id, o.status));
    exIds.forEach((id) => raise(id, o.status));
    // Máy xúc đang xúc vật liệu gì, ở bãi nào: lấy theo lệnh có mức ưu tiên cao nhất của máy đó (lệnh cùng mức thì gộp tên).
    const materials = namesOf(o.material);
    const locations = namesOf(o.location);
    exIds.forEach((id) => {
      const it = ensure(id);
      const rank = STATUS_RANK[o.status] || 0;
      if (!it.work || rank > it.work.rank) it.work = { rank, status: o.status, materials, locations };
      else if (rank === it.work.rank) it.work = { rank, status: it.work.status, materials: [...new Set([...it.work.materials, ...materials])], locations: [...new Set([...it.work.locations, ...locations])] };
    });
    // Xe được máy xúc nào phục vụ: lệnh có mức ưu tiên cao nhất (đang chạy > chờ…) thắng; xe phục vụ 2 máy xúc thì lấy máy đầu trong lệnh.
    if (exIds.length) {
      devIds.forEach((id) => {
        const it = ensure(id);
        const rank = STATUS_RANK[o.status] || 0;
        if (!it.excavatorId || rank > it.excavatorRank) {
          it.excavatorId = exIds[0];
          it.excavatorRank = rank;
        }
      });
    }
  });

  reports.forEach((r) => {
    if (!orderIds.has(String(r.orderId))) return;
    const add = (id) => {
      if (!id) return;
      const it = ensure(id);
      it.trips += num(r.quantity);
      it.cubicMeter += num(r.totalCubicMeter);
      it.ton += num(r.totalTon);
    };
    add(idOf(r.device));
    add(idOf(r.excavator));
    // Máy xúc xúc ở đâu (điểm xúc / tầng = fromLocation) và đổ về bãi nào (toLocation) theo chính các báo chuyến của nó
    const exId = idOf(r.excavator);
    if (exId) {
      const it = ensure(exId);
      const f = locName(idOf(r.fromLocation));
      const t = locName(idOf(r.toLocation));
      if (f) it.from.add(f);
      if (t) it.to.add(t);
    }
  });

  shiftReports.forEach((sr) => {
    if (!orderIds.has(String(sr.orderId))) return;
    (sr.vehicleSummaries || []).forEach((s) => {
      const id = idOf(s && s.vehicle);
      const used = fuelUsedOf(s);
      if (!id || used === null) return;
      const it = ensure(id);
      it.fuelUsed = (it.fuelUsed || 0) + used;
    });
  });

  const rows = devices
    .filter((d) => d && d.group)
    .map((d) => {
      const id = idOf(d);
      const it = info.get(id);
      return {
        id,
        code: d.code || "—",
        vehicleNumber: d.vehicleNumber || "",
        model: d.model || d.name || "",
        group: d.group,
        department: d.department ? { code: d.department.code || "", name: d.department.name || "" } : null,
        deviceStatus: d.status || "",
        orderStatus: it ? it.orderStatus : null,
        trips: it ? it.trips : 0,
        cubicMeter: it ? round(it.cubicMeter) : 0,
        ton: it ? round(it.ton) : 0,
        fuelUsed: it && it.fuelUsed !== null ? round(it.fuelUsed) : null,
        // chỉ xe vận tải mới có "máy xúc đang phục vụ" (giao diện ghép xe cạnh máy xúc đó)
        excavatorId: d.group === "truck" && it ? it.excavatorId : null,
        // chỉ máy xúc mới có "vật liệu / bãi" theo lệnh trong ngày (null = máy chưa có lệnh)
        // status = trạng thái của lệnh được chọn (để giao diện không ghi "Đang xúc" cho lệnh đã hoàn thành / chưa chạy)
        // fromLocations = điểm xúc / tầng (từ báo chuyến); locations = bãi: lệnh ghi bãi nào thì lấy bãi đó, lệnh không ghi thì lấy nơi đổ trong báo chuyến
        work:
          d.group === "excavator" && it && it.work
            ? { status: it.work.status, materials: it.work.materials, locations: it.work.locations.length ? it.work.locations : [...it.to], fromLocations: [...it.from] }
            : null,
      };
    })
    .sort((a, b) => String(a.code).localeCompare(String(b.code), "vi", { numeric: true }));

  const counts = {};
  rows.forEach((r) => (counts[r.group] = (counts[r.group] || 0) + 1));
  return { devices: rows, counts };
}

module.exports = { buildTwin, groupOfTypeName, fuelUsedOf };
