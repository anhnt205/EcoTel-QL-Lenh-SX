import { useMemo } from "react";
import { useQueries } from "@tanstack/react-query";
import * as masterDataService from "../services/masterDataService";
import { resolveDevice } from "../shared/smartEntryLogic";

export interface MasterOption<T = any> {
  value: string;
  label: string;
  rawData?: T;
}

/** Hàm tra một tham số chuỗi → nhớ kết quả (danh mục cố định trong vòng đời `derived`). Kết quả là đối tượng/chuỗi chỉ đọc. */
const memoLookup = <R,>(fn: (v: string) => R): ((v: string) => R) => {
  const cache = new Map<string, R>();
  return (v: string) => {
    const k = v ?? "";
    if (cache.has(k)) return cache.get(k) as R;
    const r = fn(k);
    if (cache.size > 20_000) cache.clear();
    cache.set(k, r);
    return r;
  };
};

const deduplicateOptions =<T extends { value: string }>(options: T[]): T[] => {
  const seen = new Set<string>();
  return options.filter((opt) => {
    if (!opt.value || seen.has(opt.value)) return false;
    seen.add(opt.value);
    return true;
  });
};

const toOptions = <T>(
  items: T[] | undefined,
  valueKey: keyof T,
  labelKey: keyof T,
): MasterOption<T>[] => {
  if (!items || !Array.isArray(items)) return [];
  const options = items.map((item) => ({
    value: String(item[valueKey] ?? ""),
    label: String(item[labelKey] ?? item[valueKey] ?? ""),
    rawData: item,
  }));
  return deduplicateOptions(options);
};

export interface UseMasterDataOptions {
  enabled?: boolean;
}

