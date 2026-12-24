import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ArrowDown, ArrowRight, ClipboardCopy, Copy, MoreHorizontal, Plus, Sparkles, Trash2, Truck } from "lucide-react";
import { toast } from "sonner";
import { MemoBlock } from "@/components/common/MemoBlock";
import { useRowWindow } from "@/components/common/useRowWindow";
import { useQueryClient } from "@tanstack/react-query";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "../../../components/ui/dialog.tsx";
import { Button } from "../../../components/ui/button.tsx";
import { ComboboxInput } from "../../../components/ui/combobox-input.tsx";
import { useMasterData } from "@/modules/dataentry/hooks/useMasterData.ts";
import {
  buildTransportReportRequest,
  buildTransportTripRequestItem,
  useBulkCreateTransportReportMutation,
  useBulkUpdateTransportReportMutation,
  useCreateTransportReportMutation,
  useUpdateTransportReportMutation,
  updateTransportTrip,
  type TransportReportBulkUpdateItem,
  type TransportReportRequest,
} from "@/modules/dataentry/services/transportTripReportService";
import { useTransportDraftStore } from "../store/useTransportDraftStore.ts";
import { DraftBanner, useDraft } from "@/lib/useDraft";
import { transportSessionDraftSchema, validateTransportSession } from "@/modules/dataentry/schemas/thong-ke.schema.ts";
import { computeFuelUsed } from "../shared/utils.ts";
import { receivingFloorGroup } from "../shared/floorGroup.ts";
import { DEFAULT_EXCAVATION_AREA, LOAD_COLUMN_LABEL, LOAD_STATUS_OPTIONS, TRANSPORT_DEFAULT_HIDDEN, pasteColumnsFrom, pasteCellApplies, isBlankTransportRow, withDefaultExcavationArea } from "../shared/constants.ts";
import { canonicalOption, comboProblem } from "@/lib/optionMatch";
import { ModalFooterActions } from "./ModalFooterActions.tsx";
import { useModalShortcuts } from "../hooks/useModalShortcuts.ts";
import { SmartEntryDialog, buildSmartOptions, buildTransportSessions, codeOptions, findByCode, firstOf, fuelOf, parseLoadStatus, truthy, resolveBadge } from "./SmartEntryImport.tsx";
import { idOfCode } from "../shared/smartEntryLogic.ts";
import type { TransportSessionDraft } from "./TransportHeaderDetailModal.tsx";
import { FlatColumnToggle, useHiddenColumns, visibleColumns } from "./FlatColumnToggle.tsx";
import { normVehicleShift } from "../shared/smartEntryLogic.ts";
import { flatCellText, pasteSlots } from "../shared/flatRowFilter.ts";
import { FlatFilterButton, FlatFilterStatus, useFlatRowFilter } from "./FlatRowFilter.tsx";
import { problemOf, stripLocation, uniqProblems, type RowErrors, type RowProblem } from "../shared/flatRowErrors.ts";
import { ERROR_FILTER_KEY, FlatErrorPanel, useFlatRowErrors } from "./FlatRowErrors.tsx";
import { ColumnOrderReset, useFlatColumnOrder } from "./FlatColumnOrder.tsx";
import { FlatColResizer, FlatLayoutButton, FlatLayoutStyle, flatDensityClass, useFlatColumnWidths, useFlatRowDensity } from "./FlatTableLayout.tsx";
import { planDuplicates, transportTripKey, updatedNote, useSavedTripIndex } from "../shared/savedTripDuplicates.ts";

/** Trường của phiếu/chuyến khi kiểm (schema) → cột của bảng (để báo đúng tên cột + tô đỏ ô) — 2026-12-04. */
const ISSUE_KEYS: Record<string, string[]> = {
  workingDate: ["year", "month", "day"],
  shift: ["shift"],
  vehicleNo: ["vehicleNo"],
  operatorBadgeNo: ["operatorBadgeNo"],
  initialFuel: ["initialFuel"],
  receivedFuel: ["receivedFuel"],
  finalFuel: ["finalFuel"],
  excavationArea: ["excavationArea"],
  excavatorEquipment: ["excavatorEquipment"],
  pickupLocation: ["pickupLocation"],
  unloadLocationName: ["unloadLocationName"],
  cargoType: ["cargoType"],
  tripCount: ["tripCount"],
  loadStatus: ["loadStatus"],
  loadStatusNote: ["loadStatus"],
  cargoGroup: ["auto_cargoGroup", "cargoType"],
};
/** Lỗi tra danh mục khi dựng phiếu ("Số xe "…" không tồn tại…") → cột. */
const BUILD_KEYS: [RegExp, string[]][] = [
  [/^Ca làm việc/i, ["shift"]],
  [/^Số xe/i, ["vehicleNo"]],
  [/^Số thẻ lương/i, ["operatorBadgeNo"]],
  [/^Khu vực xúc/i, ["excavationArea"]],
  [/^Máy xúc/i, ["excavatorEquipment"]],
  [/^Nơi nhận tải/i, ["pickupLocation"]],
  [/^Nơi dỡ tải/i, ["unloadLocationName"]],
  [/^Loại hàng/i, ["cargoType"]],
];

/**
 * Form TẠO MỚI nhập liệu Vận tải — MỘT BẢNG PHẲNG, tạo nhiều dòng một lúc: mỗi dòng là một chuyến, các cột theo đúng thứ tự
 * (Năm, Tháng, Ngày, Ca, Khu vực xúc, Máy, … Thẻ lương, các cột tự động…). Các cột chung của phiếu (ngày, ca, số xe, thẻ lương, nhiên liệu)
 * nhập ở từng dòng; khi lưu, các dòng cùng (ngày, ca, số xe, thẻ lương) được GOM thành MỘT phiếu (nhiên liệu lấy ở dòng đầu có giá trị).
 * Cột xám là tự động: NL sử dụng, Nhân viên, ĐVQL xe, ĐVQL máy, Chủng loại xe, Nhóm vỉa (theo Nơi nhận tải); Nhóm tầng nhận tải do máy chủ tính khi lưu.
 */

type FlatRow = Record<string, string>;


