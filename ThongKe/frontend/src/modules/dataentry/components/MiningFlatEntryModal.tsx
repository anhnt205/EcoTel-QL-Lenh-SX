import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AlertTriangle, ArrowDown, ArrowRight, ClipboardCopy, Copy, MoreHorizontal, Pickaxe, Plus, Sparkles, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { MemoBlock } from "@/components/common/MemoBlock";
import { createIncrementalPreview } from "../shared/incrementalPreview";
import { useRowWindow } from "@/components/common/useRowWindow";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import api from "@/config/api.config";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "../../../components/ui/dialog.tsx";
import { Button } from "../../../components/ui/button.tsx";
import { ComboboxInput } from "../../../components/ui/combobox-input.tsx";
import { useMasterData } from "@/modules/dataentry/hooks/useMasterData.ts";
import {
  previewExcavationMetrics,
  useBulkCreateExcavationTripReportMutation,
  useBulkUpdateExcavationTripReportMutation,
  useCreateExcavationTripReportMutation,
  updateExcavationTrip,
  useUpdateExcavationTripReportMutation,
  type ExcavationMetricsPreviewItem,
  type ExcavationReportBulkUpdateItem,
  type ExcavationTripMetrics,
  type ExcavationTripReportRequest,
  type ExcavationTripReportTripRequest,
} from "@/modules/dataentry/services/excavationTripReportService.ts";
import { useMiningDraftStore } from "../store/useMiningDraftStore.ts";
import { DraftBanner, useDraft } from "@/lib/useDraft";
import { codeOptions, findByCode, resolveDevice } from "../shared/smartEntryLogic.ts";
import type { MiningSessionDraft } from "./MiningBatchEntryModal.tsx";
import { DEFAULT_EXCAVATION_AREA, LOAD_COLUMN_LABEL, LOAD_RODA, LOAD_STATUS_OPTIONS, enteredByLabel, isRodaStatus, loadStatusToLevel, pasteColumnsFrom, pasteCellApplies } from "../shared/constants.ts";
import { useAuthStore } from "@/stores/authStore";
import { canonicalOption, comboProblem } from "@/lib/optionMatch";
import { ModalFooterActions } from "./ModalFooterActions.tsx";
import { useModalShortcuts } from "../hooks/useModalShortcuts.ts";
import { SmartEntryDialog, buildSmartOptions, parseLoadStatus, resolveBadge } from "./SmartEntryImport.tsx";
import { FlatColumnToggle, useHiddenColumns, visibleColumns } from "./FlatColumnToggle.tsx";
import { flatCellText, pasteSlots } from "../shared/flatRowFilter.ts";
import { FlatFilterButton, FlatFilterStatus, useFlatRowFilter } from "./FlatRowFilter.tsx";
import { stripLocation, uniqProblems, type RowErrors, type RowProblem } from "../shared/flatRowErrors.ts";
import { ERROR_FILTER_KEY, FlatErrorPanel, useFlatRowErrors } from "./FlatRowErrors.tsx";
import { ColumnOrderReset, useFlatColumnOrder } from "./FlatColumnOrder.tsx";
import { FlatColResizer, FlatLayoutButton, FlatLayoutStyle, flatDensityClass, useFlatColumnWidths, useFlatRowDensity } from "./FlatTableLayout.tsx";
import { miningTripKey, planDuplicates, updatedNote, useSavedTripIndex } from "../shared/savedTripDuplicates.ts";

/** Lỗi tra danh mục khi dựng phiếu ("Số xe "…" không có trong danh mục") → cột (để tô đỏ ô) — 2026-12-04. */
const BUILD_KEYS: [RegExp, string[]][] = [
  [/^Số xe/i, ["vehicleNo"]],
  [/^Chủng loại hàng/i, ["material"]],
  [/^Khu vực xúc/i, ["area"]],
  [/^Nơi nhận tải/i, ["receivingPoint"]],
  [/^Nơi dỡ tải/i, ["unloadingPoint"]],
  [/^Ca/i, ["shift"]],
  [/^Máy xúc/i, ["excavator"]],
];

/**
 * Form nhập liệu Khai thác — 2026-11-30 (chủ dự án, chốt cuối: "hiển thị trường nhập như phân loại, theo cách ban đầu" +
 * "hoặc dựa luôn vào chủng loại hàng"): chọn PHÂN LOẠI ở đầu form → bảng hiện trường của Than (phân loại mã THAN) hoặc Đất
 * (mọi phân loại khác); ô Chủng loại hàng chỉ liệt kê hàng cùng loại (Sản phẩm nghiệm thu) nên Phân loại và Chủng loại hàng
 * luôn khớp. TÊN TRƯỜNG ĐÚNG NHƯ CHỦ DỰ ÁN GÕ (xem .factory/context.md #303, #307).
 * Cột xám là TỰ TÍNH (máy chủ tính theo công thức sheet THAN/ĐẤT của Book3.xlsx từ các danh mục: Mô hình, Tỷ trọng,
 * Hệ số đá thải, Hệ số xít, Hệ số tách bùn theo xe, Định mức ca theo máy xúc — xem ThongKe/docs/KHAI_THAC_TU_TINH.md).
 * Dùng CHUNG cho Tạo mới và Chỉnh sửa. Các dòng cùng Ngày, Ca, Máy xúc, Tầng xúc được gom thành một phiếu khi lưu.
 */

type FlatRow = Record<string, string>;
type Kind = "THAN" | "DAT";

