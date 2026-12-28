// Đơn vị còn hoạt động? Bản ghi cũ chưa có trường `active` (hoặc thiết bị không gắn đơn vị) = còn hoạt động; chỉ `active === false` là đã ngừng.
// Dùng khi lọc đơn vị đã populate (vd. thiết bị.department) để Tổng quan / Bảng điều hành không tính đơn vị đã ngừng hoạt động.
function isDeptActive(dept) {
    return !dept || dept.active !== false;
}
module.exports = { isDeptActive };
