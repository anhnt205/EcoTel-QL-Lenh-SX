// Cầu nối không phụ thuộc gì: model (Device, DeviceType...) báo "dữ liệu vừa đổi", các bộ nhớ đệm đăng ký để tự xoá.
// Tách riêng để model không phải require service (tránh vòng phụ thuộc models <-> services).
const listeners = new Map(); // tên nhóm -> Set<fn>

function onChange(group, fn) {
  if (!listeners.has(group)) listeners.set(group, new Set());
  listeners.get(group).add(fn);
}

function changed(group) {
  const set = listeners.get(group);
  if (!set) return;
  for (const fn of set) {
    try {
      fn();
    } catch (_) {
      /* xoá cache không bao giờ được làm hỏng lệnh ghi */
    }
  }
}

// Gắn vào schema: mọi lệnh ghi qua Mongoose đều báo đổi. (Model.bulkWrite KHÔNG qua các hook này -> nơi gọi bulkWrite phải gọi changed() tay.)
const WRITE_OPS = [
  "save",
  "updateOne",
  "updateMany",
  "findOneAndUpdate",
  "findOneAndReplace",
  "findOneAndDelete",
  "replaceOne",
  "deleteOne",
  "deleteMany",
  "insertMany",
];
function watchSchema(schema, group) {
  schema.post(WRITE_OPS, function () {
    changed(group);
  });
  // bulkWrite (Mongoose >= 8) có middleware riêng ở cấp Model
  schema.post("bulkWrite", function () {
    changed(group);
  });
}

module.exports = { onChange, changed, watchSchema };