const uid = () => `m_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
/** Năm/Tháng tự động lấy theo lịch hiện tại (chỉnh được); Ngày để trống. */
const today = () => {
  const d = new Date();
  return { year: String(d.getFullYear()), month: String(d.getMonth() + 1), day: "" };
};
/** Các ô nhập của dòng. */
const INPUT_KEYS = [
  "vehicleNo", "material", "excavator", "area", "floor", "receivingPoint", "tripCount", "unloadingPoint",
  "surveyFactor", "surveyFactorSoil", "surveyFactorMud", "deduction",
] as const;
/**
 * Khoá ẩn — KHÔNG hiện thành cột: dữ liệu của phiếu cũ (Nơi chất tải, Số thẻ lương, nhiên liệu) mang theo để sửa không mất;
 * `_sKey` = phiếu gốc, `_reportId` = mã phiếu, `_singleTripId` = mã chuyến khi sửa đúng 1 chuyến.
 */
const HIDDEN_KEYS = ["pickupLocation", "operatorBadgeNo", "initialFuel", "finalFuel", "receivedFuel"] as const;
const EDIT_META = ["_sKey", "_reportId", "_singleTripId"] as const;

const newRow = (base: Partial<FlatRow> = {}): FlatRow => ({
  _id: uid(),
  ...today(),
  shift: "",
  ...Object.fromEntries([...INPUT_KEYS, ...HIDDEN_KEYS].map((k) => [k, ""])),
  surveyFactor: "1",
  surveyFactorSoil: "1",
  surveyFactorMud: "1",
  loadStatus: "Đủ tải",
  loadStatusNote: "",
  area: DEFAULT_EXCAVATION_AREA, // 2026-12-03 (chủ dự án): Khu vực xúc mặc định CS, người dùng cần thì chọn lại
  ...base,
});

const isBlank = (r: FlatRow) => ["vehicleNo", "material", "tripCount", "excavator"].every((k) => !(r[k] ?? "").trim());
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
const numOrNull = (s?: string) => {
  const t = (s ?? "").trim().replace(",", ".");
  return t !== "" && !Number.isNaN(Number(t)) ? Number(t) : null;
};
/** Nhóm tầng = IF(K<0; -1+TRUNC((K+1)/15); TRUNC(K/15)) × 15 (sheet THAN/ĐẤT) — tính ngay tại chỗ. */
const floorGroupOf = (floor: string): string => {
  const m = /[-+]?\d+(?:[.,]\d+)?/.exec(floor ?? "");
  if (!m) return "";
  const k = Number(m[0].replace(",", "."));
  const g = k < 0 ? -1 + Math.trunc((k + 1) / 15) : Math.trunc(k / 15);
  return String(g * 15);
};
const fmt = (v: number | null | undefined, digits = 3) =>
  v === null || v === undefined ? "" : Number(v).toLocaleString("vi-VN", { maximumFractionDigits: digits });

type ColKind = "year" | "month" | "day" | "shift" | "combo" | "num" | "text" | "load" | "auto";
interface Col {
  key: string;
  label: string;
  w: number;
  kind: ColKind;
  req?: boolean;
  /** Trường chỉ có ở một Phân loại (Than / Đất) — theo danh sách trường ban đầu của chủ dự án. */
  only?: Kind;
  opts?: (string | { value: string; label: string })[];
}

interface Props {
  isOpen: boolean;
  onClose: () => void;
  onSuccess: () => void;
  /** "edit" = CÙNG bảng, nạp sẵn các phiếu/chuyến đã chọn. */
  mode?: "add" | "edit";
}

interface Classification {
  id: number;
  code: string;
  name: string;
}
/**
 * Loại cột sản lượng theo CHỦNG LOẠI HÀNG (chủ dự án 2026-11-30: "dựa theo Chủng loại hàng để hiển thị tính các cột sản
 * lượng liên quan"): chữ đầu Sản phẩm nghiệm thu S/D = Đất, còn lại = Than (cùng quy tắc tính sản lượng — ProductionKeys).
 */
const kindOfAcceptance = (name?: string | null): Kind | null => {
  const v = (name ?? "").trim();
  if (!v) return null;
  return /^[sd]/i.test(v) ? "DAT" : "THAN";
};
/** Phân loại mã THAN → trường Than; mọi phân loại khác (Đất, BK, BUN…) → trường Đất. */

/** Trải các phiếu đã nạp để sửa thành các dòng (mỗi chuyến một dòng; dữ liệu phiếu cũ mang theo ở khoá ẩn). */
const sessionsToRows = (sessions: MiningSessionDraft[]): FlatRow[] => {
  const out: FlatRow[] = [];
  sessions.forEach((s, si) => {
    const [y, m, d] = (s.workingDate ?? "").split("-");
    const head = {
      year: y ? String(Number(y)) : "",
      month: m ? String(Number(m)) : "",
      day: d ? String(Number(d)) : "",
      shift: String(s.shift ?? ""),
      excavator: s.excavator ?? "",
      floor: s.totalScoops === "" || s.totalScoops == null ? "" : String(s.totalScoops),
      pickupLocation: s.pickupLocation ?? "",
      operatorBadgeNo: s.operatorBadgeNo ?? "",
      initialFuel: s.initialFuel === "" || s.initialFuel == null ? "" : String(s.initialFuel),
      finalFuel: s.finalFuel === "" || s.finalFuel == null ? "" : String(s.finalFuel),
      receivedFuel: s.receivedFuel === "" || s.receivedFuel == null ? "" : String(s.receivedFuel),
      _sKey: String(si),
      _reportId: s.reportId ? String(s.reportId) : "",
      _singleTripId: s.singleTripId ? String(s.singleTripId) : "",
    };
    (s.trips.length ? s.trips : [null]).forEach((t) => {
      const src = t?.src;
      const n = (v?: number | null) => (v === null || v === undefined ? "" : String(v));
      out.push(
        newRow({
          ...head,
          vehicleNo: t?.vehicleNo ?? "",
          tripCount: t && t.tripCount !== "" ? String(t.tripCount) : "",
          material: src?.cargoTypeCode || src?.cargoTypeName || t?.material || "",
          loadStatus: t?.loadStatus || "Đủ tải",
          loadStatusNote: t?.loadStatusNote ?? "",
          area: src?.excavationAreaCode || src?.excavationAreaName || "",
          receivingPoint: src?.receivingPointCode ?? "",
          unloadingPoint: src?.unloadingPointCode ?? "",
          // cột Nơi dỡ tải đã bỏ (2026-12-05) → giữ nguyên id cũ của chuyến khi sửa (kể cả mục đã xoá khỏi danh mục)
          _unloadingPointId: src?.unloadingPointId ? String(src.unloadingPointId) : "",
          surveyFactor: n(src?.surveyFactor) || "1",
          surveyFactorSoil: n(src?.surveyFactorSoil) || "1",
          surveyFactorMud: n(src?.surveyFactorMud) || "1",
          deduction: n(src?.deductionAmount),
          _classificationId: src?.classificationId ? String(src.classificationId) : "",
          _enteredBy: enteredByLabel(src?.createdBySalaryCode, src?.createdByFullName), // cột "Người nhập chuyến" (2026-12-05)
        }),
      );
    });
  });
  return out.length ? out : [newRow()];
};

export const MiningFlatEntryModal: React.FC<Props> = ({ isOpen, onClose, onSuccess, mode = "add" }) => {
  const isEdit = mode === "edit";
  const authUser = useAuthStore((s) => s.user);
  const md = useMasterData({ enabled: isOpen });
  const { rawShifts, rawExcavators, rawVehicles, rawUsers, rawCargoTypes, rawPickupPoints, rawExcavationAreas, rawReceivingPoints, rawUnloadingPoints } = md;

  // Danh mục PHÂN LOẠI — chọn ở đầu form (cách ban đầu); bảng hiện trường theo phân loại, ô Chủng loại hàng chỉ liệt kê
  // hàng cùng loại (Sản phẩm nghiệm thu) → Phân loại và Chủng loại hàng luôn khớp (chủ dự án: "hoặc dựa luôn vào chủng loại hàng")
  const classQ = useQuery({
    queryKey: ["classifications", "all"],
    enabled: isOpen,
    queryFn: async () => {
      const res = await api.get("/classifications", { params: { size: 200 } });
      return ((res.data?.data?.content ?? res.data?.data ?? []) as Classification[]).slice().sort((a, b) => a.id - b.id);
    },
  });
  // 2026-11-30 (chủ dự án: "phân loại chỉ có Than/Đất thôi"): chỉ hiện Phân loại mã THAN / DAT
  const classifications = useMemo(
    () => (classQ.data ?? []).filter((c) => ["THAN", "DAT"].includes((c.code ?? "").trim().toUpperCase())),
    [classQ.data],
  );
  /** Id Phân loại THAN / DAT (để ghi vào chuyến — bảng danh sách hiện cột Phân loại). */
  const classIdOf = (k: Kind | null) => (k ? classifications.find((c) => (c.code ?? "").trim().toUpperCase() === k)?.id ?? null : null);
  /**
   * Loại hàng của một Chủng loại hàng ("chủng loại hàng có phân loại"): Phân loại của NHÓM chủng loại hàng (danh mục Nhóm
   * CLH có trường Phân loại); nhóm chưa gán thì theo Sản phẩm nghiệm thu; null = không xác định.
   */
  const kindOfCargoItem = (c?: { cargoGroupId?: number | null; acceptanceProductName?: string | null }): Kind | null => {
    if (!c) return null;
    const g = (md.rawCargoGroups as { id: number; classificationId?: number | null }[]).find((x) => x.id === c.cargoGroupId);
    const code = (classQ.data ?? []).find((x) => x.id === g?.classificationId)?.code;
    // chỉ nhận phân loại THAN / DAT của nhóm; phân loại khác (BK, BUN…) → theo Sản phẩm nghiệm thu (vd nhóm than_CN gán "BK")
    const up = (code ?? "").trim().toUpperCase();
    if (up === "THAN" || up === "DAT") return up as Kind;
    return kindOfAcceptance(c.acceptanceProductName);
  };
  const cargoKind = (v: string): Kind | null =>
    kindOfCargoItem((v ?? "").trim() ? (findByCode(rawCargoTypes, v) as { cargoGroupId?: number; acceptanceProductName?: string | null } | undefined) : undefined);

  const createMutation = useCreateExcavationTripReportMutation();
  const bulkCreateMutation = useBulkCreateExcavationTripReportMutation();
  const updateReportMutation = useUpdateExcavationTripReportMutation();
  const bulkUpdateReportMutation = useBulkUpdateExcavationTripReportMutation();
  const qc = useQueryClient();
  const editSessions = useMiningDraftStore((s) => s.sessions);

  const [rows, setRows] = useState<FlatRow[]>(() => [newRow()]);
  const [saving, setSaving] = useState(false);
  const [smartOpen, setSmartOpen] = useState(false);
  const bottomRef = useRef<HTMLDivElement>(null);
  // 2026-12-04 (chủ dự án: "chưa có lưu bản nháp ... check hết các UI tạo mới"): nháp bản nhập dở của Tạo mới (lib/useDraft.tsx)
  const draft = useDraft<FlatRow[]>(
    isEdit ? null : "mining-flat-add",
    rows,
    isOpen && !isEdit,
    (v) => v.every(isBlank),
    { title: "Nhập liệu Khai thác" },
    (d) => d.length && setRows(d),
  );

  const wasOpen = useRef(false);
  useEffect(() => {
    if (isOpen && !wasOpen.current) {
      const init = isEdit ? sessionsToRows(editSessions) : [newRow()];
      setRows(init);
    }
    wasOpen.current = isOpen;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen]);

  // Sửa: chuyến lưu Chủng loại hàng / Khu vực xúc theo TÊN, ô chọn của bảng theo MÃ → đổi sang mã khi danh mục đã tải
  const codesApplied = useRef(false);
  useEffect(() => {
    if (!isOpen) {
      codesApplied.current = false;
      return;
    }
    if (!isEdit || codesApplied.current || rawCargoTypes.length === 0) return;
    codesApplied.current = true;
    const codeOf = (list: { code?: string | null; name: string }[], v: string) => {
      const hit = v.trim() ? findByCode(list, v) : undefined;
      return (hit?.code ?? "").trim() || v;
    };
    // dòng KHÔNG đổi giữ nguyên đối tượng (2026-12-08, hiệu năng: dòng ghi nhớ không phải vẽ lại)
    setRows((prev) =>
      prev.map((r) => {
        const material = codeOf(rawCargoTypes, r.material);
        const area = codeOf(rawExcavationAreas, r.area);
        return material === r.material && area === r.area ? r : { ...r, material, area };
      }),
    );
  }, [isOpen, isEdit, rawCargoTypes, rawExcavationAreas]);

  const year = new Date().getFullYear();
  const yearOpts = useMemo(() => Array.from({ length: 6 }, (_, i) => String(year - 3 + i)), [year]);
  // Chủng loại hàng chỉ liệt kê hàng CÙNG Phân loại với nút đang chọn (theo Phân loại của nhóm; không xác định thì hiện ở cả hai)
  // 2026-12-01 (chủ dự án: "than/đất là để hiện form thôi, bạn cho trỏ hết vào danh mục chủng loại hàng nhé"): ô Chủng loại hàng
  // liệt kê TOÀN BỘ danh mục, không lọc theo Phân loại.
  const cargoOptions = useMemo(() => codeOptions(rawCargoTypes), [rawCargoTypes]);
  const areaOptions = useMemo(() => codeOptions(rawExcavationAreas), [rawExcavationAreas]);
  const receivingOptions = useMemo(() => codeOptions(rawReceivingPoints), [rawReceivingPoints]);

  // ── Cột theo Phân loại đang chọn (cách ban đầu) — TÊN ĐÚNG NHƯ CHỦ DỰ ÁN GÕ; `only` = trường chỉ có ở Than / Đất ──
  const allCols = useMemo<Col[]>(
    () => ([
      // 2026-12-05 (chủ dự án): CHỈ các trường sau, đúng thứ tự — "Khu vực xúc(mặc định là CS)/Năm/Tháng (mặc định theo thời gian
      // hiện tại)/Ngày/Ca/Máy xúc/Tầng xúc/Nơi nhận tải (Vỉa/Kho)/Số xe/Số chuyến/Roda(2/3T); Khác/ Nơi dỡ tải/ Chủng loại hàng/
      // Phân loại/ĐVQL xe/ĐVQL máy/ Tổng m3/ Tổng tấn", "cột cuối là Người nhập chuyến", "còn lại bỏ hết". Người dùng muốn thứ tự khác
      // thì tự kéo thả (lưu theo tài khoản — FlatColumnOrder). Các ô đã bỏ (Hệ số TĐ…) vẫn giữ mặc định 1 trong dữ liệu dòng.
      // 2026-12-05 (lượt 2, chủ dự án: "xếp lại giúp tôi nhé: Máy xúc, Khu vực xúc, Nơi nhận tải (Vỉa/Kho), Tầng xúc, Nhóm tầng xúc,
      // Số xe,...." — Năm/Tháng/Ngày/Ca giữ đầu bảng; "thêm cột Trừ vơi (trừ với Than) sau cột chủng loại hàng")
      { key: "year", label: "Năm", w: 72, kind: "year", req: true },
      { key: "month", label: "Tháng", w: 60, kind: "month", req: true },
      { key: "day", label: "Ngày", w: 60, kind: "day", req: true },
      { key: "shift", label: "Ca", w: 66, kind: "shift", req: true },
      { key: "excavator", label: "Máy xúc", w: 110, kind: "combo", opts: md.excavatorCodeOptions, req: true },
      { key: "area", label: "Khu vực xúc", w: 120, kind: "combo", opts: areaOptions },
      { key: "receivingPoint", label: "Nơi nhận tải (Vỉa/Kho)", w: 140, kind: "combo", opts: receivingOptions, req: true },
      { key: "floor", label: "Tầng xúc", w: 80, kind: "text", req: true },
      { key: "a_floorGroup", label: "Nhóm tầng xúc", w: 80, kind: "auto" },
      { key: "vehicleNo", label: "Số xe", w: 100, kind: "combo", opts: md.vehicleCodeOptions, req: true },
      { key: "tripCount", label: "Số chuyến", w: 76, kind: "num", req: true },
      { key: "loadStatus", label: LOAD_COLUMN_LABEL, w: 140, kind: "load" },
      // 2026-12-05 (chủ dự án: "nhập liệu khai thác bỏ trường nơi dỡ tải nhé"): bỏ cột Nơi dỡ tải. Sửa chuyến cũ vẫn giữ nguyên
      // nơi dỡ tải đã có trong dữ liệu dòng (gửi lại unloadingPointId như cũ) — không mất dữ liệu.
      { key: "material", label: "Chủng loại hàng", w: 140, kind: "combo", opts: cargoOptions, req: true },
      // Trừ vơi — Đất trừ vào Tổng m3, Than trừ vào Tổng tấn (2026-12-05: "Trừ vơi (đất-m3, than-tấn)"); ẩn sẵn
      { key: "deduction", label: "Trừ vơi (đất-m3, than-tấn)", w: 110, kind: "num" },
      { key: "a_kind", label: "Phân loại", w: 70, kind: "auto" },
      // Đất: Tổng m3 = Mô hình × Số chuyến − Trừ vơi; Than: Tổng tấn = Mô hình × Tỷ trọng × Số chuyến − Trừ vơi (ExcavationTripMetricsService)
      // 2026-12-05 (chủ dự án: "Hiện thêm cho tôi cột Mô hình/Tỷ trọng lấy được từ danh mục ở trước cột Tổng m3 … để người dùng đối chiếu")
      { key: "a_model", label: "Mô hình", w: 90, kind: "auto" },
      { key: "a_density", label: "Tỷ trọng", w: 90, kind: "auto" },
      { key: "a_totalM3", label: "Tổng m3", w: 90, kind: "auto" },
      { key: "a_totalTon", label: "Tổng tấn", w: 90, kind: "auto" },
      // 2026-12-05 (chủ dự án: "thêm cho tôi trường Chủng loại xe (lấy theo xe), trường ĐVQL xe, ĐVQL máy để sau cột Tổng tấn").
      // ĐVQL máy = đơn vị quản lý MÁY XÚC, ĐVQL xe = đơn vị quản lý XE; Người nhập chuyến vẫn là cột cuối.
      { key: "a_vehicleType", label: "Chủng loại xe", w: 110, kind: "auto" },
      { key: "a_vehicleUnit", label: "ĐVQL xe", w: 110, kind: "auto" },
      { key: "a_excavatorUnit", label: "ĐVQL máy", w: 110, kind: "auto" },
      { key: "a_enteredBy", label: "Người nhập", w: 160, kind: "auto" },
    ] as Col[]),
    [md.vehicleCodeOptions, md.excavatorCodeOptions, cargoOptions, areaOptions, receivingOptions],
  );
  // Nút "Hiển thị cột": người dùng tự ẩn/hiện cột (nhớ theo máy). Mọi chỉ số cột (dán Excel, điền/chép cột, Enter xuống
  // dòng) tính trên các cột ĐANG HIỆN — dán từ Excel khớp đúng các cột nhìn thấy.
  // 2026-12-05 (chủ dự án: "Trừ vơi cho người dùng nhập nhé, nhưng cứ mặc định ẩn cột đi"): Trừ vơi ẩn sẵn, bật ở "Hiển thị cột".
  // Khoá ".v2": bộ cột đổi hẳn hôm nay — chọn ẩn/hiện cũ trên từng máy không còn khớp, và để mặc định ẩn Trừ vơi áp cho mọi máy.
  const [hiddenCols, setHiddenCols] = useHiddenColumns("tk.flatEntry.mining.hiddenCols.v2", ["deduction"]);
  // 2026-12-03 (chủ dự án: "b.tron là đất thì phải nhảy ra form đất chứ"): cột riêng Than / Đất (`only`) theo CHỦNG LOẠI HÀNG
  // của các dòng — toàn Đất → ẩn cột Than; toàn Than → ẩn cột Đất; lẫn cả hai hoặc chưa chọn chủng loại hàng → hiện đủ.
  const kindsKey = Array.from(new Set(rows.map((r) => cargoKind(r.material)).filter(Boolean))).sort().join(",");
  // 2026-12-04: kéo thả tiêu đề đổi THỨ TỰ cột, lưu theo TÀI KHOẢN (xem FlatColumnOrder.tsx)
  // version 2 (2026-12-05): thứ tự mặc định mới của chủ dự án — thứ tự đã lưu theo mặc định cũ không còn áp (tăng khi đổi lại mặc định)
  // version 3 (2026-12-05): thêm Chủng loại xe + dời ĐVQL xe / ĐVQL máy ra sau Tổng tấn
  const colOrder = useFlatColumnOrder("mining-flat-entry", isOpen, 3);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const orderedCols = useMemo(() => colOrder.ordered(allCols), [allCols, colOrder.saved]);
  const orderedKeys = useMemo(() => orderedCols.map((c) => c.key), [orderedCols]);
  const cols = useMemo(() => {
    const kinds = kindsKey ? kindsKey.split(",") : [];
    return visibleColumns(orderedCols, hiddenCols).filter((c) => !c.only || kinds.length === 0 || kinds.includes(c.only));
  }, [orderedCols, hiddenCols, kindsKey]);
  // 2026-12-09 (chủ dự án: rà soát biểu Tạo mới phải có ô điều chỉnh hàng/cột): kéo mép tiêu đề đổi độ rộng cột + chọn chiều cao
  // hàng (FlatTableLayout.tsx). Chỉ GHI ĐÈ bề rộng hiển thị theo khoá cột — `cols`/thứ tự/ẩn cột/dán Excel không đổi.
  const colW = useFlatColumnWidths("tk.flatEntry.mining.colWidths.v1");
  const [rowDensity, setRowDensity] = useFlatRowDensity("tk.flatEntry.mining.rowDensity.v1");
  const totalW = 44 + 70 + cols.reduce((n, c) => n + colW.widthOf(c.key, c.w), 0);

  // ── Tra id theo mã/tên ──────────────────────────────────────────────────────────────
  const idOf = (list: { id: number | string; code?: string | null; name: string }[], v: string) => {
    const hit = (v ?? "").trim() ? findByCode(list, v) : undefined;
    return hit ? Number(hit.id) : null;
  };
  const deviceId = (list: any[], v: string) => {
    const t = (v ?? "").trim();
    if (!t) return null;
    // 2026-12-05: đúng y mã → số xe → tên → id, rồi mới bỏ dấu chấm cuối (P2 ↔ P2.) — resolveDevice
    const hit = resolveDevice(list, t);
    return hit ? Number(hit.id) : null;
  };
  const shiftIdOf = (v: string) => {
    const hit = rawShifts.find((x: any) => String(x.name) === String(v).trim() || String(x.id) === String(v).trim());
    return hit ? Number(hit.id) : null;
  };
  const loadOf = (r: FlatRow): Pick<ExcavationTripReportTripRequest, "loadLevelType" | "loadLevelCustomValue"> =>
    // Roda(2/3T) → RODA_2_3, Khác → x/y, còn lại Đủ tải (2026-12-03)
    loadStatusToLevel(r.loadStatus, r.loadStatusNote);
  /**
   * 2026-12-01 (chủ dự án: "bỏ lựa chọn Than/Đất, nhập chung" + "dựa theo chủng loại hàng chọn trong ô, hiện các cột sau tính toán
   * sao cho phù hợp"): Phân loại của DÒNG suy từ Chủng loại hàng (nhóm CLH → Sản phẩm nghiệm thu) → máy chủ tính cột than hoặc cột đất.
   */
  const kindFields = (r: FlatRow) => ({
    classificationId: classIdOf(cargoKind(r.material)),
    excavationAreaId: idOf(rawExcavationAreas, r.area),
    receivingPointId: idOf(rawReceivingPoints, r.receivingPoint),
    unloadingPointId: r._unloadingPointId ? Number(r._unloadingPointId) : idOf(rawUnloadingPoints, r.unloadingPoint ?? ""),
    surveyFactor: numOrNull(r.surveyFactor),
    surveyFactorSoil: numOrNull(r.surveyFactorSoil),
    surveyFactorMud: numOrNull(r.surveyFactorMud),
    // Trừ vơi: Đất (m3) và Than (tấn) — 2026-12-05
    deductionAmount: numOrNull(r.deduction),
  });

  // ── Cột tự tính: máy chủ tính (gõ xong 0,4 giây) ───────────────────────────────────
  const [metrics, setMetrics] = useState<Record<string, ExcavationTripMetrics>>({});
  const reqSeq = useRef(0);
  const [preview] = useState(() => createIncrementalPreview<ExcavationMetricsPreviewItem, ExcavationTripMetrics>(previewExcavationMetrics));
  // mở lại form hoặc danh mục đổi → bỏ kết quả đã nhớ
  useEffect(() => {
    preview.clear();
  }, [preview, isOpen, rawVehicles, rawExcavators, rawCargoTypes, md.rawCargoGroups, classifications.length]);
  const previewKey = useMemo(
    () =>
      JSON.stringify([
        classifications.length,
        rows.map((r) => [r._id, r.year, r.month, r.day, r.vehicleNo, r.material, r.excavator, r.area, r.floor, r.tripCount, r.unloadingPoint, r.loadStatus, r.loadStatusNote, r.surveyFactor, r.receivingPoint, r.surveyFactorSoil, r.surveyFactorMud, r.deduction]),
        rawVehicles.length,
        rawCargoTypes.length,
      ]),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [rows, classifications.length, rawVehicles.length, rawCargoTypes.length, md.rawCargoGroups.length],
  );
  useEffect(() => {
    if (!isOpen) return;
    const list = rows.filter((r) => !isBlank(r));
    if (!list.length) return void setMetrics({});
    const seq = ++reqSeq.current;
    const t = setTimeout(async () => {
      const items: ExcavationMetricsPreviewItem[] = list.map((r) => ({
        reportDate: dateOf(r) || null,
        excavatorDeviceId: deviceId(rawExcavators, r.excavator),
        excavationFloor: r.floor.trim() || null,
        vehicleId: deviceId(rawVehicles, r.vehicleNo) ?? undefined,
        cargoTypeId: idOf(rawCargoTypes, r.material) ?? undefined,
        tripCount: numOrNull(r.tripCount) ?? undefined,
        ...loadOf(r),
        ...kindFields(r),
      }));
      try {
        // chỉ hỏi máy chủ những dòng vừa đổi (2026-12-09) — xem shared/incrementalPreview.ts
        const res = await preview.resolve(items);
        if (seq !== reqSeq.current) return;
        setMetrics(Object.fromEntries(list.map((r, i) => [r._id, res[i] ?? {}])));
      } catch {
        /* xem trước lỗi thì để trống các ô tự tính — không chặn nhập liệu */
      }
    }, 400);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen, previewKey]);

  /** Mã (chưa có thì tên) đơn vị quản lý của thiết bị theo số xe / mã máy (khớp như lúc lưu — deviceId). */
  const unitOf = (list: any[], v: string): string => {
    const d = resolveDevice(list, v);
    return d ? String(d.departmentCode || d.departmentName || "") : "";
  };
  /** Chủng loại xe của XE trong danh mục (mã, chưa có mã thì tên) — 2026-12-05 "thêm cho tôi trường Chủng loại xe (lấy theo xe)". */
  const vehicleTypeOf = (v: string): string => {
    const d = resolveDevice(rawVehicles as any[], v);
    return d ? String(d.vehicleTypeCode || d.vehicleTypeName || "") : "";
  };
  const autoOf = (row: FlatRow, key: string): string => {
    const m = metrics[row._id] ?? {};
    switch (key) {
      case "a_floorGroup":
        return floorGroupOf(row.floor);
      // 2026-12-05 (chủ dự án: "đvql xe thì lấy theo xe, đvql máy lấy theo máy"): đơn vị quản lý của XE / MÁY XÚC trong danh mục
      // (hiện MÃ đơn vị — "ở bảng thì hiện mã"; chưa có mã thì tên), không chờ máy chủ tính
      case "a_vehicleUnit":
        return unitOf(rawVehicles, row.vehicleNo) || m.vehicleUnit || md.getVehicleDetails(row.vehicleNo).vehicleManagementUnit;
      case "a_excavatorUnit":
        return unitOf(rawExcavators, row.excavator) || md.getExcavatorDetails(row.excavator).excavatorManagementUnit;
      case "a_vehicleType":
        return vehicleTypeOf(row.vehicleNo) || m.vehicleType || md.getVehicleDetails(row.vehicleNo).vehicleType || "";
      case "a_model":
        return fmt(m.model, 4);
      case "a_density":
        return fmt(m.density, 4);
      case "a_seamGroup":
        return m.seamGroup ?? "";
      case "a_shiftNorm":
        return fmt(m.shiftNorm);
      case "a_kind": {
        // "cột phân loại lấy theo chủng loại hàng" (2026-12-05): Phân loại của Nhóm CLH, chưa gán thì theo Sản phẩm nghiệm thu
        const k = cargoKind(row.material) ?? (m.kind as Kind | undefined) ?? null;
        return k === "THAN" ? "Than" : k === "DAT" ? "Đất" : "";
      }
      case "a_enteredBy":
        // dòng đã lưu: người nhập chuyến; dòng mới: tài khoản đang đăng nhập (backend ghi người tạo khi lưu)
        return row._enteredBy || (row._reportId ? "" : (authUser?.fullName || authUser?.username || ""));
      default: {
        const v = (m as Record<string, unknown>)[key.slice(2)];
        return typeof v === "number" ? fmt(v) : "";
      }
    }
  };

  // ── Lọc theo cột (2026-12-04, chủ dự án: "thêm cho tôi nút lọc ở từng cột trong biểu nhập liệu") — xem shared/flatRowFilter.ts
  const colByKey = useMemo(() => new Map(allCols.map((c) => [c.key, c])), [allCols]);
  const rowErrors = useFlatRowErrors();
  const rowFilter = useFlatRowFilter(rows, (r, _i, key) => {
    if (key === ERROR_FILTER_KEY) return rowErrors.filterValue(r._id);
    const c = colByKey.get(key);
    return c ? flatCellText(r, c, () => autoOf(r, key)) : "";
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
  const inheritOf = (last?: FlatRow) => (last ? { year: last.year, month: last.month, day: last.day, shift: last.shift } : {});
  const addRow = useCallback(() => {
    setRows((prev) => [...prev, newRow(inheritOf(prev[prev.length - 1]))]);
    setTimeout(() => bottomRef.current?.scrollIntoView({ behavior: "smooth" }), 60);
  }, []);
  const copyRow = (id: string) =>
    setRows((prev) => {
      const i = prev.findIndex((r) => r._id === id);
      if (i < 0) return prev;
      const next = [...prev];
      // Sửa: bản sao của dòng thuộc PHIẾU giữ phiếu (thêm chuyến vào phiếu đó); bản sao của "sửa 1 chuyến" là dòng MỚI.
      const meta: Partial<FlatRow> = prev[i]._singleTripId ? { _sKey: "", _reportId: "", _singleTripId: "" } : {};
      next.splice(i + 1, 0, { ...prev[i], ...meta, _id: uid() });
      return next;
    });
  const removeRow = (id: string) => setRows((prev) => (prev.length <= 1 ? [newRow()] : prev.filter((r) => r._id !== id)));

  // ── Nhập liệu thông minh (ảnh/Excel): lấy các cột chung, cột theo Phân loại nhập tiếp trên bảng ──
  const smartOptions = useMemo(
    () =>
      buildSmartOptions("mining", {
        shiftOptions: md.shiftOptions,
        excavatorOptions: md.excavatorOptions,
        vehicleOptions: md.vehicleOptions,
        operatorOptions: md.operatorOptions,
        cargoTypeOptions: md.cargoTypeOptions,
        pickupPointOptions: md.pickupPointOptions,
      }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [md.shiftOptions, md.excavatorOptions, md.vehicleOptions, md.operatorOptions, md.cargoTypeOptions, md.pickupPointOptions],
  );
  const handleSmartAdd = (src: Record<string, string>[]) => {
    const int = (v?: string) => ((v ?? "").trim() ? String(Number(v!.trim().replace(",", "."))) : "");
    const added = src.map((s) => {
      const ls = parseLoadStatus(s.loadStatus ?? "");
      return newRow({
        year: int(s.year),
        month: int(s.month),
        day: int(s.day),
        shift: s.shift ?? "",
        vehicleNo: (s.vehicleNo ?? "").trim(),
        tripCount: (s.tripCount ?? "").trim(),
        material: (s.material ?? "").trim(),
        excavator: (s.excavator ?? "").trim(),
        floor: (s.totalScoops ?? s.excavationBench ?? "").trim(),
        loadStatus: ls.loadStatus,
        loadStatusNote: ls.loadStatusNote,
      });
    });
    setRows((prev) => [...(prev.length === 1 && isBlank(prev[0]) ? [] : prev), ...added]);
    toast.success(`Đã thêm ${added.length} dòng vào bảng. Kiểm tra lại rồi bấm Lưu.`);
  };

  // ── Dán thẳng vào bảng (nhiều ô/nhiều dòng từ Excel) ────────────────────────────────
  // Bắt sự kiện dán: MỘT chỗ duy nhất (window, pha capture) — xem useEffect "onDocPaste" bên dưới.
  /** Điền lưới dán `text` từ ô `td`; cột tự tính bị bỏ qua (giữ đúng vị trí cột như Excel cùng bố cục). */
  const doPaste = (text: string, td: HTMLElement) => {
    const r0 = Number(td.dataset.r);
    const c0 = Number(td.dataset.c);
    const grid = text.split("\n").map((l) => l.split("\t").map((c) => c.trim()));
    // khớp theo MÃ hoặc TÊN (lib/optionMatch — 2026-12-05); tên trùng nhiều mã thì giữ chữ để ô báo lỗi "chọn theo mã"
    const canon = (opts: Col["opts"], v: string) => canonicalOption(opts ?? [], v);
    const patchOf = (c: Col, v: string): Partial<FlatRow> => {
      switch (c.kind) {
        case "month":
        case "day":
          return { [c.key]: /^\d+$/.test(v) ? String(Number(v)) : v };
        case "shift": {
          const k = v.toLowerCase().replace(/^ca\s+/, "");
          return { shift: md.shiftOptions.find((o) => o.value.toLowerCase() === k || o.label.toLowerCase() === v.toLowerCase())?.value ?? v };
        }
        case "combo":
          return { [c.key]: canon(c.opts, v) };
        case "load": {
          const t = v.trim().toLowerCase();
          // 2026-12-03: Roda / 2/3T / Roda(2/3T) (và "rd", "2/3" như trước) → một lựa chọn Roda(2/3T)
          // 2026-12-05 (chủ dự án: "cột roda nếu copy chữ r thì là roda nhé"): thêm "r"
          if (isRodaStatus(t) || t === "r" || t === "rd" || t === "2/3") return { loadStatus: LOAD_RODA, loadStatusNote: "" };
          // "d" / "đ" (2026-12-05) hoặc trống / "1" = Đủ tải
          if (t === "1" || t === "" || t === "d" || t === "đ") return { loadStatus: "Đủ tải", loadStatusNote: "" };
          const ls = parseLoadStatus(v);
          return { loadStatus: ls.loadStatus, loadStatusNote: ls.loadStatusNote };
        }
        case "auto":
          return {};
        default:
          return { [c.key]: v };
      }
    };
    // 2026-12-03 (chủ dự án: "bạn tự động đẩy cột copy vào những cột được nhập liệu nhé"): cột tự tính (xám) không chiếm chỗ khi dán
    const target = pasteColumnsFrom(cols, c0);
    const hidden = rowFilter.hidden;
    setRows((prev) => {
      const next = prev.map((r) => ({ ...r }));
      // đang lọc: dán lần lượt vào các dòng ĐANG HIỆN (bỏ qua dòng bị ẩn), thiếu thì thêm dòng
      const slots = pasteSlots(prev, r0, grid.length, hidden);
      for (let k = 0; k < slots.extra; k++) next.push(newRow(inheritOf(next[next.length - 1])));
      grid.forEach((line, i) =>
        line.forEach((v, j) => {
          const c = target[j];
          if (c && pasteCellApplies(c.kind, v)) Object.assign(next[slots.indices[i]], patchOf(c, v)); // cột Roda: ô trống = Đủ tải
        }),
      );
      return next;
    });
    toast.success(`Đã dán ${grid.length} dòng vào bảng.`);
  };

  // ── Sao chép cột/dòng (menu "⋯"), Enter xuống dòng ─────────────────────────────────
  const lastFocus = useRef<{ r: number; c: number } | null>(null);
  const wrapRef = useRef<HTMLDivElement>(null);
  // 2026-12-08 (hiệu năng): chỉ dựng dòng đang thấy khi bảng > 80 dòng (components/common/useRowWindow.ts) — như bảng Vận tải
  const shownIdx = useMemo(
    () => rows.map((r, i) => (rowFilter.isHidden(r) ? -1 : i)).filter((i) => i >= 0),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [rows, rowFilter.active, rowFilter.hidden],
  );
  const win = useRowWindow(shownIdx.length);
  const revealRow = (i: number) => {
    const pos = shownIdx.indexOf(i);
    if (pos >= 0) win.ensureVisible(pos);
  };
  const revealRef = useRef(revealRow);
  revealRef.current = revealRow;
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
    if (e.key !== "Enter" || e.shiftKey || e.defaultPrevented) return;
    const t = e.target as HTMLElement;
    if (!/^(INPUT|SELECT)$/.test(t.tagName) || (t as HTMLInputElement).type === "checkbox") return;
    const td = t.closest("td[data-c]") as HTMLElement | null;
    if (!td) return;
    e.preventDefault();
    focusDown(Number(td.dataset.r), Number(td.dataset.c));
  };
  const [pop, setPop] = useState<{ kind: "colMenu" | "col" | "rowMenu" | "row"; idx: number; x: number; y: number } | null>(null);
  const [popVal, setPopVal] = useState("");
  const openPop = (e: React.MouseEvent<HTMLElement>, k: "colMenu" | "rowMenu", idx: number) => {
    const b = e.currentTarget.getBoundingClientRect();
    const w = wrapRef.current?.getBoundingClientRect();
    setPopVal("");
    setPop({ kind: k, idx, x: Math.max(4, Math.min(b.left - (w?.left ?? 0), (w?.width ?? 600) - 300)), y: b.bottom - (w?.top ?? 0) + 4 });
  };
  const copyable = (c: Col) => c.kind !== "auto";
  const hasVal = (r: FlatRow, c: Col) => (c.kind === "load" ? true : (r[c.key] ?? "").trim() !== "");
  const fillDown = (ci: number) => {
    const c = cols[ci];
    if (!copyable(c)) return void toast.info("Cột tự tính không điền được.");
    const f = lastFocus.current;
    // đang lọc: chỉ điền các dòng ĐANG HIỆN (như Excel)
    const srcIdx = f && f.c === ci && rows[f.r] && !rowFilter.isHidden(rows[f.r]) ? f.r : rows.findIndex((r) => !rowFilter.isHidden(r) && hasVal(r, c));
    if (srcIdx < 0) return void toast.error("Chưa có ô nào của cột này có giá trị để điền.");
    const src = rows[srcIdx];
    const patch = Object.fromEntries((c.kind === "load" ? ["loadStatus", "loadStatusNote"] : [c.key]).map((k) => [k, src[k] ?? ""]));
    setRows((prev) => prev.map((r) => (rowFilter.isHidden(r) ? r : { ...r, ...patch })));
    toast.success(`Đã điền cả cột "${c.label}" theo dòng ${srcIdx + 1}${rowFilter.active ? " (các dòng đang hiện)" : ""}.`);
  };
  const compatible = (a: Col, b: Col) => a.kind === b.kind || (["text", "num", "combo"].includes(a.kind) && ["text", "num", "combo"].includes(b.kind));
  const copyColumn = (srcCi: number, dstCi: number) => {
    const s = cols[srcCi];
    const d = cols[dstCi];
    if (!d) return;
    setRows((prev) => prev.map((r) => (rowFilter.isHidden(r) ? r : { ...r, [d.key]: r[s.key] ?? "" })));
    toast.success(`Đã chép cột "${s.label}" sang cột "${d.label}"${rowFilter.active ? " (các dòng đang hiện)" : ""}.`);
    setPop(null);
  };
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
      while (next.length < max) next.push(newRow(inheritOf(next[next.length - 1])));
      const keep = Object.fromEntries(
        Object.entries(next[srcI]).filter(([k]) => k !== "_id" && !(EDIT_META as readonly string[]).includes(k) && !(HIDDEN_KEYS as readonly string[]).includes(k)),
      );
      for (const n of targets) Object.assign(next[n - 1], keep);
      return next;
    });
    toast.success(`Đã chép dòng ${srcI + 1} sang ${targets.size} dòng.`);
    setPop(null);
  };

  // ── Dựng payload ────────────────────────────────────────────────────────────────────
  /** Phiếu = cùng Ngày, Ca, Máy xúc, Tầng xúc (+ dữ liệu phiếu cũ đang mang theo khi sửa). */
  const headerKey = (r: FlatRow) =>
    [dateOf(r), r.shift.trim(), r.excavator.trim().toLowerCase(), r.floor.trim(), ...HIDDEN_KEYS.map((k) => (r[k] ?? "").trim())].join("|");
  const tripOf = (r: FlatRow, n: number): ExcavationTripReportTripRequest => {
    const vehicleId = deviceId(rawVehicles, r.vehicleNo);
    if (!vehicleId) throw new Error(`Dòng ${n}: Số xe "${r.vehicleNo}" không có trong danh mục`);
    const cargoTypeId = idOf(rawCargoTypes, r.material);
    if (!cargoTypeId) throw new Error(`Dòng ${n}: Chủng loại hàng "${r.material}" không có trong danh mục`);
    const f = kindFields(r);
    if (r.area.trim() && !f.excavationAreaId) throw new Error(`Dòng ${n}: Khu vực xúc "${r.area}" không có trong danh mục`);
    if (r.receivingPoint.trim() && !f.receivingPointId) throw new Error(`Dòng ${n}: Nơi nhận tải (Vỉa xúc) "${r.receivingPoint}" không có trong danh mục`);
    return { vehicleId, tripCount: Number(r.tripCount), cargoTypeId, ...loadOf(r), ...f };
  };
  const reportOf = (g: { r: FlatRow; n: number }[]): ExcavationTripReportRequest => {
    const h = g[0].r;
    const shiftId = shiftIdOf(h.shift);
    if (!shiftId) throw new Error(`Dòng ${g[0].n}: Ca "${h.shift}" không hợp lệ`);
    const excavatorDeviceId = deviceId(rawExcavators, h.excavator);
    if (!excavatorDeviceId) throw new Error(`Dòng ${g[0].n}: Máy xúc "${h.excavator}" không có trong danh mục`);
    const badge = h.operatorBadgeNo.trim() ? resolveBadge(rawUsers, h.operatorBadgeNo) : "";
    const user = badge ? rawUsers.find((u: any) => u.salaryCode === badge || u.username === badge || String(u.id) === badge) : null;
    return {
      reportDate: dateOf(h),
      shiftId,
      excavatorDeviceId,
      excavationFloor: h.floor.trim() || null,
      receivingLocationId: idOf(rawPickupPoints, h.pickupLocation),
      employeeId: user ? Number(user.id) : null,
      fuelBeginning: numOrNull(h.initialFuel),
      fuelEnding: numOrNull(h.finalFuel),
      fuelReceived: numOrNull(h.receivedFuel),
      trips: g.map(({ r, n }) => tripOf(r, n)),
    };
  };
  const groupBy = <T,>(list: T[], key: (x: T) => string) => {
    const m = new Map<string, T[]>();
    for (const x of list) m.set(key(x), [...(m.get(key(x)) ?? []), x]);
    return [...m.values()];
  };

  /**
   * KIỂM TỪNG DÒNG trước khi lưu (2026-12-04, chủ dự án: "hiện lỗi ghi rõ dòng nào, thiếu trường gì ra"): báo theo SỐ DÒNG của
   * bảng + TÊN CỘT, đủ mọi dòng lỗi (trước chỉ báo lỗi đầu tiên). Dòng đủ ô bắt buộc thì thử dựng phiếu riêng cho dòng đó (tra
   * danh mục y như lúc lưu) để bắt các giá trị không có trong danh mục.
   */
  // chuyến đã lưu trong khoảng ngày đang nhập — để báo "Trùng chuyến đã báo"; khi sửa, chuyến của chính phiếu/chuyến đang sửa không tính
  const { index: savedIdx, refresh: refreshSavedIdx } = useSavedTripIndex("mining", rows.map(dateOf), isOpen);
  const ownReportIds = new Set(rows.map((r) => Number(r._reportId)).filter((x) => x > 0));
  const ownTripIds = new Set(rows.map((r) => Number(r._singleTripId)).filter((x) => x > 0));
  /** Khoá "trùng chuyến" của một dòng (theo mã danh mục) — null nếu dòng chưa dựng được phiếu (còn lỗi khác). */
  const tripKeyOf = (r: FlatRow, n: number): string | null => {
    try {
      const rep = reportOf([{ r, n }]);
      const t = rep.trips[0];
      return miningTripKey({ ...rep, ...t, receivingPointId: (t as { receivingPointId?: number | null }).receivingPointId });
    } catch {
      return null;
    }
  };
  /** Dòng mới trùng chuyến đã báo → id chuyến sẽ cập nhật số liệu mới (xem planDuplicates). */
  const duplicatePlanOf = (filled: { r: FlatRow; n: number }[]) =>
    planDuplicates(
      filled.map(({ r, n }) => ({ id: r._id, key: tripKeyOf(r, n), isNew: !r._sKey })),
      savedIdx,
      (s) => ownReportIds.has(s.reportId) || ownTripIds.has(s.tripId),
    );
  const rowErrorsOf = (filled: { r: FlatRow; n: number }[]): RowErrors[] => {
    return filled
      .map(({ r, n }) => {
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
        if (!r.excavator.trim()) p.push({ keys: ["excavator"], msg: "thiếu Máy xúc" });
        // 2026-12-09 (chủ dự án: "bắt buộc nhập trường tầng xúc và nơi nhận tải")
        if (!r.receivingPoint.trim()) p.push({ keys: ["receivingPoint"], msg: "thiếu Nơi nhận tải" });
        if (!r.floor.trim()) p.push({ keys: ["floor"], msg: "thiếu Tầng xúc" });
        if (!r.vehicleNo.trim()) p.push({ keys: ["vehicleNo"], msg: "thiếu Số xe" });
        if (!r.material.trim()) p.push({ keys: ["material"], msg: "thiếu Chủng loại hàng" });
        if (!r.tripCount.trim()) p.push({ keys: ["tripCount"], msg: "thiếu Số chuyến" });
        else if (!(Number(r.tripCount) >= 1)) p.push({ keys: ["tripCount"], msg: "Số chuyến phải từ 1 trở lên" });
        if ((r.deduction ?? "").trim() && !(numOrNull(r.deduction)! >= 0))
          p.push({ keys: ["deduction"], msg: `Trừ vơi phải là số ≥ 0 (đang là «${r.deduction}»)` });
        if (r.loadStatus === "Khác" && !/^\d+\/[1-9]\d*$/.test(r.loadStatusNote.trim().replace(/\s+/g, "")))
          p.push({ keys: ["loadStatus"], msg: `${LOAD_COLUMN_LABEL} "Khác" cần ghi dạng x/y (vd 1/2)` });
        // ô CHỌN theo danh mục mà giá trị (gõ/dán) không có trong danh mục → ô đó "chưa nhận" dữ liệu (2026-12-04)
        // 2026-12-05: nhận theo MÃ hoặc TÊN (bỏ dấu, hoa thường) — chỉ báo khi không có trong danh mục hoặc tên trùng nhiều mã
        for (const c of allCols) {
          if (c.kind !== "combo" || !(c.opts?.length)) continue;
          const msg = comboProblem(c.label, c.opts ?? [], r[c.key] ?? "");
          if (msg) p.push({ keys: [c.key], msg });
        }
        if (p.length === 0) {
          try {
            reportOf([{ r, n }]);
          } catch (err) {
            const m = stripLocation(err instanceof Error ? err.message : String(err));
            p.push({ keys: BUILD_KEYS.find(([re]) => re.test(m))?.[1], msg: m });
          }
        }
        const where = [r.vehicleNo.trim() && `xe ${r.vehicleNo.trim()}`, r.excavator.trim() && `máy ${r.excavator.trim()}`, r.day && r.month && `${r.day}/${r.month}`, r.shift && `ca ${r.shift}`]
          .filter(Boolean)
          .join(", ");
        return { id: r._id, n, where, problems: uniqProblems(p) };
      })
      .filter((e) => e.problems.length > 0);
  };

  // ── Kiểm ngay khi nhập (2026-12-04, chủ dự án: "hàng nào chưa nhận dữ liệu thì bạn bôi đỏ + hiện lỗi lên"): mỗi khi bảng đổi
  // — sau 300ms ngừng gõ — kiểm lại mọi dòng đã nhập: tô đỏ ô thiếu/sai + khung lỗi trên bảng. Chờ danh mục tải xong.
  const catalogsReady = rawShifts.length > 0 && rawVehicles.length > 0 && rawCargoTypes.length > 0 && rawExcavators.length > 0;
  const catalogSig = [rawShifts, rawVehicles, rawCargoTypes, rawExcavators, rawUsers].map((l) => l.length).join("|");
  // Đổi khi DANH MỤC đổi (cột tự tính tra từ các danh mục này) → dòng ghi nhớ vẽ lại (2026-12-08)
  const rowCtx = useMemo(
    () => ({}),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [rawShifts, rawExcavators, rawVehicles, rawUsers, rawCargoTypes, rawPickupPoints, rawExcavationAreas, rawReceivingPoints, rawUnloadingPoints],
  );
  useEffect(() => {
    if (!isOpen || !catalogsReady) return;
    const t = setTimeout(() => {
      rowErrors.live(rowErrorsOf(rows.map((r, i) => ({ r, n: i + 1 })).filter(({ r }) => !isBlank(r))));
    }, 300);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen, rows, catalogsReady, catalogSig]);

  // ── Lưu ─────────────────────────────────────────────────────────────────────────────
  const handleSave = async (andAddNew: boolean) => {
    const filled = rows.map((r, i) => ({ r, n: i + 1 })).filter(({ r }) => !isBlank(r));
    if (filled.length === 0) return void toast.error("Chưa nhập dòng nào!");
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

    const tripUpdates: { tripId: number; r: FlatRow; n: number }[] = [];
    const updates: ExcavationReportBulkUpdateItem[] = [];
    const creates: ExcavationTripReportRequest[] = [];
    // 2026-12-08: dòng mới trùng chuyến đã báo → CẬP NHẬT số liệu mới vào chuyến đó (không tạo chuyến thứ hai)
    const plan = duplicatePlanOf(filled);
    let dupUpdated = 0;
    const rest = filled.filter(({ r, n }) => {
      const tripId = plan.get(r._id);
      if (tripId == null) return true;
      tripUpdates.push({ tripId, r, n });
      dupUpdated++;
      return false;
    });
    try {
      if (isEdit) {
        // dòng gom theo PHIẾU GỐC: "sửa 1 chuyến" → API sửa chuyến; phiếu → cập nhật phiếu (phần tách ra khác Ngày/Ca/Máy/Tầng → phiếu mới)
        const byOrigin = groupBy(rest.filter(({ r }) => r._sKey), ({ r }) => r._sKey);
        for (const g of byOrigin) {
          if (g[0].r._singleTripId) {
            tripOf(g[0].r, g[0].n); // kiểm trước
            tripUpdates.push({ tripId: Number(g[0].r._singleTripId), r: g[0].r, n: g[0].n });
            groupBy(g.slice(1), ({ r }) => headerKey(r)).forEach((sg) => creates.push(reportOf(sg)));
            continue;
          }
          groupBy(g, ({ r }) => headerKey(r)).forEach((sg, k) => {
            const p = reportOf(sg);
            if (k === 0 && g[0].r._reportId) updates.push({ id: Number(g[0].r._reportId), data: p });
            else creates.push(p);
          });
        }
        groupBy(rest.filter(({ r }) => !r._sKey), ({ r }) => headerKey(r)).forEach((sg) => creates.push(reportOf(sg)));
      } else {
        groupBy(rest, ({ r }) => headerKey(r)).forEach((sg) => creates.push(reportOf(sg)));
      }
    } catch (err) {
      return void toast.error(err instanceof Error ? err.message : "Dữ liệu không hợp lệ");
    }

    setSaving(true);
    try {
      for (const { tripId, r, n } of tripUpdates) {
        const badge = r.operatorBadgeNo.trim() ? resolveBadge(rawUsers, r.operatorBadgeNo) : "";
        const user = badge ? rawUsers.find((u: any) => u.salaryCode === badge || u.username === badge || String(u.id) === badge) : null;
        // 2026-12-08: gọi thẳng API (không qua mutation) — mutation tải lại TOÀN BỘ danh sách sau MỖI chuyến; tải lại một lần ở dưới
        await updateExcavationTrip(tripId, {
          ...tripOf(r, n),
          // Ngày/Ca/Máy xúc nằm trên PHIẾU — gửi kèm để máy chủ chuyển chuyến sang đúng phiếu
          reportDate: dateOf(r) || undefined,
          shiftId: shiftIdOf(r.shift) ?? undefined,
          excavatorDeviceId: deviceId(rawExcavators, r.excavator) ?? undefined,
          excavationFloor: r.floor.trim() || undefined, // Tầng xúc cũng nằm trên PHIẾU — không gửi thì máy chủ giữ tầng cũ (lỗi 2026-12-25)
          employeeId: user ? Number(user.id) : undefined,
          fuelBeginning: numOrNull(r.initialFuel),
          fuelEnding: numOrNull(r.finalFuel),
          fuelReceived: numOrNull(r.receivedFuel),
        });
      }
      if (tripUpdates.length > 0) for (const key of ["excavationReports", "reconciliation", "statistics"]) void qc.invalidateQueries({ queryKey: [key] });
      if (updates.length === 1) await updateReportMutation.mutateAsync({ id: updates[0].id, payload: updates[0].data });
      else if (updates.length > 1) await bulkUpdateReportMutation.mutateAsync(updates);
      if (creates.length === 1) await createMutation.mutateAsync(creates[0]);
      else if (creates.length > 1) await bulkCreateMutation.mutateAsync(creates);
      toast.success(
        (isEdit
          ? `Đã cập nhật ${filled.length} dòng — Đối chiếu và Báo chuyến tự cập nhật theo.`
          : `Đã lưu ${filled.length} dòng (${creates.length} phiếu) — đã vào Đối chiếu, xem ở trang Báo chuyến.`) + updatedNote(dupUpdated),
      );
      if (!isEdit) draft.clear();
      refreshSavedIdx();
      onSuccess();
      if (andAddNew && !isEdit) setRows([newRow()]);
      else onClose();
    } catch (err) {
      const msg = (err as { response?: { data?: { message?: string } } }).response?.data?.message ?? (err instanceof Error ? err.message : "Lỗi kết nối máy chủ API");
      toast.error(`${isEdit ? "Cập nhật" : "Tạo mới"} thất bại: ${msg}`);
    } finally {
      setSaving(false);
    }
  };

  // Ô Năm/Tháng/Ngày/Ca là ô gõ có gợi ý; dán nhiều ô khi đang đứng trong bảng bắt ở cấp tài liệu
  const pasteRef = useRef(doPaste);
  pasteRef.current = doPaste;
  useEffect(() => {
    if (!isOpen) return;
    // 2026-12-03 (như form Vận tải): MỘT điểm bắt dán duy nhất ở pha capture của window — Ctrl+V từ Excel (có cả ảnh + HTML) và
    // "dán dạng văn bản thuần" đi cùng một đường doPaste, chỉ lấy phần chữ.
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

  // 2026-12-03 (chủ dự án: "Áp cho Khai thác" — như form Vận tải): Enter thêm dòng, bỏ Lưu & Thêm mới (F2), Lưu → Xác nhận
  useModalShortcuts({ isOpen: isOpen && !smartOpen, mode, onAddTrip: addRow, onSave: handleSave, noSaveAndNew: true, enterAddsRow: true, noSaveHotkey: true });

  // ── Hiển thị ô ──────────────────────────────────────────────────────────────────────
  const cell = "h-8 w-full rounded border border-gray-300 dark:border-gray-700 bg-white dark:bg-gray-900 px-1.5 text-xs outline-none focus:border-blue-500";
  const renderCell = (r: FlatRow, c: Col) => {
    const v = r[c.key] ?? "";
    // ô riêng Than/Đất không thuộc loại của dòng này (bảng đang lẫn cả hai loại) → khoá, để trống
    if (c.only) {
      const k = cargoKind(r.material);
      if (k && k !== c.only) return <div className="h-8 w-full rounded bg-gray-100 dark:bg-gray-800" title={c.only === "THAN" ? "Chỉ dùng cho Than" : "Chỉ dùng cho Đất"} />;
    }
    switch (c.kind) {
      case "year":
      case "month":
      case "day":
      case "shift":
        return (
          <input
            className={`${cell} text-center`}
            list={`mdl-${c.kind}`}
            inputMode={c.kind === "shift" ? undefined : "numeric"}
            value={v}
            onChange={(e) => setCell(r._id, c.key, c.kind === "shift" ? e.target.value.replace(/^\s*ca\s+(?=\d)/i, "") : e.target.value)}
          />
        );
      case "combo":
        return <ComboboxInput options={c.opts ?? []} value={v} onChange={(x) => setCell(r._id, c.key, x)} placeholder="" />;
      case "num":
        return <input className={`${cell} text-right`} inputMode="decimal" value={v} onChange={(e) => setCell(r._id, c.key, e.target.value)} />;
      case "text":
        return <input className={cell} value={v} onChange={(e) => setCell(r._id, c.key, e.target.value)} />;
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
        return <div className="h-8 flex items-center justify-end px-1.5 text-xs text-gray-700 dark:text-gray-200 truncate bg-gray-100 dark:bg-gray-800 rounded tabular-nums">{autoOf(r, c.key)}</div>;
    }
  };

  const filledCount = rows.filter((r) => !isBlank(r)).length;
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
  const bd = "border-r border-b border-gray-200 dark:border-gray-700";
  const menuBtn = "flex items-center gap-2 rounded px-2 py-1.5 text-left hover:bg-blue-50 dark:hover:bg-blue-950/40";

  return (
    <>
      {smartOpen && <SmartEntryDialog kind="mining" options={smartOptions} onAdd={handleSmartAdd} onClose={() => setSmartOpen(false)} />}
      <Dialog open={isOpen && !smartOpen} onOpenChange={(o) => !o && onClose()}>
        <DialogContent className="w-[99vw] max-w-[99vw] sm:max-w-[99vw] h-[96vh] max-h-[96vh] flex flex-col p-0 bg-white dark:bg-gray-950 border border-gray-200 dark:border-gray-800 shadow-2xl rounded-xl overflow-hidden">
          <DialogHeader className="flex flex-row items-center justify-between pl-5 pr-32 py-3 border-b border-gray-200 dark:border-gray-800 shrink-0">
            <div className="flex items-center gap-2.5">
              <div className="p-2 rounded-lg bg-blue-100 dark:bg-blue-950 text-blue-700 dark:text-blue-300">
                <Pickaxe className="w-5 h-5" />
              </div>
              <div>
                <DialogTitle className="text-base font-bold">{isEdit ? "Chỉnh sửa nhập liệu khai thác" : "Tạo mới nhập liệu khai thác"}</DialogTitle>
                <p className="text-xs text-gray-500">
                  Nhập chung than và đất: theo Chủng loại hàng của từng dòng, máy tự tính các cột than hoặc cột đất (cột của loại kia để trống). Cột xám là tự tính từ danh mục (Mô hình, Tỷ trọng, Hệ số xít, Hệ số đá thải, Định mức ca theo máy xúc).
                </p>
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
            <div className="flex flex-wrap items-center justify-between gap-2 shrink-0">
              <div className="flex flex-wrap items-center gap-2">
                <span className="ml-2 text-xs font-bold text-blue-700 dark:text-blue-400 tracking-widest uppercase">Danh sách chuyến ({filledCount} dòng đã nhập)</span>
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
              <datalist id="mdl-year">{yearOpts.map((y) => <option key={y} value={y} />)}</datalist>
              <datalist id="mdl-month">{Array.from({ length: 12 }, (_, i) => <option key={i} value={String(i + 1)} />)}</datalist>
              <datalist id="mdl-day">{Array.from({ length: 31 }, (_, i) => <option key={i} value={String(i + 1)} />)}</datalist>
              <datalist id="mdl-shift">{md.shiftOptions.map((o) => <option key={o.value} value={o.value} label={o.label} />)}</datalist>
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
                    {/* 2026-12-08 (hiệu năng — "chọn 200 dòng ấn chỉnh sửa thì treo và giật"): mỗi dòng GHI NHỚ — gõ một ô chỉ vẽ lại
                        dòng đó. deps: dữ liệu dòng, vị trí, cột, danh mục, chỉ số tự tính của dòng (máy chủ), lỗi. */}
                    {win.padTop > 0 && (
                      <tr aria-hidden="true" style={{ height: win.padTop }}>
                        <td colSpan={cols.length + 2} style={{ padding: 0, border: 0 }} />
                      </tr>
                    )}
                    {shownIdx.slice(win.start, win.end).map((i) => {
                      const r = rows[i];
                      const m = metrics[r._id];
                      return (
                        <MemoBlock key={r._id} deps={[r, i, cols, rowCtx, m ? JSON.stringify(m) : "", rowErrors.sig(r._id)]}>
                        {() => {
                      const warn = metrics[r._id]?.warnings ?? [];
                      return (
                        <tr data-row="" className="hover:bg-blue-50/40 dark:hover:bg-blue-950/20">
                          {/* mẫu báo lỗi chung (FlatRowErrors.sttProps / cellProps) — giống bảng Vận tải */}
                          <td {...rowErrors.sttProps(r._id)} className={`${bd} px-1 py-1 text-center ${rowErrors.sttProps(r._id).className}`}>
                            <span className="inline-flex items-center gap-0.5">
                              {i + 1}
                              {warn.length > 0 && (
                                <span title={warn.join("\n")} className="text-amber-600">
                                  <AlertTriangle className="w-3.5 h-3.5" />
                                </span>
                              )}
                            </span>
                          </td>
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
                                {renderCell(r, c)}
                              </td>
                            );
                          })}
                        </tr>
                      );
                        }}
                        </MemoBlock>
                      );
                    })}
                    {win.padBottom > 0 && (
                      <tr aria-hidden="true" style={{ height: win.padBottom }}>
                        <td colSpan={cols.length + 2} style={{ padding: 0, border: 0 }} />
                      </tr>
                    )}
                  </tbody>
                </table>
                <div ref={bottomRef} />
              </div>

              {pop && (
                <>
                  <div className="absolute inset-0 z-20" onMouseDown={() => setPop(null)} />
                  <div className="absolute z-30 w-72 rounded-lg border border-gray-300 dark:border-gray-700 bg-white dark:bg-gray-900 p-3 shadow-xl text-xs" style={{ left: pop.x, top: pop.y }}>
                    {pop.kind === "colMenu" ? (
                      <div className="flex flex-col gap-1">
                        <button type="button" className={menuBtn} onClick={() => { fillDown(pop.idx); setPop(null); }}>
                          <ArrowDown className="w-3.5 h-3.5 text-blue-700" />
                          Điền cả cột theo ô đang chọn
                        </button>
                        <button type="button" className={menuBtn} onClick={() => { setPopVal(""); setPop({ ...pop, kind: "col" }); }}>
                          <ArrowRight className="w-3.5 h-3.5 text-blue-700" />
                          Sao chép cả cột sang cột khác…
                        </button>
                      </div>
                    ) : pop.kind === "rowMenu" ? (
                      <div className="flex flex-col gap-1">
                        <button type="button" className={menuBtn} onClick={() => { copyRow(rows[pop.idx]._id); setPop(null); }}>
                          <Copy className="w-3.5 h-3.5 text-blue-700" />
                          Nhân đôi dòng (thêm dòng mới bên dưới)
                        </button>
                        <button type="button" className={menuBtn} onClick={() => { setPopVal(""); setPop({ ...pop, kind: "row" }); }}>
                          <ClipboardCopy className="w-3.5 h-3.5 text-blue-700" />
                          Chép nội dung sang dòng khác…
                        </button>
                      </div>
                    ) : pop.kind === "col" ? (
                      <>
                        <div className="mb-2 font-semibold">Chép cả cột «{cols[pop.idx].label}» sang cột:</div>
                        <select className={cell} value={popVal} onChange={(e) => setPopVal(e.target.value)}>
                          <option value="">— chọn cột đích —</option>
                          {cols.map((c, ci) => (ci !== pop.idx && copyable(c) && compatible(cols[pop.idx], c) ? <option key={c.key} value={String(ci)}>{c.label}</option> : null))}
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
                        <div className="mt-1 text-[11px] text-gray-500">Số dòng vượt quá bảng thì tự thêm dòng.</div>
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
            <ModalFooterActions mode={mode} sessionsCount={filledCount} isSaving={saving} onCancel={onClose} onSaveAndNew={() => handleSave(true)} onSave={() => handleSave(false)} hideSaveAndNew saveLabel="Xác nhận" showSaveHotkey={false} />
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
};
