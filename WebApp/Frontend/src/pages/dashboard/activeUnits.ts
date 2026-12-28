// Đơn vị đã ngừng hoạt động (danh mục Đơn vị → cột Trạng thái, 2026-12-28) không được tính lên Tổng quan.
// Bản ghi cũ chưa có trường `active` = còn hoạt động; chỉ `active === false` là đã ngừng.

type WithActive = { active?: boolean | null };

/** Giữ các đơn vị còn hoạt động (số đơn vị, danh sách chọn đơn vị ở Tổng quan). */
export function activeDepartments<T extends WithActive>(list: readonly T[] | undefined | null): T[] {
    return (list ?? []).filter((d) => d?.active !== false);
}

/** Giữ các thiết bị chưa thuộc đơn vị đã ngừng hoạt động (thiết bị không gắn đơn vị vẫn giữ như cũ). */
export function devicesOfActiveUnits<T extends { department?: WithActive | string | null }>(list: readonly T[] | undefined | null): T[] {
    return (list ?? []).filter((d) => {
        const dep = d?.department;
        return !(dep && typeof dep === "object" && dep.active === false);
    });
}