const uid = () =>`r_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
/** Dòng mới: Năm + Tháng chọn sẵn theo thời gian hiện tại (chỉnh được); Ngày để trống cho người nhập chọn (mỗi dòng một ngày). */
const today = () => {
  const d = new Date();
  return { year: String(d.getFullYear()), month: String(d.getMonth() + 1), day: "" };
};
const VALUE_KEYS = [
  "excavationArea", "excavatorEquipment", "pickupLocation", "pickupBench", "unloadBench",
  "fullRouteDistance", "fullRouteElevate", "localSlopeDist", "localSlopeDegree", "unloadLocationName",
  "cargoType", "vehicleNo", "tripCount", "averageLift", "weighedWeightTon", "loadStatusNote", "provisionalModel", "provisionalDensity",
  "deductionAmount", "vehicleShift", "isTraineeVehicle", "isRainyDay", "ctnbDeviationCoefficient", "initialFuel", "finalFuel", "receivedFuel", "operatorBadgeNo",
] as const;
const newRow = (base: Partial<FlatRow> = {}): FlatRow => ({
  _id: uid(),
  ...today(),
  shift: "",
  ...Object.fromEntries(VALUE_KEYS.map((k) => [k, ""])),
  excavationArea: DEFAULT_EXCAVATION_AREA,
  loadStatus: "Đủ tải",
  ...base,
});

/**
 * TỔNG HỢP THEO ĐẦU XE (sửa tại chỗ): xe chạy nhiều quãng = nhiều dòng, nhưng nhiên liệu/thẻ lương chỉ lấy MỘT giá trị cho cả xe
 * (giá trị khác 0 đầu tiên) đặt ở dòng đầu; các dòng sau của xe để trống (dòng nhiên liệu "0" của các quãng sau không còn đè lên).
 */
const normalizeVehicleGroups = (list: FlatRow[]) => {
  const byVehicle = new Map<string, FlatRow[]>();
  for (const r of list) {
    const v = r.vehicleNo.trim().toLowerCase();
    const k = v ? `${r.year}|${r.month}|${r.day}|${r.shift}|${v}` : `solo:${r._id}`;
    byVehicle.set(k, [...(byVehicle.get(k) ?? []), r]);
  }
  for (const g of byVehicle.values()) {
    g[0].initialFuel = fuelOf(g, "initialFuel");
    g[0].finalFuel = fuelOf(g, "finalFuel");
    g[0].receivedFuel = fuelOf(g, "receivedFuel");
    g[0].operatorBadgeNo = firstOf(g, "operatorBadgeNo");
    for (const r of g.slice(1)) Object.assign(r, { initialFuel: "", finalFuel: "", receivedFuel: "", operatorBadgeNo: "" });
  }
};

/** Dòng chưa nhập gì thuộc phần dữ liệu (chỉ có ngày/ca/khu vực xúc chọn sẵn) → bỏ qua khi lưu. */
const isBlank = (r: FlatRow) => isBlankTransportRow(r);

const pad2 = (s: string) => s.trim().padStart(2, "0");
const dateOf = (r: FlatRow): string => {
  const y = r.year.trim();
  const m = r.month.trim();
  const d = r.day.trim();
  if (!y || !m || !d) return "";
  const iso = `${y}-${pad2(m)}-${pad2(d)}`;
  const t = new Date(`${iso}T00:00:00`);
  return !Number.isNaN(t.getTime()) && t.getFullYear() === Number(y) && t.getMonth() + 1 === Number(m) && t.getDate() === Number(d) ? iso : "";
};

type Kind = "year" | "month" | "day" | "shift" | "vshift" | "combo" | "text" | "num" | "load" | "check" | "auto";
interface Col {
  key: string;
  label: string;
  w: number;
  kind: Kind;
  req?: boolean;
  opts?: (string | { value: string; label: string })[];
}

interface Props {
  isOpen: boolean;
  onClose: () => void;
  onSuccess: () => void;
  /** "edit" = CÙNG bảng, nạp sẵn các phiếu/chuyến đã chọn (2026-12-01: "đồng bộ form nhập mới và form chỉnh sửa") */
  mode?: "add" | "edit";
}

const numStr = (v: unknown) => (v === "" || v === null || v === undefined ? "" : String(v));
/** Trải các phiếu đã nạp để sửa thành các dòng (mỗi chuyến một dòng; id phiếu/chuyến gốc mang theo ở khoá ẩn `_…`). */
const sessionsToRows = (sessions: TransportSessionDraft[]): FlatRow[] => {
  const out: FlatRow[] = [];
  sessions.forEach((s, si) => {
    const [y, m, d] = (s.workingDate ?? "").split("-");
    const head = {
      year: y ? String(Number(y)) : "",
      month: m ? String(Number(m)) : "",
      day: d ? String(Number(d)) : "",
      shift: String(s.shift ?? "").replace(/^ca\s+/i, ""),
      vehicleNo: s.vehicleNo ?? "",
      initialFuel: numStr(s.initialFuel),
      finalFuel: numStr(s.finalFuel),
      receivedFuel: numStr(s.receivedFuel),
      operatorBadgeNo: s.operatorBadgeNo ?? "",
      _sKey: String(si),
      _reportId: s.reportId ? String(s.reportId) : "",
      _singleTripId: s.singleTripId ? String(s.singleTripId) : "",
    };
    (s.trips.length ? s.trips : [null]).forEach((t) => {
      out.push(
        newRow({
          ...head,
          ...(t
            ? {
                excavationArea: t.excavationArea ?? "",
                excavatorEquipment: t.excavatorEquipment ?? "",
                pickupLocation: t.pickupLocation ?? "",
                pickupBench: numStr(t.pickupBench),
                unloadBench: numStr(t.unloadBench),
                fullRouteDistance: numStr(t.fullRouteDistance),
                fullRouteElevate: numStr(t.fullRouteElevate),
                localSlopeDist: numStr(t.localSlopeDist),
                localSlopeDegree: numStr(t.localSlopeDegree),
                unloadLocationName: t.unloadLocationName ?? "",
                cargoType: t.cargoType ?? "",
                tripCount: numStr(t.tripCount),
                averageLift: numStr(t.averageLift), // không còn cột (2026-12-24) — mang theo để sửa KHÔNG làm mất số đã nhập
                weighedWeightTon: numStr(t.weighedWeightTon),
                loadStatus: t.loadStatus || "Đủ tải",
                loadStatusNote: t.loadStatusNote ?? "",
                provisionalModel: numStr(t.provisionalModel),
                provisionalDensity: numStr(t.provisionalDensity),
                deductionAmount: numStr(t.deductionAmount),
                vehicleShift: t.vehicleShift ?? "",
                isTraineeVehicle: t.isTraineeVehicle ? "1" : "",
                isRainyDay: t.isRainyDay ? "1" : "",
                ctnbDeviationCoefficient: numStr(t.ctnbDeviationCoefficient),
                // không có cột trên form — mang theo để sửa KHÔNG làm mất số đã nhập
                wasteRockTon: numStr(t.wasteRockTon),
              }
            : {}),
        }),
      );
    });
  });
  return out.length ? out : [newRow()];
};

export const TransportFlatEntryModal: React.FC<Props> = ({ isOpen, onClose, onSuccess, mode = "add" }) => {
  const isEdit = mode === "edit";
  const md = useMasterData({ enabled: isOpen });
  const { rawShifts, rawLocations, rawExcavators, rawVehicles, rawUsers, rawCargoTypes, rawDepartments, rawExcavationAreas, rawReceivingPoints, rawUnloadingPoints } = md;

  const createMutation = useCreateTransportReportMutation();
  const bulkCreateMutation = useBulkCreateTransportReportMutation();
  const updateReportMutation = useUpdateTransportReportMutation();
  const bulkUpdateReportMutation = useBulkUpdateTransportReportMutation();
  const qc = useQueryClient();
  /** Sau khi sửa từng chuyến bằng API thẳng (2026-12-08: không tải lại cả danh sách sau MỖI chuyến) — tải lại một lần. */
  const refreshAfterTripUpdates = (k: number) => {
    if (k > 0) for (const key of ["transportReports", "reconciliation", "statistics"]) void qc.invalidateQueries({ queryKey: [key] });
  };
  const editSessions = useTransportDraftStore((s) => s.sessions);

  const [rows, setRows] = useState<FlatRow[]>(() => [newRow()]);
  const [saving, setSaving] = useState(false);
  const [smartOpen, setSmartOpen] = useState(false);
  const bottomRef = useRef<HTMLDivElement>(null);
  // 2026-12-04 (chủ dự án: "chưa có lưu bản nháp ở nhập liệu vận tải"): nháp bản nhập dở của Tạo mới — tự lưu khi ngừng gõ,
  // đóng/tải lại trang không mất; mở lại thì hiện thanh Khôi phục / Bỏ nháp; lưu thành công thì xoá nháp (lib/useDraft.tsx)
  const draft = useDraft<FlatRow[]>(
    isEdit ? null : "transport-flat-add",
    rows,
    isOpen && !isEdit,
    (v) => v.every(isBlank),
    { title: "Nhập liệu Vận tải" },
    (d) => d.length && setRows(d),
  );

  // Tạo mới: mỗi lần mở là một lượt khai mới; Sửa: nạp các phiếu/chuyến đã chọn
  const wasOpen = useRef(false);
  useEffect(() => {
    if (isOpen && !wasOpen.current) setRows(isEdit ? sessionsToRows(editSessions) : [newRow()]);
    wasOpen.current = isOpen;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen]);

  // Sửa: chuyến lưu danh mục theo TÊN, ô chọn của bảng theo MÃ → đổi sang mã khi danh mục đã tải
  const codesApplied = useRef(false);
  useEffect(() => {
    if (!isOpen) {
      codesApplied.current = false;
      return;
    }
    if (!isEdit || codesApplied.current || rawCargoTypes.length === 0 || rawExcavators.length === 0) return;
    codesApplied.current = true;
    const codeOf = (list: { code?: string | null; name: string }[], v: string) => {
      const hit = (v ?? "").trim() ? findByCode(list, v) : undefined;
      return (hit?.code ?? "").trim() || v;
    };
    const excavatorCode = (v: string) => {
      const k = (v ?? "").trim().toLowerCase();
      const hit = k ? (rawExcavators as { code?: string; name?: string }[]).find((e) => (e.code ?? "").toLowerCase() === k || (e.name ?? "").toLowerCase() === k) : undefined;
      return hit?.code || v;
    };
    // dòng KHÔNG đổi giữ nguyên đối tượng (2026-12-08, hiệu năng: dòng ghi nhớ không phải vẽ lại; trước mọi dòng thành đối tượng mới)
    setRows((prev) =>
      prev.map((r) => {
        const next = {
          cargoType: codeOf(rawCargoTypes, r.cargoType),
          excavationArea: codeOf(rawExcavationAreas, r.excavationArea),
          pickupLocation: codeOf(rawReceivingPoints, r.pickupLocation),
          unloadLocationName: codeOf(rawUnloadingPoints, r.unloadLocationName),
          excavatorEquipment: excavatorCode(r.excavatorEquipment),
        };
        return (Object.keys(next) as (keyof typeof next)[]).every((k) => next[k] === r[k]) ? r : { ...r, ...next };
      }),
    );
  }, [isOpen, isEdit, rawCargoTypes, rawExcavators, rawExcavationAreas, rawReceivingPoints, rawUnloadingPoints]);

  const year = new Date().getFullYear();
  const yearOpts = useMemo(() => Array.from({ length: 6 }, (_, i) => String(year - 3 + i)), [year]);

  // Các ô có MÃ + TÊN (khu vực xúc, nơi nhận/dỡ tải, chủng loại hàng) TRA THEO MÃ: giá trị trong ô = mã, nhãn "mã - tên"; khi lưu đổi mã → tên (phần lưu hiện có tra theo tên)
  const cargoOptions = useMemo(() => codeOptions(rawCargoTypes), [rawCargoTypes]);
  // Thẻ lương lấy từ danh mục NHÂN VIÊN: ô giữ SỐ THẺ, nhãn "số thẻ - họ tên"; nhập họ tên (duy nhất) cũng quy về số thẻ (xem resolveBadge)
  const operatorOpts = useMemo(() => md.operatorOptions.map((o) => ({ value: o.value, label: o.label })), [md.operatorOptions]);
  const areaOptions = useMemo(() => codeOptions(rawExcavationAreas), [rawExcavationAreas]);
  const receivingOptions = useMemo(() => codeOptions(rawReceivingPoints), [rawReceivingPoints]);
  const unloadingOptions = useMemo(() => codeOptions(rawUnloadingPoints), [rawUnloadingPoints]);

  // ── Danh sách cột — ĐÚNG THỨ TỰ yêu cầu ─────────────────────────────────────────────
  const allCols = useMemo<Col[]>(
    () => [
      { key: "year", label: "Năm", w: 78, kind: "year", req: true },
      { key: "month", label: "Tháng", w: 66, kind: "month", req: true },
      { key: "day", label: "Ngày", w: 66, kind: "day", req: true },
      { key: "shift", label: "Ca", w: 80, kind: "shift", req: true },
      { key: "excavationArea", label: "Khu vực xúc", w: 130, kind: "combo", opts: areaOptions },
      { key: "excavatorEquipment", label: "Máy xúc", w: 120, kind: "combo", opts: md.excavatorCodeOptions },
      { key: "pickupLocation", label: "Nơi nhận tải (Vỉa/Kho)", w: 150, kind: "combo", opts: receivingOptions },
      { key: "pickupBench", label: "Tầng nhận tải", w: 100, kind: "text" },
      { key: "unloadBench", label: "Tầng dỡ tải", w: 100, kind: "text" },
      { key: "fullRouteDistance", label: "CĐ toàn tuyến (km)", w: 100, kind: "num" },
      { key: "fullRouteElevate", label: "Nâng tải toàn tuyến (m)", w: 110, kind: "num" },
      { key: "localSlopeDist", label: "CĐ dốc cục bộ (km)", w: 100, kind: "num" },
      { key: "localSlopeDegree", label: "Dốc cục bộ (m)", w: 100, kind: "num" },
      { key: "unloadLocationName", label: "Nơi dỡ tải", w: 140, kind: "combo", opts: unloadingOptions, req: true },
      { key: "cargoType", label: "Chủng loại hàng", w: 150, kind: "combo", opts: cargoOptions, req: true },
      { key: "vehicleNo", label: "Số xe", w: 110, kind: "combo", opts: md.vehicleCodeOptions, req: true },
      { key: "tripCount", label: "Số chuyến", w: 80, kind: "num" },
      // 2026-12-24 (chủ dự án: "Nâng tải bình quân ko cần" → "Bỏ khỏi Vận tải"): bỏ cột Nâng tải bình quân (thêm 2026-12-03); số cũ vẫn mang theo khi sửa (khoá ẩn)
      { key: "weighedWeightTon", label: "KL qua cân (tấn)", w: 100, kind: "num" },
      { key: "loadStatus", label: LOAD_COLUMN_LABEL, w: 150, kind: "load" },
      { key: "provisionalModel", label: "Mô hình (tạm tính)", w: 100, kind: "num" },
      { key: "provisionalDensity", label: "Tỷ trọng (tạm tính)", w: 100, kind: "num" },
      { key: "deductionAmount", label: "Trừ vơi (đất-m3, than-tấn)", w: 120, kind: "num" },
      // 2026-12-01 (chủ dự án: "Thêm trường Ca xe, chọn 1 trong 3 option: 1, 2, 3", "để trước ô Xe bổ túc")
      { key: "vehicleShift", label: "Ca xe", w: 64, kind: "vshift" },
      { key: "isTraineeVehicle", label: "Xe bổ túc", w: 70, kind: "check" },
      { key: "isRainyDay", label: "Ngày mưa", w: 70, kind: "check" },
      // Hệ số CTNB (2026-12-24, chủ dự án: "Thêm trường Hệ số CTNB vào Nhập liệu Vận tải, để sau cột Ngày mưa")
      { key: "ctnbDeviationCoefficient", label: "Hệ số chênh lệch CTNB", w: 90, kind: "num" },
      { key: "initialFuel", label: "NL tồn đầu", w: 90, kind: "num" },
      { key: "finalFuel", label: "NL tồn cuối", w: 90, kind: "num" },
      { key: "receivedFuel", label: "NL lĩnh", w: 90, kind: "num" },
      { key: "auto_fuelUsed", label: "NL sử dụng", w: 90, kind: "auto" },
      { key: "operatorBadgeNo", label: "Thẻ lương", w: 110, kind: "combo", opts: operatorOpts },
      { key: "auto_operatorName", label: "Nhân viên", w: 150, kind: "auto" },
      // 2026-12-03 (chủ dự án): "Đơn vị QLTB > ĐVQL máy" (đơn vị quản lý MÁY XÚC), "Đơn vị > ĐVQL xe" (đơn vị quản lý XE)
      { key: "auto_operatorUnit", label: "ĐVQL xe", w: 130, kind: "auto" },
      { key: "auto_vehicleUnit", label: "ĐVQL máy", w: 130, kind: "auto" },
      { key: "auto_benchGroup", label: "Nhóm tầng nhận tải", w: 120, kind: "auto" },
      { key: "auto_vehicleType", label: "Chủng loại xe", w: 120, kind: "auto" },
      { key: "auto_seamGroup", label: "Nhóm vỉa", w: 130, kind: "auto" },
      { key: "auto_cargoGroup", label: "Nhóm hàng", w: 120, kind: "auto" },
    ],
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [areaOptions, md.excavatorCodeOptions, receivingOptions, unloadingOptions, cargoOptions, md.vehicleCodeOptions, operatorOpts],
  );
  // Nút "Hiển thị cột": người dùng tự ẩn/hiện cột (nhớ theo máy); chỉ số cột (dán Excel, điền/chép cột) theo cột ĐANG HIỆN.
  // 2026-12-03 (chủ dự án): "sẽ tạm ẩn những cột này, khi nào cần người dùng sẽ vào nút chỉnh ẩn cột để bật lên, vì những cột
  // này cũng ít khi nhập" — ẩn sẵn Nâng tải bình quân, KL qua cân, Mô hình, Tỷ trọng, Trừ vơi. Đổi khoá (.v3 — thêm Roda, Xe bổ túc, Ngày mưa) để áp cho cả máy đã từng chỉnh.
  const [hiddenCols, setHiddenCols] = useHiddenColumns("tk.flatEntry.transport.hiddenCols.v3", TRANSPORT_DEFAULT_HIDDEN);
  // 2026-12-04: kéo thả tiêu đề đổi THỨ TỰ cột, lưu theo TÀI KHOẢN (xem FlatColumnOrder.tsx)
  const colOrder = useFlatColumnOrder("transport-flat-entry", isOpen);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const orderedCols = useMemo(() => colOrder.ordered(allCols), [allCols, colOrder.saved]);
  const orderedKeys = useMemo(() => orderedCols.map((c) => c.key), [orderedCols]);
  const cols = useMemo(() => visibleColumns(orderedCols, hiddenCols), [orderedCols, hiddenCols]);
  // 2026-12-09 (chủ dự án: rà soát biểu Tạo mới phải có ô điều chỉnh hàng/cột): kéo mép tiêu đề đổi độ rộng cột + chọn chiều cao
  // hàng (FlatTableLayout.tsx). Chỉ GHI ĐÈ bề rộng hiển thị theo khoá cột — `cols`/thứ tự/ẩn cột/dán Excel không đổi.
  const colW = useFlatColumnWidths("tk.flatEntry.transport.colWidths.v1");
  const [rowDensity, setRowDensity] = useFlatRowDensity("tk.flatEntry.transport.rowDensity.v1");
  const totalW = 44 + 70 + cols.reduce((n, c) => n + colW.widthOf(c.key, c.w), 0);

  // Nhiên liệu và Thẻ lương theo ĐẦU XE (không theo từng chuyến): 1 xe có nhiều chuyến khác điểm nhận/dỡ tải → nhiều dòng chuyến,
  // nhưng chỉ DÒNG ĐẦU của xe (cùng ngày, ca, số xe) nhập nhiên liệu + thẻ lương; các dòng sau hiện lại giá trị đó, không sửa.
  const groupKeyOf = (r: FlatRow) => {
    const v = r.vehicleNo.trim().toLowerCase();
    return v ? `${r.year}|${r.month}|${r.day}|${r.shift}|${v}` : `solo:${r._id}`;
  };
  const leaderIdx = useMemo(() => {
    const first = new Map<string, number>();
    return rows.map((r, i) => {
      const k = groupKeyOf(r);
      if (!first.has(k)) first.set(k, i);
      return first.get(k)!;
    });
  }, [rows]);
  const PER_VEHICLE = ["initialFuel", "finalFuel", "receivedFuel", "operatorBadgeNo"];

  /** Giá trị cột tự động của một dòng (tra từ danh mục). */
  const autoOf = (row: FlatRow, key: string, lead: FlatRow = row): string => {
    const r = ["auto_fuelUsed", "auto_operatorName", "auto_operatorUnit"].includes(key) ? lead : row; // theo đầu xe
    switch (key) {
      case "auto_fuelUsed": {
        const any = r.initialFuel.trim() || r.finalFuel.trim() || r.receivedFuel.trim();
        return any ? String(computeFuelUsed({ initialFuel: Number(r.initialFuel) || 0, receivedFuel: Number(r.receivedFuel) || 0, finalFuel: Number(r.finalFuel) || 0 })) : "";
      }
      case "auto_operatorName":
        return md.getOperatorDetails(r.operatorBadgeNo).operatorName;
      case "auto_operatorUnit": // ĐVQL xe
        return md.getVehicleDetails(r.vehicleNo).vehicleManagementUnit;
      case "auto_vehicleUnit": // ĐVQL máy — theo máy xúc của dòng
        return md.getExcavatorDetails(row.excavatorEquipment).excavatorManagementUnit;
      case "auto_vehicleType":
        return md.getVehicleDetails(r.vehicleNo).vehicleType;
      case "auto_seamGroup":
        return r.pickupLocation ? (findByCode(rawReceivingPoints, r.pickupLocation)?.seamGroupName ?? "") : "";
      case "auto_cargoGroup":
        // Nhóm hàng theo Chủng loại hàng (nhập mã "Nomin." hay tên "Đất nổ mìn" đều được)
        return r.cargoType ? md.getCargoGroupDetails(idOfCode(rawCargoTypes, r.cargoType)) : "";
      default:
        // Nhóm tầng nhận tải — công thức dùng chung với máy chủ (xem shared/floorGroup.ts)
        return receivingFloorGroup(r.pickupBench, findByCode(rawExcavationAreas, r.excavationArea) as { areaGroup?: string; code?: string } | undefined);
    }
  };

  // ── Lọc theo cột (2026-12-04, chủ dự án: "thêm cho tôi nút lọc ở từng cột trong biểu nhập liệu") — xem shared/flatRowFilter.ts
  const colByKey = useMemo(() => new Map(allCols.map((c) => [c.key, c])), [allCols]);
  const rowErrors = useFlatRowErrors();
  const rowFilter = useFlatRowFilter(rows, (r, i, key) => {
    if (key === ERROR_FILTER_KEY) return rowErrors.filterValue(r._id);
    const c = colByKey.get(key);
    if (!c) return "";
    const lead = rows[leaderIdx[i]] ?? r;
    // nhiên liệu + thẻ lương theo đầu xe: dòng sau của cùng xe lọc theo giá trị dòng đầu
    return flatCellText(PER_VEHICLE.includes(key) ? lead : r, c, () => autoOf(r, key, lead));
  });
  useEffect(() => {
    if (isOpen) {
      rowFilter.clear();
      rowErrors.clear();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen]);

  // ── Thao tác dòng ───────────────────────────────────────────────────────────────────
  // lỗi theo dòng được kiểm lại TỰ ĐỘNG mỗi khi bảng đổi (xem "Kiểm ngay khi nhập") nên sửa ô không cần tự bỏ tô đỏ
  const setCell = useCallback((id: string, key: string, v: string) => setRows((prev) => prev.map((r) => (r._id === id ? { ...r, [key]: v } : r))), []);
  const addRow = useCallback(() => {
    // dòng mới kế thừa Năm/Tháng/Ngày/Ca của dòng cuối cho đỡ phải chọn lại
    setRows((prev) => {
      const last = prev[prev.length - 1];
      return [...prev, newRow(last ? { year: last.year, month: last.month, day: last.day, shift: last.shift } : {})];
    });
    setTimeout(() => bottomRef.current?.scrollIntoView({ behavior: "smooth" }), 60);
  }, []);
  const copyRow = (id: string) =>
    setRows((prev) => {
      const i = prev.findIndex((r) => r._id === id);
      if (i < 0) return prev;
      const next = [...prev];
      // dòng chuyến thứ hai của cùng xe: nhiên liệu + thẻ lương theo dòng đầu nên để trống ở bản sao
      next.splice(i + 1, 0, { ...prev[i], _id: uid(), initialFuel: "", finalFuel: "", receivedFuel: "", operatorBadgeNo: "" });
      return next;
    });
  const removeRow = (id: string) => setRows((prev) => (prev.length <= 1 ? [newRow()] : prev.filter((r) => r._id !== id)));

  // ── Nhập liệu thông minh: các dòng dán nối thẳng vào bảng ─────────────────────────────
  const smartOptions = useMemo(
    () =>
      buildSmartOptions("transport", {
        shiftOptions: md.shiftOptions,
        excavatorOptions: md.excavatorOptions,
        vehicleOptions: md.vehicleOptions,
        operatorOptions: md.operatorOptions,
        cargoTypeOptions: md.cargoTypeOptions,
        excavationAreaOptions: md.excavationAreaOptions,
        receivingPointOptions: md.receivingPointOptions,
        unloadingPointOptions: md.unloadingPointOptions,
      }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [md.shiftOptions, md.excavatorOptions, md.vehicleOptions, md.operatorOptions, md.cargoTypeOptions, md.excavationAreaOptions, md.receivingPointOptions, md.unloadingPointOptions],
  );
  const handleSmartAdd = (src: Record<string, string>[]) => {
    const added = src.map((s) => {
      const ls = parseLoadStatus(s.loadStatus ?? "");
      const int = (v?: string) => ((v ?? "").trim() ? String(Number(v!.trim().replace(",", "."))) : "");
      return newRow({
        ...Object.fromEntries(VALUE_KEYS.map((k) => [k, (s[k] ?? "").trim()])),
        excavationArea: withDefaultExcavationArea(s.excavationArea),
        year: int(s.year),
        month: int(s.month),
        day: int(s.day),
        shift: s.shift ?? "",
        loadStatus: ls.loadStatus,
        loadStatusNote: ls.loadStatusNote,
        vehicleShift: normVehicleShift(s.vehicleShift) ?? (s.vehicleShift ?? "").trim(),
        isTraineeVehicle: truthy(s.isTraineeVehicle) ? "1" : "",
        isRainyDay: truthy(s.isRainyDay) ? "1" : "",
      });
    });
    normalizeVehicleGroups(added);
    // bỏ dòng trống mặc định chưa nhập gì rồi nối các dòng dán vào
    setRows((prev) => [...(prev.length === 1 && isBlank(prev[0]) ? [] : prev), ...added]);
    toast.success(`Đã thêm ${added.length} dòng vào bảng. Kiểm tra lại rồi bấm Lưu.`);
  };

  // ── DÁN thẳng vào bảng (Ctrl+V nhiều ô/nhiều dòng copy từ Excel): điền từ ô đang đứng, tự THÊM DÒNG cho đủ số dòng dán ──
  // Các ô cách nhau bằng Tab, dòng cách nhau bằng xuống dòng; thứ tự cột dán = thứ tự cột ĐANG HIỆN của bảng (cột tự động xám
  // KHÔNG chiếm chỗ — chỉ đổ vào cột nhập liệu, xem pasteColumnsFrom; 2026-12-03 lỗi không nhận Số thẻ lương).
  // Bắt sự kiện dán: MỘT chỗ duy nhất (window, pha capture) — xem useEffect "onDocPaste" bên dưới.
  /** Điền lưới dán `text` bắt đầu từ ô `td` (dòng/cột lấy từ data-r/data-c). Dùng chung cho dán vào ô nhập và dán khi đang đứng ở ô CHỌN (Năm/Tháng/Ngày/Ca…). */
  const doPaste = (text: string, td: HTMLElement) => {
    const r0 = Number(td.dataset.r);
    const c0 = Number(td.dataset.c);
    const target = pasteColumnsFrom(cols, c0);
    const grid = text.split("\n").map((l) => l.split("\t").map((c) => c.trim()));
    // khớp ô chọn theo MÃ hoặc TÊN (lib/optionMatch — 2026-12-05: bỏ dấu, hoa thường, dấu chấm cuối); tên trùng nhiều mã hoặc
    // không khớp thì giữ nguyên chữ dán để ô báo lỗi
    const canon = (opts: Col["opts"], v: string) => canonicalOption(opts ?? [], v);
    const patchOf = (c: Col, v: string): Partial<FlatRow> => {
      switch (c.kind) {
        case "year":
          return { year: v };
        case "month":
        case "day":
          return { [c.key]: /^\d+$/.test(v) ? String(Number(v)) : v };
        case "shift": {
          const k = v.toLowerCase().replace(/^ca\s+/, "");
          return { shift: md.shiftOptions.find((o) => o.value.toLowerCase() === k || o.label.toLowerCase() === v.toLowerCase())?.value ?? v };
        }
        case "combo":
          return { [c.key]: c.key === "operatorBadgeNo" ? resolveBadge(md.rawUsers, v) : canon(c.opts, v) };
        case "load": {
          const ls = parseLoadStatus(v);
          return { loadStatus: ls.loadStatus, loadStatusNote: ls.loadStatusNote };
        }
        case "check":
          return { [c.key]: truthy(v) ? "1" : "" };
        case "vshift":
          return { [c.key]: normVehicleShift(v) ?? v };
        case "auto":
          return {};
        default:
          return { [c.key]: v };
      }
    };
    const hidden = rowFilter.hidden;
    setRows((prev) => {
      const next = prev.map((r) => ({ ...r }));
      const last = next[next.length - 1];
      // đang lọc: dán lần lượt vào các dòng ĐANG HIỆN (bỏ qua dòng bị ẩn), thiếu thì thêm dòng
      const slots = pasteSlots(prev, r0, grid.length, hidden);
      for (let k = 0; k < slots.extra; k++) next.push(newRow(last ? { year: last.year, month: last.month, day: last.day, shift: last.shift } : {}));
      grid.forEach((line, i) => {
        line.forEach((v, j) => {
          const c = target[j];
          if (c && pasteCellApplies(c.kind, v)) Object.assign(next[slots.indices[i]], patchOf(c, v)); // cột Roda: ô trống = Đủ tải
        });
      });
      normalizeVehicleGroups(next);
      return next;
    });
    toast.success(`Đã dán ${grid.length} dòng vào bảng.`);
  };

  // ── SAO CHÉP cột/dòng ───────────────────────────────────────────────────────────────────
  // Ô đang đứng (để nút "Điền cả cột" biết lấy giá trị ô nào) — ghi lại mỗi lần một ô trong bảng nhận focus.
  const lastFocus = useRef<{ r: number; c: number } | null>(null);
  const wrapRef = useRef<HTMLDivElement>(null);
  // 2026-12-08 (hiệu năng): chỉ dựng dòng đang thấy khi bảng > 80 dòng (components/common/useRowWindow.ts)
  const shownIdx = useMemo(
    () => rows.map((r, i) => (rowFilter.isHidden(r) ? -1 : i)).filter((i) => i >= 0),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [rows, rowFilter.active, rowFilter.hidden],
  );
  const win = useRowWindow(shownIdx.length);
  /** Dòng `i` (chỉ số trong rows) chưa được dựng (ngoài vùng thấy) → cuộn tới để có ô mà đặt con trỏ. */
  const revealRow = (i: number) => {
    const pos = shownIdx.indexOf(i);
    if (pos >= 0) win.ensureVisible(pos);
  };
  const revealRef = useRef(revealRow);
  revealRef.current = revealRow;
  /** Enter trong một ô → xuống ô CÙNG CỘT ở dòng dưới (bỏ qua dòng chỉ xem); đang ở dòng cuối thì tự THÊM DÒNG rồi đứng vào đó. */
  const focusDown = (r: number, c: number) => {
    const root = wrapRef.current;
    const tryFocus = (from: number, upto: number) => {
      for (let rr = from; rr < upto; rr++) {
        const td = root?.querySelector(`td[data-r="${rr}"][data-c="${c}"]`);
        if (!td && win.enabled && rows[rr] && !rowFilter.isHidden(rows[rr])) {
          // dòng dưới chưa dựng (ngoài vùng thấy) → cuộn tới rồi đứng vào
          revealRow(rr);
          setTimeout(() => tryFocus(rr, rr + 1), 50);
          return true;
        }
        const el = td?.querySelector<HTMLElement>("input:not([type=checkbox]),select");
        if (el) {
          el.focus();
          if (el instanceof HTMLInputElement) el.select();
          return true;
        }
      }
      return false;
    };
    if (tryFocus(r + 1, rows.length)) return;
    addRow();
    setTimeout(() => tryFocus(rows.length, rows.length + 1), 80);
  };
  const onCellKeyDown = (e: React.KeyboardEvent<HTMLElement>) => {
    // ô chọn đang mở danh sách tự xử lý Enter (chọn mục) và chặn nổi bọt, nên chỉ tới đây khi Enter không còn việc khác
    if (e.key !== "Enter" || e.shiftKey || e.defaultPrevented) return;
    const t = e.target as HTMLElement;
    if (!/^(INPUT|SELECT)$/.test(t.tagName) || (t as HTMLInputElement).type === "checkbox") return;
    const td = t.closest("td[data-c]") as HTMLElement | null;
    if (!td) return;
    e.preventDefault();
    focusDown(Number(td.dataset.r), Number(td.dataset.c));
  };
  // colMenu/rowMenu = menu "⋯" của cột/dòng; col/row = bước chọn cột/dòng đích khi sao chép
  const [pop, setPop] = useState<{ kind: "colMenu" | "col" | "rowMenu" | "row"; idx: number; x: number; y: number } | null>(null);
  const [popVal, setPopVal] = useState("");
  const openPop = (e: React.MouseEvent<HTMLElement>, kind: "colMenu" | "rowMenu", idx: number) => {
    const b = e.currentTarget.getBoundingClientRect();
    const w = wrapRef.current?.getBoundingClientRect();
    const x = Math.max(4, Math.min(b.left - (w?.left ?? 0), (w?.width ?? 600) - 300));
    setPopVal("");
    setPop({ kind, idx, x, y: b.bottom - (w?.top ?? 0) + 4 });
  };
  const copyable = (c: Col) => c.kind !== "auto" && !PER_VEHICLE.includes(c.key);
  const hasVal = (r: FlatRow, c: Col) => (c.kind === "load" ? true : (r[c.key] ?? "").trim() !== "");
  const keysOf = (c: Col) => (c.kind === "load" ? ["loadStatus", "loadStatusNote"] : [c.key]);

  /** Nhập MỘT ô rồi điền cả cột bằng giá trị đó: lấy ô đang đứng của cột (nếu focus đang ở cột này), không thì ô đầu tiên có giá trị. */
  const fillDown = (ci: number) => {
    const c = cols[ci];
    if (!copyable(c)) return void toast.info("Cột này tự động / theo đầu xe nên không điền cả cột được.");
    const f = lastFocus.current;
    // đang lọc: chỉ điền các dòng ĐANG HIỆN (như Excel)
    const srcIdx = f && f.c === ci && rows[f.r] && !rowFilter.isHidden(rows[f.r]) ? f.r : rows.findIndex((r) => !rowFilter.isHidden(r) && hasVal(r, c));
    if (srcIdx < 0) return void toast.error("Chưa có ô nào của cột này có giá trị để điền.");
    const src = rows[srcIdx];
    const patch = Object.fromEntries(keysOf(c).map((k) => [k, src[k] ?? ""]));
    setRows((prev) => prev.map((r) => (rowFilter.isHidden(r) ? r : { ...r, ...patch })));
    toast.success(`Đã điền cả cột "${c.label}" theo dòng ${srcIdx + 1}${rowFilter.active ? " (các dòng đang hiện)" : ""}.`);
  };
  /** Cột nào chép sang được cột nào: cùng loại, hoặc cùng là ô chữ/số/chọn (chép nguyên giá trị). */
  const compatible = (a: Col, b: Col) => a.kind === b.kind || (["text", "num", "combo"].includes(a.kind) && ["text", "num", "combo"].includes(b.kind));
  const copyColumn = (srcCi: number, dstCi: number) => {
    const s = cols[srcCi];
    const d = cols[dstCi];
    if (!d) return;
    setRows((prev) => prev.map((r) => (rowFilter.isHidden(r) ? r : { ...r, ...(s.kind === "load" ? { loadStatus: r.loadStatus, loadStatusNote: r.loadStatusNote } : { [d.key]: r[s.key] ?? "" }) })));
    toast.success(`Đã chép cột "${s.label}" sang cột "${d.label}"${rowFilter.active ? " (các dòng đang hiện)" : ""}.`);
    setPop(null);
  };
  /** Chép nội dung một dòng sang (các) dòng khác: "3", "3-5" hoặc "2,4,7". Số dòng vượt quá bảng thì tự thêm dòng. Nhiên liệu/thẻ lương theo đầu xe nên không chép. */
  const copyRowTo = (srcI: number, spec: string) => {
    const targets = new Set<number>();
    for (const t of spec.split(/[,;\s]+/).filter(Boolean)) {
      const m = /^(\d+)(?:-(\d+))?$/.exec(t);
      if (!m) return void toast.error(`"${t}" không hợp lệ. Nhập số dòng, vd 3 hoặc 3-5 hoặc 2,4.`);
      const a = Number(m[1]);
      const b = m[2] ? Number(m[2]) : a;
      for (let n = Math.min(a, b); n <= Math.max(a, b) && n <= 2000; n++) if (n >= 1 && n !== srcI + 1) targets.add(n);
    }
    if (targets.size === 0) return void toast.error("Chưa chọn dòng đích nào (khác dòng nguồn).");
    const max = Math.max(...targets);
    setRows((prev) => {
      const next = prev.map((r) => ({ ...r }));
      const last = next[next.length - 1];
      while (next.length < max) next.push(newRow(last ? { year: last.year, month: last.month, day: last.day, shift: last.shift } : {}));
      const src = next[srcI];
      const keep = Object.fromEntries(Object.entries(src).filter(([k]) => k !== "_id" && !PER_VEHICLE.includes(k)));
      for (const n of targets) Object.assign(next[n - 1], keep);
      normalizeVehicleGroups(next);
      return next;
    });
    toast.success(`Đã chép dòng ${srcI + 1} sang ${targets.size} dòng.`);
    setPop(null);
  };

  // ── Lưu: kiểm từng dòng → gom thành phiếu → kiểm schema → gửi hàng loạt ──────────────
  // ── Sửa (2026-12-01, chủ dự án: "đồng bộ form nhập mới và form chỉnh sửa"): CÙNG bảng, lưu theo PHIẾU GỐC ──────────
  /** Dòng → bản ghi cho phần gom phiếu (mã → tên, ngày ISO, tải trọng dạng chữ). */
  const recordOf = (r: FlatRow) => ({
    ...r,
    cargoType: idOfCode(rawCargoTypes, r.cargoType), // 2026-12-08: lưu theo MÃ SỐ, không tra ngược theo tên (tên có thể trùng)
    excavationArea: idOfCode(rawExcavationAreas, r.excavationArea),
    pickupLocation: idOfCode(rawReceivingPoints, r.pickupLocation),
    unloadLocationName: idOfCode(rawUnloadingPoints, r.unloadLocationName),
    operatorBadgeNo: resolveBadge(md.rawUsers, r.operatorBadgeNo),
    workingDate: dateOf(r),
    loadStatus: r.loadStatus === "Khác" ? `Khác (${r.loadStatusNote.trim()})` : r.loadStatus,
  });
  const blankSessionDraft = (): TransportSessionDraft => ({
    _tempId: `sess_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    workingDate: "", shift: "", department: "", vehicleNo: "", equipmentUnit: "", vehicleType: "", trips: [],
    initialFuel: "", receivedFuel: "", finalFuel: "", operatorBadgeNo: "", operatorName: "", operatorUnit: "",
  });
  const sessionsOf = (recs: Record<string, string>[]) =>
    buildTransportSessions(
      recs,
      { getExcavatorDetails: () => ({ excavatorManagementUnit: "" }), getVehicleDetails: md.getVehicleDetails, getOperatorDetails: md.getOperatorDetails, getCargoGroupDetails: md.getCargoGroupDetails },
      blankSessionDraft,
    );
  const mastersAll = () => ({ rawShifts, rawLocations, rawExcavators, rawVehicles, rawUsers, rawCargoTypes, rawDepartments, rawExcavationAreas, rawReceivingPoints, rawUnloadingPoints });
  const requestOf = (s: TransportSessionDraft, label: string): TransportReportRequest => {
    const v = validateTransportSession(s, 0);
    if (!v.success) throw new Error(`${label}: ${v.errorMsg}`);
    return buildTransportReportRequest(s, mastersAll());
  };
  /**
   * KIỂM TỪNG DÒNG trước khi lưu (2026-12-04, chủ dự án: "hiện lỗi ghi rõ dòng nào, thiếu trường gì ra"): báo theo SỐ DÒNG của
   * bảng + TÊN CỘT, đủ mọi dòng lỗi (trước chỉ báo lỗi đầu tiên, theo số "Bản ghi #/chuyến #" của phiếu đã gom). Mỗi dòng được
   * kiểm như một phiếu riêng (cùng schema + tra danh mục như lúc lưu); nhiên liệu/thẻ lương lấy theo dòng đầu của xe và chỉ báo
   * lỗi ở dòng đầu đó.
   */
  const labelOfKeys = (keys: string[]) => (keys[0] === "year" ? "Năm/Tháng/Ngày" : (colByKey.get(keys[0])?.label ?? keys[0]));
  // chuyến đã lưu trong khoảng ngày đang nhập — để báo "Trùng chuyến đã báo"; khi sửa, chuyến của chính phiếu/chuyến đang sửa không tính
  const { index: savedIdx, refresh: refreshSavedIdx } = useSavedTripIndex("transport", rows.map(dateOf), isOpen);
  const ownReportIds = new Set(rows.map((r) => Number(r._reportId)).filter((x) => x > 0));
  const ownTripIds = new Set(rows.map((r) => Number(r._singleTripId)).filter((x) => x > 0));
  /** Dòng kèm nhiên liệu/thẻ lương của dòng đầu cùng xe (như lúc lưu). */
  const withLead = (r: FlatRow, n: number): FlatRow => {
    const lead = rows[leaderIdx[n - 1] ?? n - 1] ?? r;
    return { ...r, ...Object.fromEntries(PER_VEHICLE.map((k) => [k, lead[k] ?? ""])) } as FlatRow;
  };
  /** Khoá "trùng chuyến" của một dòng (theo mã danh mục) — null nếu dòng chưa dựng được phiếu (còn lỗi khác). */
  const tripKeyOf = (r: FlatRow, n: number): string | null => {
    try {
      const [s] = sessionsOf([recordOf(withLead(r, n))]);
      if (!transportSessionDraftSchema.safeParse(s).success) return null;
      const rep = buildTransportReportRequest(s, mastersAll());
      const t = rep.trips?.[0];
      return t ? transportTripKey({ ...rep, ...t, reportDate: String(rep.reportDate) }) : null;
    } catch {
      return null;
    }
  };
  /** Dòng mới trùng chuyến đã báo → id chuyến sẽ cập nhật số liệu mới (xem planDuplicates). */
  const duplicatePlanOf = (filled: { r: FlatRow; n: number }[]) =>
    planDuplicates(
      filled.map(({ r, n }) => ({ id: r._id, key: tripKeyOf(r, n), isNew: !r._sKey })),
      savedIdx,
      (x) => ownReportIds.has(x.reportId) || ownTripIds.has(x.tripId),
    );
  const rowErrorsOf = (filled: { r: FlatRow; n: number }[]): RowErrors[] => {
    return filled
      .map(({ r, n }) => {
        const i = n - 1;
        const p: RowProblem[] = [];
        // 2026-12-05 mẫu báo lỗi chung (FlatRowErrors): ô TRỐNG = "thiếu" (chỉ báo khi Xác nhận); ô có chữ mà sai = báo ngay
        const dateBlank = !r.year.trim() || !r.month.trim() || !r.day.trim();
        if (!dateOf(r))
          p.push({
            keys: dateBlank ? (["year", "month", "day"] as const).filter((k) => !r[k].trim()) : ["year", "month", "day"],
            msg: dateBlank ? `thiếu ${(["year", "month", "day"] as const).filter((k) => !r[k].trim()).map((k) => ({ year: "Năm", month: "Tháng", day: "Ngày" })[k]).join("/")}` : "Năm/Tháng/Ngày không hợp lệ",
            missing: dateBlank,
          });
        if (!r.shift.trim()) p.push({ keys: ["shift"], msg: "thiếu Ca" });
        if (!r.vehicleNo.trim()) p.push({ keys: ["vehicleNo"], msg: "thiếu Số xe" });
        if (!r.cargoType.trim()) p.push({ keys: ["cargoType"], msg: "thiếu Chủng loại hàng" });
        if (r.tripCount.trim() && !(Number(r.tripCount) >= 0)) p.push({ keys: ["tripCount"], msg: "Số chuyến không được âm" });
        if (normVehicleShift(r.vehicleShift) === null) p.push({ keys: ["vehicleShift"], msg: `Ca xe chỉ nhập số 1, 2 hoặc 3 (đang là «${r.vehicleShift}»)` });
        if (r.loadStatus === "Khác" && !/^\d+\/[1-9]\d*$/.test(r.loadStatusNote.trim().replace(/\s+/g, "")))
          p.push({ keys: ["loadStatus"], msg: `${LOAD_COLUMN_LABEL} "Khác" cần ghi dạng x/y (vd 1/2)` });
        // ô CHỌN theo danh mục mà giá trị (gõ/dán) không có trong danh mục → ô đó "chưa nhận" dữ liệu (2026-12-04)
        for (const c of allCols) {
          if (c.kind !== "combo" || c.key === "operatorBadgeNo" || !(c.opts?.length)) continue;
          // 2026-12-05: nhận theo MÃ hoặc TÊN — chỉ báo khi không có trong danh mục hoặc tên trùng nhiều mã (lib/optionMatch)
          const msg = comboProblem(c.label, c.opts ?? [], r[c.key] ?? "");
          if (msg) p.push({ keys: [c.key], msg });
        }
        const has = (k: string) => p.some((x) => x.keys?.includes(k));
        try {
          const li = leaderIdx[i] ?? i;
          const lead = rows[li] ?? r;
          const follower = li !== i;
          const [s] = sessionsOf([recordOf({ ...r, ...Object.fromEntries(PER_VEHICLE.map((k) => [k, lead[k] ?? ""])) })]);
          const res = transportSessionDraftSchema.safeParse(s);
          if (!res.success) {
            for (const iss of res.error.issues) {
              const f = [...iss.path].reverse().find((x): x is string => typeof x === "string");
              if (follower && f && PER_VEHICLE.includes(f)) continue; // báo ở dòng đầu của xe
              const keys = f ? ISSUE_KEYS[f] : undefined;
              if (keys?.some(has)) continue; // ô này đã có lỗi ở trên
              if (f === "cargoGroup" && r.cargoType.trim())
                // lỗi DANH MỤC (không phải ô trống) → báo ngay
                p.push({ keys, msg: `thiếu Nhóm hàng — Chủng loại hàng «${r.cargoType}» chưa được gán Nhóm hàng trong danh mục`, missing: false });
              else if (f === "operatorBadgeNo") p.push({ keys, msg: "thiếu Thẻ lương" });
              else p.push(keys ? problemOf(labelOfKeys(keys), stripLocation(iss.message), keys) : { msg: stripLocation(iss.message) });
            }
          } else if (p.length === 0) {
            try {
              buildTransportReportRequest(s, mastersAll());
            } catch (err) {
              const m = stripLocation(err instanceof Error ? err.message : String(err));
              const hit = BUILD_KEYS.find(([re]) => re.test(m));
              if (!(follower && hit?.[1][0] === "operatorBadgeNo")) p.push({ keys: hit?.[1], msg: m });
            }
          }
        } catch (err) {
          if (p.length === 0) p.push({ msg: stripLocation(err instanceof Error ? err.message : String(err)) });
        }
        const where = [r.vehicleNo.trim() && `xe ${r.vehicleNo.trim()}`, r.day && r.month && `${r.day}/${r.month}`, r.shift && `ca ${r.shift}`].filter(Boolean).join(", ");
        return { id: r._id, n, where, problems: uniqProblems(p) };
      })
      .filter((e) => e.problems.length > 0);
  };

  // ── Kiểm ngay khi nhập (2026-12-04, chủ dự án: "hàng nào chưa nhận dữ liệu thì bạn bôi đỏ + hiện lỗi lên"): mỗi khi bảng đổi
  // (gõ, dán, điền cột, nhập thông minh) — sau 300ms ngừng gõ — kiểm lại mọi dòng đã nhập: tô đỏ ô thiếu/sai + khung lỗi trên
  // bảng. Chờ danh mục tải xong (chưa có danh mục thì mọi giá trị đều "không có trong danh mục").
  const catalogsReady = rawShifts.length > 0 && rawVehicles.length > 0 && rawCargoTypes.length > 0;
  const catalogSig = [rawShifts, rawVehicles, rawCargoTypes, rawExcavators, rawUsers, rawExcavationAreas, rawReceivingPoints, rawUnloadingPoints].map((l) => l.length).join("|");
  // Đổi khi DANH MỤC đổi (cột tự tính — tên nhân viên, ĐVQL, nhóm hàng… — tra từ các danh mục này) → dòng ghi nhớ vẽ lại (2026-12-08)
  const rowCtx = useMemo(
    () => ({}),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [rawShifts, rawVehicles, rawCargoTypes, rawExcavators, rawUsers, rawExcavationAreas, rawReceivingPoints, rawUnloadingPoints],
  );
  useEffect(() => {
    if (!isOpen || !catalogsReady) return;
    const t = setTimeout(() => {
      rowErrors.live(rowErrorsOf(rows.map((r, i) => ({ r, n: i + 1 })).filter(({ r }) => !isBlank(r))));
    }, 300);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen, rows, catalogsReady, catalogSig]);

  /** Dòng mới trùng chuyến đã báo → cập nhật số liệu mới vào chuyến đó (2026-12-08) — gọi API sửa chuyến như "sửa 1 chuyến". */
  const updateApprovedTrips = async (list: { tripId: number; r: FlatRow; n: number }[]) => {
    for (const { tripId, r, n } of list) {
      const [s] = sessionsOf([recordOf(withLead(r, n))]);
      const req = buildTransportReportRequest(s, mastersAll());
      await updateTransportTrip(tripId, {
          ...buildTransportTripRequestItem(s.trips[0], mastersAll()),
          reportDate: req.reportDate || undefined,
          shiftId: req.shiftId ?? undefined,
          vehicleId: req.vehicleId ?? undefined,
          employeeId: req.employeeId ?? undefined,
          fuelBeginning: req.fuelBeginning ?? null,
          fuelEnding: req.fuelEnding ?? null,
          fuelReceived: req.fuelReceived ?? null,
      });
    }
    refreshAfterTripUpdates(list.length);
  };

  const saveEdit = async (filled: { r: FlatRow; n: number }[], approved: { tripId: number; r: FlatRow; n: number }[] = []) => {
    const tripUpdates: { tripId: number; s: TransportSessionDraft }[] = [];
    const updates: TransportReportBulkUpdateItem[] = [];
    const creates: TransportReportRequest[] = [];
    try {
      const byOrigin = new Map<string, { r: FlatRow; n: number }[]>();
      const fresh: { r: FlatRow; n: number }[] = [];
      for (const x of filled) {
        if (x.r._sKey) byOrigin.set(x.r._sKey, [...(byOrigin.get(x.r._sKey) ?? []), x]);
        else fresh.push(x);
      }
      for (const g of byOrigin.values()) {
        const label = `Dòng ${g[0].n}`;
        if (g[0].r._singleTripId) {
          // "sửa 1 chuyến": dòng đầu → API sửa chuyến (kèm Ngày/Ca/Xe/Thẻ lương để máy chủ chuyển sang đúng phiếu); dòng thêm → phiếu mới
          const [s] = sessionsOf([recordOf(g[0].r)]);
          requestOf(s, label); // kiểm trước
          tripUpdates.push({ tripId: Number(g[0].r._singleTripId), s });
          sessionsOf(g.slice(1).map(({ r }) => recordOf(r))).forEach((x) => creates.push(requestOf(x, label)));
          continue;
        }
        // phiếu: phần cùng Ngày/Ca/Xe với phiếu gốc → cập nhật phiếu; phần tách ra khác Ngày/Ca/Xe → phiếu mới
        sessionsOf(g.map(({ r }) => recordOf(r))).forEach((s, k) => {
          const p = requestOf(s, label);
          if (k === 0 && g[0].r._reportId) updates.push({ id: Number(g[0].r._reportId), data: p });
          else creates.push(p);
        });
      }
      sessionsOf(fresh.map(({ r }) => recordOf(r))).forEach((s, i) => creates.push(requestOf(s, `Phiếu mới #${i + 1}`)));
    } catch (err) {
      return void toast.error(err instanceof Error ? err.message : "Dữ liệu không hợp lệ");
    }
    setSaving(true);
    try {
      await updateApprovedTrips(approved);
      for (const { tripId, s } of tripUpdates) {
        const req = buildTransportReportRequest(s, mastersAll());
        await updateTransportTrip(tripId, {
            ...buildTransportTripRequestItem(s.trips[0], mastersAll()),
            reportDate: req.reportDate || undefined,
            shiftId: req.shiftId ?? undefined,
            vehicleId: req.vehicleId ?? undefined,
            employeeId: req.employeeId ?? undefined,
            fuelBeginning: req.fuelBeginning ?? null,
            fuelEnding: req.fuelEnding ?? null,
            fuelReceived: req.fuelReceived ?? null,
        });
      }
      refreshAfterTripUpdates(tripUpdates.length);
      if (updates.length === 1) await updateReportMutation.mutateAsync({ id: updates[0].id, payload: updates[0].data });
      else if (updates.length > 1) await bulkUpdateReportMutation.mutateAsync(updates);
      if (creates.length === 1) await createMutation.mutateAsync(creates[0]);
      else if (creates.length > 1) await bulkCreateMutation.mutateAsync(creates);
      toast.success(`Đã cập nhật ${filled.length + approved.length} dòng — Đối chiếu và Báo chuyến tự cập nhật theo.${updatedNote(approved.length)}`);
      refreshSavedIdx();
      onSuccess();
      onClose();
    } catch (err) {
      const msg = (err as { response?: { data?: { message?: string } } }).response?.data?.message ?? (err instanceof Error ? err.message : "Lỗi kết nối máy chủ API");
      toast.error(`Cập nhật thất bại: ${msg}`);
    } finally {
      setSaving(false);
    }
  };

  const handleSave = async (andAddNew: boolean) => {
    const filled = rows.map((r, i) => ({ r, n: i + 1 })).filter(({ r }) => !isBlank(r));
    if (filled.length === 0) {
      toast.error("Chưa nhập dòng nào!");
      return;
    }
    // kiểm TẤT CẢ các dòng, báo theo số dòng + tên cột (khung đỏ phía trên bảng, ô lỗi tô đỏ)
    const errs = rowErrorsOf(filled);
    rowErrors.submit(errs); // báo đủ (kể cả ô thiếu) + nháy đỏ
    if (errs.length > 0) {
      const e0 = errs[0];
      return void toast.error(
        errs.length === 1
          ? `Dòng ${e0.n}: ${e0.problems.map((p) => p.msg).join("; ")} — chưa lưu.`
          : `${errs.length} dòng có lỗi (dòng ${errs.slice(0, 5).map((e) => e.n).join(", ")}${errs.length > 5 ? ", …" : ""}) — chưa lưu. Xem danh sách lỗi phía trên bảng.`,
      );
    }
    // 2026-12-08: dòng mới trùng chuyến đã báo → CẬP NHẬT số liệu mới vào chuyến đó, không tạo chuyến thứ hai (nhiên liệu/thẻ
    // lương của xe vẫn lấy từ dòng đầu của xe — chép sang các dòng còn lại trước khi tách)
    const plan = duplicatePlanOf(filled);
    const approved: { tripId: number; r: FlatRow; n: number }[] = [];
    for (const { r, n } of filled) {
      const tripId = plan.get(r._id);
      if (tripId != null) approved.push({ tripId, r, n });
    }
    const rest = approved.length === 0 ? filled : filled.filter(({ r }) => !plan.has(r._id)).map(({ r, n }) => ({ r: withLead(r, n), n }));
    if (isEdit) return void saveEdit(rest, approved);
    const records = rest.map(({ r }) => ({
      ...r,
      // tra theo MÃ rồi đổi sang TÊN cho phần lưu (đang tra theo tên)
      cargoType: idOfCode(rawCargoTypes, r.cargoType), // 2026-12-08: lưu theo MÃ SỐ, không tra ngược theo tên (tên có thể trùng)
      excavationArea: idOfCode(rawExcavationAreas, r.excavationArea),
      pickupLocation: idOfCode(rawReceivingPoints, r.pickupLocation),
      unloadLocationName: idOfCode(rawUnloadingPoints, r.unloadLocationName),
      operatorBadgeNo: resolveBadge(md.rawUsers, r.operatorBadgeNo),
      workingDate: dateOf(r),
      loadStatus: r.loadStatus === "Khác" ? `Khác (${r.loadStatusNote.trim()})` : r.loadStatus,
    }));
    const blankSession = (): TransportSessionDraft => ({
      _tempId: `sess_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      workingDate: "",
      shift: "",
      department: "",
      vehicleNo: "",
      equipmentUnit: "",
      vehicleType: "",
      trips: [],
      initialFuel: "",
      receivedFuel: "",
      finalFuel: "",
      operatorBadgeNo: "",
      operatorName: "",
      operatorUnit: "",
    });
    const sessions = buildTransportSessions(
      records,
      { getExcavatorDetails: () => ({ excavatorManagementUnit: "" }), getVehicleDetails: md.getVehicleDetails, getOperatorDetails: md.getOperatorDetails, getCargoGroupDetails: md.getCargoGroupDetails },
      blankSession,
    );
    const masters = { rawShifts, rawLocations, rawExcavators, rawVehicles, rawUsers, rawCargoTypes, rawDepartments, rawExcavationAreas, rawReceivingPoints, rawUnloadingPoints };
    const payloads: TransportReportRequest[] = [];
    for (let i = 0; i < sessions.length; i++) {
      const v = validateTransportSession(sessions[i], i);
      if (!v.success) return void toast.error(v.errorMsg);
      try {
        payloads.push(buildTransportReportRequest(sessions[i], masters));
      } catch (err) {
        return void toast.error(`Phiếu #${i + 1}: ${err instanceof Error ? err.message : "Dữ liệu không hợp lệ"}`);
      }
    }
    setSaving(true);
    try {
      await updateApprovedTrips(approved);
      if (payloads.length === 1) await createMutation.mutateAsync(payloads[0]);
      else if (payloads.length > 1) await bulkCreateMutation.mutateAsync(payloads);
      toast.success(`Đã lưu ${filled.length} dòng (${payloads.length} phiếu) — đã vào Đối chiếu, xem ở trang Báo chuyến.${updatedNote(approved.length)}`);
      draft.clear();
      refreshSavedIdx();
      onSuccess();
      if (andAddNew) setRows([newRow()]);
      else onClose();
    } catch (err) {
      const msg = (err as { response?: { data?: { message?: string } } }).response?.data?.message ?? (err instanceof Error ? err.message : "Lỗi kết nối máy chủ API");
      toast.error(`Tạo mới thất bại: ${msg}`);
    } finally {
      setSaving(false);
    }
  };

  // Ô CHỌN (Năm, Tháng, Ngày, Ca…) là <select> nên không nhận sự kiện dán → bắt ở cấp tài liệu: đang đứng trong một ô của bảng thì dán nhiều ô/nhiều dòng bắt đầu từ đúng ô đó (kể cả cột Năm)
  const pasteRef = useRef(doPaste);
  pasteRef.current = doPaste;
  useEffect(() => {
    if (!isOpen) return;
    // 2026-12-03 (chủ dự án: "lúc ấn paste, lúc ấn paste as plain text mới được"): MỘT điểm bắt dán duy nhất ở pha capture của
    // window (chạy TRƯỚC mọi xử lý dán khác) — Ctrl+V từ Excel (clipboard có cả ảnh + HTML) và "dán dạng văn bản thuần" đi cùng
    // một đường doPaste, chỉ lấy phần chữ (text/plain).
    const onDocPaste = (e: ClipboardEvent) => {
      const wrap = wrapRef.current;
      if (!wrap) return;
      const act = document.activeElement as HTMLElement | null;
      const src = act && wrap.contains(act) ? act : (e.target as HTMLElement | null);
      if (!src || !wrap.contains(src)) return;
      const td = src.closest("td[data-c]") as HTMLElement | null;
      if (!td) return;
      const text = (e.clipboardData?.getData("text/plain") ?? "").replace(/\r/g, "").replace(/\n+$/, "");
      // một ô → để ô tự dán như thường; riêng ô CHỌN <select> (Roda) trình duyệt không dán vào được → điền qua doPaste
      // ô Roda: dán một ô trống (copy ô trống của Excel) = Đủ tải nên cũng đi qua doPaste (2026-12-23)
      if (!/[\t\n]/.test(text) && src.tagName !== "SELECT") return;
      e.preventDefault();
      e.stopImmediatePropagation();
      pasteRef.current(text, td);
    };
    window.addEventListener("paste", onDocPaste, true);
    return () => window.removeEventListener("paste", onDocPaste, true);
  }, [isOpen]);

  // 2026-12-03 (chủ dự án): "Thêm dòng (Enter) khi ấn Enter sẽ thêm dòng", "bỏ nút Lưu & Thêm mới, nút Lưu > Xác nhận"
  useModalShortcuts({ isOpen: isOpen && !smartOpen, mode, onAddTrip: addRow, onSave: handleSave, noSaveAndNew: true, enterAddsRow: true, noSaveHotkey: true });

  // ── Hiển thị ô ─────────────────────────────────────────────────────────────────────
  const cell = "h-8 w-full rounded border border-gray-300 dark:border-gray-700 bg-white dark:bg-gray-900 px-1.5 text-xs outline-none focus:border-blue-500";
  const renderCell = (r: FlatRow, c: Col, idx: number) => {
    const lead = rows[leaderIdx[idx]] ?? r;
    const isFollower = leaderIdx[idx] !== idx;
    // dòng chuyến thứ hai trở đi của cùng xe: nhiên liệu + thẻ lương chỉ hiện lại giá trị của dòng đầu
    // (để TRỐNG và khoá — hiện lại số của dòng đầu làm người nhập tưởng đã nhập nhiều lần)
    if (isFollower && (PER_VEHICLE.includes(c.key) || ["auto_fuelUsed", "auto_operatorName", "auto_operatorUnit"].includes(c.key)))
      return <div className="h-8 rounded bg-gray-100 dark:bg-gray-800 cursor-not-allowed" title="Dùng chung theo dòng đầu của xe này" />;
    const v = r[c.key] ?? "";
    switch (c.kind) {
      case "year":
      case "month":
      case "day":
      case "shift":
        // Ô GÕ có danh sách gợi ý (KHÔNG dùng ô chọn): trình duyệt không cho DÁN vào ô chọn → dán nhiều dòng bắt đầu từ cột Năm phải chạy được
        return (
          <input
            className={`${cell} text-center`}
            list={`tdl-${c.kind}`}
            inputMode={c.kind === "shift" ? undefined : "numeric"}
            value={v}
            onChange={(e) => setCell(r._id, c.key, c.kind === "shift" ? e.target.value.replace(/^\s*ca\s+(?=\d)/i, "") : e.target.value)}
          />
        );
      case "vshift":
        // 2026-12-04 (chủ dự án: "Cột ca xe bạn để nhập số nhé"): ô GÕ SỐ thường, bỏ danh sách gợi ý; chỉ nhận 1/2/3 (CSDL ràng
        // buộc 1–3), số khác tô đỏ + báo lỗi ngay
        return (
          <input
            className={`${cell} text-center ${normVehicleShift(v) === null ? "border-red-500" : ""}`}
            type="text"
            inputMode="numeric"
            autoComplete="off"
            title="Ca xe: nhập số 1, 2 hoặc 3 (để trống nếu không có)"
            value={v}
            onChange={(e) => setCell(r._id, c.key, e.target.value)}
            onBlur={(e) => {
              const n = normVehicleShift(e.target.value);
              if (n !== null && n !== e.target.value) setCell(r._id, c.key, n);
            }}
          />
        );
      case "combo":
        return <ComboboxInput options={c.opts ?? []} value={v} onChange={(x) => setCell(r._id, c.key, x)} placeholder="" />;
      case "num":
        return <input className={`${cell} text-right`} inputMode="decimal" value={v} onChange={(e) => setCell(r._id, c.key, e.target.value)} />;
      case "text":
        return <input className={cell} value={v} onChange={(e) => setCell(r._id, c.key, e.target.value)} />;
      case "check":
        return (
          <div className="flex justify-center">
            <input type="checkbox" className="h-4 w-4" checked={v === "1"} onChange={(e) => setCell(r._id, c.key, e.target.checked ? "1" : "")} />
          </div>
        );
      case "load":
        return (
          <div className="flex gap-1">
            <select className={cell} value={v} onChange={(e) => setRows((prev) => prev.map((x) => (x._id === r._id ? { ...x, loadStatus: e.target.value, loadStatusNote: e.target.value === "Khác" ? x.loadStatusNote : "" } : x)))}>
              {LOAD_STATUS_OPTIONS.map((o) => (
                <option key={o.value} value={o.value}>
                  {o.label}
                </option>
              ))}
            </select>
            {v === "Khác" && <input className={`${cell} w-14 text-center`} placeholder="x/y" value={r.loadStatusNote} onChange={(e) => setCell(r._id, "loadStatusNote", e.target.value)} />}
          </div>
        );
      default:
        return <div className="h-8 flex items-center px-1.5 text-xs text-gray-600 dark:text-gray-300 truncate bg-gray-100 dark:bg-gray-800 rounded">{autoOf(r, c.key, lead)}</div>;
    }
  };

  const filledCount = rows.filter((r) => !isBlank(r)).length;
  const bd = "border-r border-b border-gray-200 dark:border-gray-700";
  /** Bấm một dòng trong danh sách lỗi → cuộn tới dòng đó, đứng vào ô lỗi đầu tiên (đang bị lọc ẩn thì bỏ lọc trước). */
  const jumpToRow = (id: string) => {
    const i = rows.findIndex((r) => r._id === id);
    if (i < 0) return;
    const wasHidden = rowFilter.isHidden(rows[i]);
    if (wasHidden) rowFilter.clear();
    const focusTd = () => {
      const root = wrapRef.current;
      const td = root?.querySelector<HTMLElement>(`td[data-r="${i}"][data-err]`) ?? root?.querySelector<HTMLElement>(`td[data-r="${i}"]`);
      td?.scrollIntoView({ block: "center", inline: "center" });
      td?.querySelector<HTMLElement>("input:not([type=checkbox]),select")?.focus();
    };
    // dòng có thể chưa dựng (bảng > 80 dòng chỉ dựng phần đang thấy) → cuộn tới (bản mới nhất sau khi bỏ lọc) rồi đứng vào ô
    const go = () => {
      revealRef.current(i);
      setTimeout(focusTd, 60);
    };
    if (wasHidden) setTimeout(go, 30);
    else go();
  };

  return (
    <>
      {smartOpen && <SmartEntryDialog kind="transport" options={smartOptions} onAdd={handleSmartAdd} onClose={() => setSmartOpen(false)} />}
      <Dialog open={isOpen && !smartOpen} onOpenChange={(o) => !o && onClose()}>
        <DialogContent
          className="w-[99vw] max-w-[99vw] sm:max-w-[99vw] h-[96vh] max-h-[96vh] flex flex-col p-0 bg-white dark:bg-gray-950 border border-gray-200 dark:border-gray-800 shadow-2xl rounded-xl overflow-hidden"
        >
          <DialogHeader className="flex flex-row items-center justify-between pl-5 pr-32 py-3 border-b border-gray-200 dark:border-gray-800 shrink-0">
            <div className="flex items-center gap-2.5">
              <div className="p-2 rounded-lg bg-blue-100 dark:bg-blue-950 text-blue-700 dark:text-blue-300">
                <Truck className="w-5 h-5" />
              </div>
              <div>
                <DialogTitle className="text-base font-bold">{isEdit ? "Chỉnh sửa nhập liệu vận tải" : "Tạo mới nhập liệu vận tải"}</DialogTitle>
                <p className="text-xs text-gray-500">Nhập nhiều dòng một lúc — mỗi dòng một chuyến; các dòng cùng ngày, ca, số xe, thẻ lương tự gom thành một phiếu khi lưu.</p>
              </div>
            </div>
          </DialogHeader>

          <div className="flex-1 min-h-0 flex flex-col px-5 py-3 gap-2">
            {draft.pending && (
              <DraftBanner
                savedAt={draft.pending.savedAt}
                summary={`${draft.pending.data.filter((r) => !isBlank(r)).length} dòng`}
                onRestore={() => {
                  const d = draft.restore();
                  if (d?.length) setRows(d);
                }}
                onDiscard={draft.discard}
              />
            )}
            <div className="flex items-center justify-between shrink-0">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-xs font-bold text-blue-700 dark:text-blue-400 tracking-widest uppercase">Danh sách chuyến ({filledCount} dòng đã nhập)</span>
                <FlatFilterStatus filter={rowFilter} total={rows.length} />
              </div>
              <div className="flex items-center gap-2">
                <Button variant="outline" size="sm" onClick={addRow} className="h-8 text-xs gap-1.5 border-blue-500 text-blue-700 hover:bg-blue-50 font-semibold">
                  <Plus className="w-3.5 h-3.5" />
                  Thêm dòng (Enter)
                </Button>
                <Button variant="outline" size="sm" onClick={() => setSmartOpen(true)} className="h-8 text-xs gap-1.5 border-amber-500 text-amber-700 hover:bg-amber-50 font-semibold">
                  <Sparkles className="w-3.5 h-3.5" />
                  Nhập liệu thông minh (Ảnh/Excel)
                </Button>
                <ColumnOrderReset show={colOrder.isCustom} onReset={colOrder.reset} />
                <FlatColumnToggle cols={orderedCols} hidden={hiddenCols} onChange={setHiddenCols} />
                <FlatLayoutButton density={rowDensity} onDensity={setRowDensity} colW={colW} columns={cols} />
              </div>
            </div>
            <FlatErrorPanel errors={rowErrors} errorFilter={rowFilter} onJump={jumpToRow} />

            <div ref={wrapRef} data-grid-paste="off" className="relative flex-1 min-h-0 flex flex-col">
              {/* gợi ý cho các ô Năm/Tháng/Ngày/Ca (ô gõ, dán được) */}
              <datalist id="tdl-year">{yearOpts.map((y) => <option key={y} value={y} />)}</datalist>
              <datalist id="tdl-month">{Array.from({ length: 12 }, (_, i) => <option key={i} value={String(i + 1)} />)}</datalist>
              <datalist id="tdl-day">{Array.from({ length: 31 }, (_, i) => <option key={i} value={String(i + 1)} />)}</datalist>
              <datalist id="tdl-shift">{md.shiftOptions.map((o) => <option key={o.value} value={o.value} label={o.label} />)}</datalist>
            <div ref={win.scrollRef} className="flex-1 min-h-0 overflow-auto border border-gray-200 dark:border-gray-700 rounded-lg">
              <FlatLayoutStyle />
              <table className={`border-collapse text-xs ${flatDensityClass(rowDensity)}`} style={{ width: "100%", minWidth: totalW }} /* phủ kín khung khi ít cột (2026-12-16); nhiều cột thì cuộn ngang */>
                <thead className="sticky top-0 z-10">
                  <tr className="bg-blue-500 dark:bg-blue-500 text-white font-bold">
                    <th className={`${bd} px-1 py-2 text-center`} style={{ width: 44 }}>
                      STT
                    </th>
                    <th className={`${bd} px-1 py-2`} style={{ width: 70 }} />
                    {cols.map((c, ci) => (
                      <th key={c.key} {...colOrder.thProps(c.key, orderedKeys)} title="Kéo tiêu đề sang trái/phải để đổi thứ tự cột (lưu theo tài khoản)" className={`${bd} relative h-px px-1.5 py-1.5 text-left align-top ${c.kind === "auto" ? "bg-gray-200/70 dark:bg-gray-800" : ""} ${colOrder.thClass(c.key)}`} style={{ width: colW.widthOf(c.key, c.w) }}>
                        <FlatColResizer colKey={c.key} width={colW.widthOf(c.key, c.w)} layout={colW} />

                        {/* 2026-12-09 (chủ dự án: "các cột phễu lọc nhảy lung tung không thẳng hàng"): nút luôn ở hàng đáy của tiêu đề */}
                        <div className="flex h-full flex-col justify-between gap-1">
                          <span className="leading-tight">
                            {c.label}
                            {c.req && <span className="text-red-500"> *</span>}
                          </span>
                          <span className="flex h-5 items-center gap-1">
                            {copyable(c) && (
                              <button type="button" title="Điền cả cột / sao chép cột…" onClick={(e) => openPop(e, "colMenu", ci)} className="th-icon inline-flex p-0.5 rounded hover:bg-blue-100 text-blue-700 font-normal">
                                <MoreHorizontal className="w-4 h-4" />
                              </button>
                            )}
                            <FlatFilterButton filter={rowFilter} colKey={c.key} title={c.label} container={wrapRef} />
                          </span>
                        </div>
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody
                  ref={win.tbodyRef}
                  onKeyDown={onCellKeyDown}
                  onFocusCapture={(e) => {
                    const td = (e.target as HTMLElement).closest("td[data-c]") as HTMLElement | null;
                    if (td) lastFocus.current = { r: Number(td.dataset.r), c: Number(td.dataset.c) };
                  }}
                >
                  {/* 2026-12-08 (hiệu năng — "chọn 200 dòng ấn chỉnh sửa thì treo và giật"): CHỈ dựng dòng đang thấy (useRowWindow,
                      > 80 dòng) + mỗi dòng GHI NHỚ — gõ một ô chỉ vẽ lại dòng đó. deps: dữ liệu dòng, vị trí, dòng đầu cùng xe (nhiên
                      liệu/thẻ lương theo đầu xe), cột, danh mục, lỗi. */}
                  {win.padTop > 0 && (
                    <tr aria-hidden="true" style={{ height: win.padTop }}>
                      <td colSpan={cols.length + 2} style={{ padding: 0, border: 0 }} />
                    </tr>
                  )}
                  {shownIdx.slice(win.start, win.end).map((i) => { const r = rows[i]; return (
                    <MemoBlock key={r._id} deps={[r, i, rows[leaderIdx[i]], leaderIdx[i] === i, cols, rowCtx, rowErrors.sig(r._id)]}>
                    {() => (
                    <tr data-row="" className="hover:bg-blue-50/40 dark:hover:bg-blue-950/20">
                      {/* mẫu báo lỗi chung (FlatRowErrors.sttProps / cellProps) — dùng chung với bảng Khai thác */}
                      <td {...rowErrors.sttProps(r._id)} className={`${bd} px-1 py-1 text-center ${rowErrors.sttProps(r._id).className}`}>{i + 1}</td>
                      {/* 2026-12-05 (chủ dự án: "đưa icon xóa/sao chép lên đầu dòng"): nút dòng ngay sau STT */}
                      <td className={`${bd} px-1 py-1`}>
                        <div className="flex items-center justify-center gap-1">
                          <button type="button" title="Nhân đôi dòng / chép sang dòng khác…" onClick={(e) => openPop(e, "rowMenu", i)} className="p-1 rounded hover:bg-blue-100 text-blue-700">
                            <MoreHorizontal className="w-4 h-4" />
                          </button>
                          <button type="button" title="Xoá dòng" onClick={() => removeRow(r._id)} className="p-1 rounded hover:bg-red-100 text-red-600">
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </td>
                      {cols.map((c, ci) => {
                        const ep = rowErrors.cellProps(r._id, c.key);
                        return (
                          <td key={c.key} data-r={i} data-c={ci} {...ep} className={`${bd} px-1 py-1 ${ep.className}`}>
                            {renderCell(r, c, i)}
                          </td>
                        );
                      })}
                    </tr>
                    )}
                    </MemoBlock>
                  ); })}
                  {win.padBottom > 0 && (
                    <tr aria-hidden="true" style={{ height: win.padBottom }}>
                      <td colSpan={cols.length + 2} style={{ padding: 0, border: 0 }} />
                    </tr>
                  )}
                </tbody>
              </table>
              <div ref={bottomRef} />
            </div>

            {/* Hộp nhỏ chọn cột/dòng đích khi sao chép */}
            {pop && (
              <>
                <div className="absolute inset-0 z-20" onMouseDown={() => setPop(null)} />
                <div className="absolute z-30 w-72 rounded-lg border border-gray-300 dark:border-gray-700 bg-white dark:bg-gray-900 p-3 shadow-xl text-xs" style={{ left: pop.x, top: pop.y }}>
                  {pop.kind === "colMenu" ? (
                    <div className="flex flex-col gap-1">
                      <button type="button" className="flex items-center gap-2 rounded px-2 py-1.5 text-left hover:bg-blue-50 dark:hover:bg-blue-950/40" onClick={() => { fillDown(pop.idx); setPop(null); }}>
                        <ArrowDown className="w-3.5 h-3.5 text-blue-700" />
                        Điền cả cột theo ô đang chọn
                      </button>
                      <button type="button" className="flex items-center gap-2 rounded px-2 py-1.5 text-left hover:bg-blue-50 dark:hover:bg-blue-950/40" onClick={() => { setPopVal(""); setPop({ ...pop, kind: "col" }); }}>
                        <ArrowRight className="w-3.5 h-3.5 text-blue-700" />
                        Sao chép cả cột sang cột khác…
                      </button>
                    </div>
                  ) : pop.kind === "rowMenu" ? (
                    <div className="flex flex-col gap-1">
                      <button type="button" className="flex items-center gap-2 rounded px-2 py-1.5 text-left hover:bg-blue-50 dark:hover:bg-blue-950/40" onClick={() => { copyRow(rows[pop.idx]._id); setPop(null); }}>
                        <Copy className="w-3.5 h-3.5 text-blue-700" />
                        Nhân đôi dòng (thêm dòng mới bên dưới)
                      </button>
                      <button type="button" className="flex items-center gap-2 rounded px-2 py-1.5 text-left hover:bg-blue-50 dark:hover:bg-blue-950/40" onClick={() => { setPopVal(""); setPop({ ...pop, kind: "row" }); }}>
                        <ClipboardCopy className="w-3.5 h-3.5 text-blue-700" />
                        Chép nội dung sang dòng khác…
                      </button>
                    </div>
                  ) : pop.kind === "col" ? (
                    <>
                      <div className="mb-2 font-semibold">Chép cả cột «{cols[pop.idx].label}» sang cột:</div>
                      <select className={cell} value={popVal} onChange={(e) => setPopVal(e.target.value)}>
                        <option value="">— chọn cột đích —</option>
                        {cols.map((c, ci) =>
                          ci !== pop.idx && copyable(c) && compatible(cols[pop.idx], c) ? (
                            <option key={c.key} value={String(ci)}>
                              {c.label}
                            </option>
                          ) : null,
                        )}
                      </select>
                      <div className="mt-2 flex justify-end gap-2">
                        <Button variant="outline" size="sm" className="h-7 text-xs" onClick={() => setPop(null)}>
                          Huỷ
                        </Button>
                        <Button size="sm" className="h-7 text-xs bg-blue-600 text-white hover:bg-blue-700" disabled={popVal === ""} onClick={() => copyColumn(pop.idx, Number(popVal))}>
                          Sao chép
                        </Button>
                      </div>
                    </>
                  ) : (
                    <>
                      <div className="mb-2 font-semibold">Chép dòng {pop.idx + 1} sang dòng số:</div>
                      <input autoFocus className={cell} placeholder="vd 3  hoặc  3-5  hoặc  2,4,7" value={popVal} onChange={(e) => setPopVal(e.target.value)} onKeyDown={(e) => e.key === "Enter" && copyRowTo(pop.idx, popVal)} />
                      <div className="mt-1 text-[11px] text-gray-500">Số dòng vượt quá bảng thì tự thêm dòng. Nhiên liệu, thẻ lương theo đầu xe nên không chép.</div>
                      <div className="mt-2 flex justify-end gap-2">
                        <Button variant="outline" size="sm" className="h-7 text-xs" onClick={() => setPop(null)}>
                          Huỷ
                        </Button>
                        <Button size="sm" className="h-7 text-xs bg-blue-600 text-white hover:bg-blue-700" disabled={!popVal.trim()} onClick={() => copyRowTo(pop.idx, popVal)}>
                          Sao chép
                        </Button>
                      </div>
                    </>
                  )}
                </div>
              </>
            )}
            </div>
          </div>

          <DialogFooter className="px-5 py-3 border-t border-gray-200 dark:border-gray-800 shrink-0 gap-2">
            <ModalFooterActions
              mode={mode}
              sessionsCount={filledCount}
              isSaving={saving}
              onCancel={onClose}
              onSaveAndNew={() => handleSave(true)}
              onSave={() => handleSave(false)}
              hideSaveAndNew
              saveLabel="Xác nhận" showSaveHotkey={false}
            />
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
};