export function useMasterData(options: UseMasterDataOptions = {}) {
  const { enabled = true } = options;

  const results = useQueries({
    queries: [
      {
        queryKey: ["masterData", "shifts"],
        queryFn: masterDataService.fetchShifts,
        enabled,
        staleTime: 0,
      },
      {
        queryKey: ["masterData", "departments"],
        queryFn: masterDataService.fetchDepartments,
        enabled,
        staleTime: 0,
      },
      {
        queryKey: ["masterData", "locations"],
        queryFn: masterDataService.fetchLocations,
        enabled,
        staleTime: 0,
      },
      {
        queryKey: ["masterData", "excavators"],
        queryFn: masterDataService.fetchExcavators,
        enabled,
        staleTime: 0,
      },
      {
        queryKey: ["masterData", "transportVehicles"],
        queryFn: masterDataService.fetchTransportVehicles,
        enabled,
        staleTime: 0,
      },
      {
        queryKey: ["masterData", "materials"],
        queryFn: masterDataService.fetchMaterials,
        enabled,
        staleTime: 0,
      },
      {
        queryKey: ["masterData", "users"],
        queryFn: masterDataService.fetchUsers,
        enabled,
        // ~3.000 tài khoản, ít đổi: nhớ 5 phút thay vì tải lại mỗi lần mở trang (2026-12-06)
        staleTime: 5 * 60_000,
      },
      {
        queryKey: ["masterData", "cargoTypes"],
        queryFn: masterDataService.fetchCargoTypes,
        enabled,
        staleTime: 0,
      },
      {
        queryKey: ["masterData", "cargoGroups"],
        queryFn: masterDataService.fetchCargoGroups,
        enabled,
        staleTime: 0,
      },
      {
        queryKey: ["masterData", "excavationAreas"],
        queryFn: masterDataService.fetchExcavationAreas,
        enabled,
        staleTime: 0,
      },
      {
        queryKey: ["masterData", "receivingPoints"],
        queryFn: masterDataService.fetchReceivingPoints,
        enabled,
        staleTime: 0,
      },
      {
        queryKey: ["masterData", "unloadingPoints"],
        queryFn: masterDataService.fetchUnloadingPoints,
        enabled,
        staleTime: 0,
      },
      {
        // "Nơi chất tải" của báo chuyến Khai thác — xem javadoc
        // `PickupPointApiItem` trong masterDataService.ts. KHÔNG gộp với
        // query "locations" ở trên: hai danh mục khác nhau, tình cờ trùng
        // tên vài dòng (KX1..KX4) nhưng ID khác hẳn.
        queryKey: ["masterData", "pickupPoints"],
        queryFn: masterDataService.fetchPickupPoints,
        enabled,
        staleTime: 0,
      },
    ],
  });

  const [
    shiftsQ,
    deptQ,
    locQ,
    excavatorsQ,
    transportVehiclesQ,
    materialsQ,
    usersQ,
    cargoTypesQ,
    cargoGroupsQ,
    excavationAreasQ,
    receivingPointsQ,
    unloadingPointsQ,
    pickupPointsQ,
  ] = results;

  // 2026-12-08 (hiệu năng — "chọn 200 dòng ấn chỉnh sửa thì treo và giật"): mọi mảng lựa chọn + hàm tra được tính LẠI ở MỖI lần
  // vẽ (3.500 nhân viên, 600 xe… → mảng mới mỗi phím gõ ⇒ cột của biểu nhập đổi ⇒ mọi dòng + mọi ô combo vẽ lại, bảng tra dựng
  // lại). Nay chỉ tính lại khi DỮ LIỆU danh mục đổi; các hàm tra nhớ kết quả theo từng giá trị tra.
  const derived = useMemo(() => {
  const rawShifts = shiftsQ.data ?? [];
  const rawDepartments = deptQ.data ?? [];
  const rawLocations = locQ.data ?? [];
  const rawExcavators = excavatorsQ.data ?? [];
  const rawVehicles = transportVehiclesQ.data ?? [];
  const rawDevices = [...rawExcavators, ...rawVehicles];
  const rawMaterials = materialsQ.data ?? [];
  const rawUsers = usersQ.data ?? [];
  const rawCargoTypes = cargoTypesQ.data ?? [];
  const rawCargoGroups = cargoGroupsQ.data ?? [];
  const rawExcavationAreas = excavationAreasQ.data ?? [];
  const rawReceivingPoints = receivingPointsQ.data ?? [];
  const rawUnloadingPoints = unloadingPointsQ.data ?? [];
  const rawPickupPoints = pickupPointsQ.data ?? [];

  // Chuyển đổi thành mảng Option chuẩn
  const rawShiftOptions = rawShifts.map((s) => {
    const rawVal = String(s.name ?? "").trim();
    const cleanNum = rawVal.replace(/^ca\s+/i, "");
    return {
      value: cleanNum,
      label: `Ca ${cleanNum}`,
      rawData: s,
    };
  });
  // Luôn sắp Ca tăng dần (Ca 1 → Ca 4), KHÔNG phụ thuộc thứ tự API trả về:
  // form nhập liệu dùng phần tử đầu tiên làm giá trị mặc định, nên nếu API đổi
  // thứ tự là form âm thầm điền sai Ca (đã xảy ra thật — xem ShiftController).
  const shiftOptions = deduplicateOptions(rawShiftOptions).sort(
    (a, b) => Number(a.value) - Number(b.value),
  );
  if (shiftOptions.length === 0) {
    shiftOptions.push(
      { value: "1", label: "Ca 1", rawData: { id: 1, name: "1" } },
      { value: "2", label: "Ca 2", rawData: { id: 2, name: "2" } },
      { value: "3", label: "Ca 3", rawData: { id: 3, name: "3" } },
    );
  }

  const departmentOptions = toOptions(rawDepartments, "name", "name");
  const locationOptions = toOptions(rawLocations, "name", "name");

  const excavatorOptions = deduplicateOptions(
    rawExcavators.map((d) => ({
      value: d.code || d.name,
      label: d.code || d.name,
      rawData: d,
    })),
  );

  const vehicleOptions = deduplicateOptions(
    rawVehicles.map((d) => ({
      value: d.code || d.vehicleNumber || d.name,
      label: d.code || d.vehicleNumber || d.name,
      rawData: d,
    })),
  );

  const materialOptions = toOptions(rawMaterials, "name", "name");

  const rawOperatorOptions = rawUsers
    .filter((u) => u && (u.salaryCode || u.username || u.fullName))
    .map((u) => {
      const code = String(u.salaryCode || u.username || "").trim();
      const name = String(u.fullName || "").trim();
      return {
        value: code,
        label: code && name ? `${code} - ${name}` : code || name,
        rawData: u,
      };
    })
    .filter((o) => o.value !== "");

  const operatorOptions = deduplicateOptions(rawOperatorOptions);

  const cargoTypeOptions = toOptions(rawCargoTypes, "name", "name");
  const cargoGroupOptions = toOptions(rawCargoGroups, "name", "name");
  const excavationAreaOptions = toOptions(rawExcavationAreas, "name", "name");
  const receivingPointOptions = toOptions(rawReceivingPoints, "name", "name");
  const unloadingPointOptions = toOptions(rawUnloadingPoints, "name", "name");
  const pickupPointOptions = toOptions(rawPickupPoints, "name", "name");

  // Mảng chuỗi đơn giản dùng trực tiếp cho ComboboxInput / Select
  const shiftValues = shiftOptions.map((o) => o.value);
  const departmentValues = departmentOptions.map((o) => o.value);
  const locationValues = locationOptions.map((o) => o.value);
  const excavatorValues = excavatorOptions.map((o) => o.value);
  const vehicleValues = vehicleOptions.map((o) => o.value);
  // 2026-11-30 (chủ dự án: "tất cả combo box đều hiển thị mã - tên"): cùng GIÁ TRỊ (mã) như *Values, nhãn "mã - tên"
  // (mã trùng tên thì hiện một lần) — dùng cho ô chọn Số xe / Máy xúc của các form nhập liệu.
  const codeNameLabel = (value: string, name?: string | null) => {
    const n = String(name ?? "").trim();
    return n && n !== value ? `${value} - ${n}` : value;
  };
  const vehicleCodeOptions = vehicleOptions.map((o) => ({ value: o.value, label: codeNameLabel(o.value, (o.rawData as { name?: string })?.name) }));
  const excavatorCodeOptions = excavatorOptions.map((o) => ({ value: o.value, label: codeNameLabel(o.value, (o.rawData as { name?: string })?.name) }));
  const materialValues = materialOptions.map((o) => o.value);
  const operatorBadgeValues = operatorOptions.map((o) => o.value);
  const cargoTypeValues = cargoTypeOptions.map((o) => o.value);
  const cargoGroupValues = cargoGroupOptions.map((o) => o.value);
  const excavationAreaValues = excavationAreaOptions.map((o) => o.value);
  const receivingPointValues = receivingPointOptions.map((o) => o.value);
  const unloadingPointValues = unloadingPointOptions.map((o) => o.value);
  const pickupPointValues = pickupPointOptions.map((o) => o.value);

  // Tra cứu tự động từ cache (thay thế cho lookup.ts)
  const getVehicleDetails = (
    vehicleNo: string,
  ): { vehicleManagementUnit: string; vehicleType: string } => {
    if (!vehicleNo) return { vehicleManagementUnit: "", vehicleType: "" };
    const trimmed = vehicleNo.trim().toLowerCase();
    // 2026-12-08: đúng y MÃ trước (resolveDevice), chữ gần đúng chỉ là dự phòng
    const found = resolveDevice(rawDevices, vehicleNo) ?? rawDevices.find(
      (d) =>
        (d.vehicleNumber && d.vehicleNumber.toLowerCase() === trimmed) ||
        (d.code && d.code.toLowerCase() === trimmed) ||
        (d.name && d.name.toLowerCase() === trimmed) ||
        (d.name && d.name.toLowerCase().includes(trimmed)),
    );

    if (found) {
      return {
        vehicleManagementUnit: found.departmentName || "",
        // Chủng loại xe theo số xe (danh mục Chủng loại xe); dữ liệu cũ chưa khai thì mới dùng vật liệu
        vehicleType: found.vehicleTypeName || found.materialName || "",
      };
    }
    return { vehicleManagementUnit: "", vehicleType: "" };
  };

  const getExcavatorDetails = (
    excavatorCode: string,
  ): { excavatorManagementUnit: string } => {
    if (!excavatorCode) return { excavatorManagementUnit: "" };
    const trimmed = excavatorCode.trim().toLowerCase();
    const found =
      resolveDevice(rawExcavators, excavatorCode) ?? (
      rawExcavators.find(
        (d) =>
          (d.code && d.code.toLowerCase() === trimmed) ||
          (d.name && d.name.toLowerCase() === trimmed) ||
          (d.name && d.name.toLowerCase().includes(trimmed)),
      ) ||
      rawDevices.find(
        (d) =>
          (d.code && d.code.toLowerCase() === trimmed) ||
          (d.name && d.name.toLowerCase() === trimmed) ||
          (d.name && d.name.toLowerCase().includes(trimmed)),
      ));

    if (found) {
      return {
        excavatorManagementUnit: found.departmentName || "",
      };
    }
    return { excavatorManagementUnit: "" };
  };

  const getOperatorDetails = (
    badgeNo: string,
  ): { operatorName: string; operatorUnit: string } => {
    if (!badgeNo) return { operatorName: "", operatorUnit: "" };
    const trimmed = badgeNo.trim().toLowerCase();

    // Tìm trong danh sách rawUsers trả về từ API Backend (xử lý null-safe)
    const found = rawUsers.find((u) => {
      const code = String(u.salaryCode || "")
        .trim()
        .toLowerCase();
      const uname = String(u.username || "")
        .trim()
        .toLowerCase();
      const fname = String(u.fullName || "")
        .trim()
        .toLowerCase();
      const fullLabel = `${code} - ${fname}`.toLowerCase();

      return (
        (code && code === trimmed) ||
        (uname && uname === trimmed) ||
        (fname && fname === trimmed) ||
        (fullLabel && fullLabel === trimmed) ||
        (code && trimmed.startsWith(code))
      );
    });

    if (found) {
      return {
        operatorName: found.fullName || "",
        operatorUnit: found.departmentName || "",
      };
    }

    return {
      operatorName: "",
      operatorUnit: "",
    };
  };

  const getCargoGroupDetails = (cargoType: string): string => {
    if (!cargoType) return "";
    const trimmed = cargoType.trim().toLowerCase();

    // 1. Tra cứu trực tiếp từ danh mục Loại hàng (Loại hàng thuộc về Nhóm hàng cha) — 2026-12-08: nhận cả MÃ SỐ (id) và MÃ
    // trước tên (form Vận tải giờ lưu theo mã số vì hai loại hàng có thể TRÙNG TÊN)
    const foundType =
      rawCargoTypes.find((t) => String(t.id) === cargoType.trim()) ??
      rawCargoTypes.find((t) => (t.code ?? "").trim().toLowerCase() === trimmed) ??
      rawCargoTypes.find((t) => t.name.trim().toLowerCase() === trimmed);
    if (foundType?.cargoGroupName) return foundType.cargoGroupName;

    // 2. Tra cứu qua danh mục Nhóm hàng nếu có khớp tên
    const foundGroup = rawCargoGroups.find((g) =>
      g.name.toLowerCase().includes(trimmed),
    );
    if (foundGroup) return foundGroup.name;
    return "";
  };

  const getCargoTypesByGroup = (cargoGroup: string): string[] => {
    if (!cargoGroup || !cargoGroup.trim()) {
      return cargoTypeValues;
    }
    const trimmedGroup = cargoGroup.trim().toLowerCase();
    const filtered = rawCargoTypes.filter((t) => {
      const gName = String(t.cargoGroupName || "").trim().toLowerCase();
      return gName === trimmedGroup || gName.includes(trimmedGroup);
    });
    if (filtered.length === 0) return cargoTypeValues;
    return Array.from(new Set(filtered.map((t) => t.name)));
  };

  return {
    // Raw arrays
    rawShifts,
    rawDepartments,
    rawLocations,
    rawExcavators,
    rawVehicles,
    rawDevices,
    rawMaterials,
    rawUsers,
    rawCargoTypes,
    rawCargoGroups,
    rawExcavationAreas,
    rawReceivingPoints,
    rawUnloadingPoints,
    rawPickupPoints,

    // Option arrays
    shiftOptions,
    departmentOptions,
    locationOptions,
    excavatorOptions,
    vehicleOptions,
    materialOptions,
    operatorOptions,
    cargoTypeOptions,
    cargoGroupOptions,
    excavationAreaOptions,
    receivingPointOptions,
    unloadingPointOptions,
    pickupPointOptions,

    // Value arrays (strings)
    shiftValues,
    departmentValues,
    locationValues,
    excavatorValues,
    vehicleCodeOptions,
    excavatorCodeOptions,
    vehicleValues,
    materialValues,
    operatorBadgeValues,
    cargoTypeValues,
    cargoGroupValues,
    excavationAreaValues,
    pickupPointValues,
    receivingPointValues,
    unloadingPointValues,

    // Lookup functions (nhớ kết quả theo giá trị tra — danh mục không đổi thì tra lại tức thì)
    getVehicleDetails: memoLookup(getVehicleDetails),
    getExcavatorDetails: memoLookup(getExcavatorDetails),
    getOperatorDetails: memoLookup(getOperatorDetails),
    getCargoGroupDetails: memoLookup(getCargoGroupDetails),
    getCargoTypesByGroup: memoLookup(getCargoTypesByGroup),
  };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    shiftsQ.data, deptQ.data, locQ.data, excavatorsQ.data, transportVehiclesQ.data, materialsQ.data, usersQ.data,
    cargoTypesQ.data, cargoGroupsQ.data, excavationAreasQ.data, receivingPointsQ.data, unloadingPointsQ.data, pickupPointsQ.data,
  ]);

  return {
    ...derived,
    // Status flags
    isLoading: results.some((r) => r.isLoading),
    isError: results.some((r) => r.isError),
    errors: results.filter((r) => r.isError).map((r) => r.error),
  };
}
