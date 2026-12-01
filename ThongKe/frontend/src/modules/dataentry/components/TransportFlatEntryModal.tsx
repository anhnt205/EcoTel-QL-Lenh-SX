import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ArrowDown, ArrowRight, ClipboardCopy, Copy, MoreHorizontal, Plus, Sparkles, Trash2, Truck, X } from "lucide-react";
import { toast } from "sonner";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "../../../components/ui/dialog.tsx";
import { Button } from "../../../components/ui/button.tsx";
import { ComboboxInput } from "../../../components/ui/combobox-input.tsx";
import { useMasterData } from "@/modules/dataentry/hooks/useMasterData.ts";
import {
  buildTransportReportRequest,
  useBulkCreateTransportReportMutation,
  useCreateTransportReportMutation,
  type TransportReportRequest,
} from "@/modules/dataentry/services/transportTripReportService";
import { validateTransportSession } from "@/modules/dataentry/schemas/thong-ke.schema.ts";
import { computeFuelUsed } from "../shared/utils.ts";
import { receivingFloorGroup } from "../shared/floorGroup.ts";
import { LOAD_STATUS_OPTIONS } from "../shared/constants.ts";
import { ModalFooterActions } from "./ModalFooterActions.tsx";
import { useModalShortcuts } from "../hooks/useModalShortcuts.ts";
import { SmartEntryDialog, buildSmartOptions, buildTransportSessions, codeOptions, findByCode, firstOf, fuelOf, nameOfCode, parseLoadStatus, truthy, resolveBadge } from "./SmartEntryImport.tsx";
import type { TransportSessionDraft } from "./TransportHeaderDetailModal.tsx";

/**
 * Form TẠO MỚI nhập liệu Vận tải — MỘT BẢNG PHẲNG, tạo nhiều dòng một lúc: mỗi dòng là một chuyến, các cột theo đúng thứ tự
 * (Năm, Tháng, Ngày, Ca, Khu vực xúc, Máy, … Thẻ lương, các cột tự động…). Các cột chung của phiếu (ngày, ca, số xe, thẻ lương, nhiên liệu)
 * nhập ở từng dòng; khi lưu, các dòng cùng (ngày, ca, số xe, thẻ lương) được GOM thành MỘT phiếu (nhiên liệu lấy ở dòng đầu có giá trị).
 * Cột xám là tự động: NL sử dụng, Nhân viên, Đơn vị, Đơn vị QLTB, Chủng loại xe, Nhóm vỉa (theo Nơi nhận tải); Nhóm tầng nhận tải do máy chủ tính khi lưu.
 */

type FlatRow = Record<string, string>;

const uid = () => `r_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
/** Dòng mới: Năm + Tháng chọn sẵn theo thời gian hiện tại (chỉnh được); Ngày để trống cho người nhập chọn (mỗi dòng một ngày). */
const today = () => {
  const d = new Date();
  return { year: String(d.getFullYear()), month: String(d.getMonth() + 1), day: "" };
};
const VALUE_KEYS = [
  "excavationArea", "excavatorEquipment", "pickupLocation", "pickupBench", "unloadBench",
  "fullRouteDistance", "fullRouteElevate", "localSlopeDist", "localSlopeDegree", "unloadLocationName",
  "cargoType", "vehicleNo", "tripCount", "weighedWeightTon", "loadStatusNote", "provisionalModel", "provisionalDensity",
  "deductionAmount", "isTraineeVehicle", "isRainyDay", "initialFuel", "finalFuel", "receivedFuel", "operatorBadgeNo",
] as const;
const newRow = (base: Partial<FlatRow> = {}): FlatRow => ({
  _id: uid(),
  ...today(),
  shift: "",
  ...Object.fromEntries(VALUE_KEYS.map((k) => [k, ""])),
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

/** Dòng chưa nhập gì thuộc phần dữ liệu (chỉ có ngày/ca mặc định) → bỏ qua khi lưu. */
const isBlank = (r: FlatRow) => ["vehicleNo", "cargoType", "tripCount", "unloadLocationName", "pickupLocation", "operatorBadgeNo", "excavationArea", "excavatorEquipment"].every((k) => !(r[k] ?? "").trim());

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

type Kind = "year" | "month" | "day" | "shift" | "combo" | "text" | "num" | "load" | "check" | "auto";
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
}

export const TransportFlatEntryModal: React.FC<Props> = ({ isOpen, onClose, onSuccess }) => {
  const md = useMasterData({ enabled: isOpen });
  const { rawShifts, rawLocations, rawExcavators, rawVehicles, rawUsers, rawCargoTypes, rawDepartments, rawExcavationAreas, rawReceivingPoints, rawUnloadingPoints } = md;

  const createMutation = useCreateTransportReportMutation();
  const bulkCreateMutation = useBulkCreateTransportReportMutation();

  const [rows, setRows] = useState<FlatRow[]>(() => [newRow()]);
  const [saving, setSaving] = useState(false);
  const [smartOpen, setSmartOpen] = useState(false);
  const bottomRef = useRef<HTMLDivElement>(null);

  // mỗi lần mở là một lượt khai mới (giống form cũ)
  const wasOpen = useRef(false);
  useEffect(() => {
    if (isOpen && !wasOpen.current) setRows([newRow()]);
    wasOpen.current = isOpen;
  }, [isOpen]);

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
  const cols = useMemo<Col[]>(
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
      { key: "unloadLocationName", label: "Nơi dỡ tải", w: 140, kind: "combo", opts: unloadingOptions },
      { key: "cargoType", label: "Chủng loại hàng", w: 150, kind: "combo", opts: cargoOptions, req: true },
      { key: "vehicleNo", label: "Số xe", w: 110, kind: "combo", opts: md.vehicleCodeOptions, req: true },
      { key: "tripCount", label: "Số chuyến", w: 80, kind: "num", req: true },
      { key: "weighedWeightTon", label: "KL qua cân (tấn)", w: 100, kind: "num" },
      { key: "loadStatus", label: "Tải trọng (Roda; 2/3T)", w: 150, kind: "load" },
      { key: "provisionalModel", label: "Mô hình (tạm tính)", w: 100, kind: "num" },
      { key: "provisionalDensity", label: "Tỷ trọng (tạm tính)", w: 100, kind: "num" },
      { key: "deductionAmount", label: "Trừ vơi (đất-m3, than-tấn)", w: 120, kind: "num" },
      { key: "isTraineeVehicle", label: "Xe bổ túc", w: 70, kind: "check" },
      { key: "isRainyDay", label: "Ngày mưa", w: 70, kind: "check" },
      { key: "initialFuel", label: "NL tồn đầu", w: 90, kind: "num" },
      { key: "finalFuel", label: "NL tồn cuối", w: 90, kind: "num" },
      { key: "receivedFuel", label: "NL lĩnh", w: 90, kind: "num" },
      { key: "auto_fuelUsed", label: "NL sử dụng", w: 90, kind: "auto" },
      { key: "operatorBadgeNo", label: "Thẻ lương", w: 110, kind: "combo", opts: operatorOpts },
      { key: "auto_operatorName", label: "Nhân viên", w: 150, kind: "auto" },
      { key: "auto_operatorUnit", label: "Đơn vị", w: 130, kind: "auto" },
      { key: "auto_vehicleUnit", label: "Đơn vị QLTB", w: 130, kind: "auto" },
      { key: "auto_benchGroup", label: "Nhóm tầng nhận tải", w: 120, kind: "auto" },
      { key: "auto_vehicleType", label: "Chủng loại xe", w: 120, kind: "auto" },
      { key: "auto_seamGroup", label: "Nhóm vỉa", w: 130, kind: "auto" },
      { key: "auto_cargoGroup", label: "Nhóm hàng", w: 120, kind: "auto" },
    ],
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [areaOptions, md.excavatorCodeOptions, receivingOptions, unloadingOptions, cargoOptions, md.vehicleCodeOptions, operatorOpts],
  );
  const totalW = 44 + 70 + cols.reduce((n, c) => n + c.w, 0);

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
      case "auto_operatorUnit":
        return md.getOperatorDetails(r.operatorBadgeNo).operatorUnit;
      case "auto_vehicleUnit":
        return md.getVehicleDetails(r.vehicleNo).vehicleManagementUnit;
      case "auto_vehicleType":
        return md.getVehicleDetails(r.vehicleNo).vehicleType;
      case "auto_seamGroup":
        return r.pickupLocation ? (findByCode(rawReceivingPoints, r.pickupLocation)?.seamGroupName ?? "") : "";
      case "auto_cargoGroup":
        // Nhóm hàng theo Chủng loại hàng (nhập mã "Nomin." hay tên "Đất nổ mìn" đều được)
        return r.cargoType ? md.getCargoGroupDetails(nameOfCode(rawCargoTypes, r.cargoType)) : "";
      default:
        // Nhóm tầng nhận tải — công thức dùng chung với máy chủ (xem shared/floorGroup.ts)
        return receivingFloorGroup(r.pickupBench, findByCode(rawExcavationAreas, r.excavationArea) as { areaGroup?: string; code?: string } | undefined);
    }
  };

  // ── Thao tác dòng ───────────────────────────────────────────────────────────────────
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
        year: int(s.year),
        month: int(s.month),
        day: int(s.day),
        shift: s.shift ?? "",
        loadStatus: ls.loadStatus,
        loadStatusNote: ls.loadStatusNote,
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
  // Các ô cách nhau bằng Tab, dòng cách nhau bằng xuống dòng; thứ tự cột dán = thứ tự cột của bảng (cột tự động xám được bỏ qua nhưng vẫn chiếm vị trí).
  const handlePaste = (e: React.ClipboardEvent<HTMLElement>) => {
    const raw = e.clipboardData.getData("text/plain");
    const text = raw.replace(/\r/g, "").replace(/\n+$/, "");
    if (!/[\t\n]/.test(text)) return; // một ô → để ô tự dán như thường
    const td = (e.target as HTMLElement).closest("td[data-c]") as HTMLElement | null;
    if (!td) return;
    e.preventDefault();
    doPaste(text, td);
  };
  /** Điền lưới dán `text` bắt đầu từ ô `td` (dòng/cột lấy từ data-r/data-c). Dùng chung cho dán vào ô nhập và dán khi đang đứng ở ô CHỌN (Năm/Tháng/Ngày/Ca…). */
  const doPaste = (text: string, td: HTMLElement) => {
    const r0 = Number(td.dataset.r);
    const c0 = Number(td.dataset.c);
    const grid = text.split("\n").map((l) => l.split("\t").map((c) => c.trim()));
    // khớp ô chọn theo giá trị, nhãn, hoặc MÃ đứng đầu nhãn "mã - tên" (không phân biệt hoa/thường, bỏ dấu chấm cuối); không khớp thì giữ nguyên chữ dán
    const canon = (opts: Col["opts"], v: string) => {
      // khớp CHÍNH XÁC mã trước (vd có cả "V19" lẫn "V19.") rồi mới so lỏng
      const exact = (opts ?? []).map((o) => (typeof o === "string" ? o : o.value)).find((x) => x === v.trim());
      if (exact) return exact;
      const n = (s: string) => s.toLowerCase().trim().replace(/[.\s]+$/, "");
      const k = n(v);
      for (const o of opts ?? []) {
        const val = typeof o === "string" ? o : o.value;
        const lab = typeof o === "string" ? o : o.label;
        if (n(val) === k || n(lab) === k || n(lab.split(" - ")[0]) === k || n(lab.split(" - ").slice(1).join(" - ")) === k) return val;
      }
      return v;
    };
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
        case "auto":
          return {};
        default:
          return { [c.key]: v };
      }
    };
    setRows((prev) => {
      const next = prev.map((r) => ({ ...r }));
      const last = next[next.length - 1];
      while (next.length < r0 + grid.length) next.push(newRow(last ? { year: last.year, month: last.month, day: last.day, shift: last.shift } : {}));
      grid.forEach((line, i) => {
        line.forEach((v, j) => {
          const c = cols[c0 + j];
          if (c && v !== "") Object.assign(next[r0 + i], patchOf(c, v));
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
  /** Enter trong một ô → xuống ô CÙNG CỘT ở dòng dưới (bỏ qua dòng chỉ xem); đang ở dòng cuối thì tự THÊM DÒNG rồi đứng vào đó. */
  const focusDown = (r: number, c: number) => {
    const root = wrapRef.current;
    const tryFocus = (from: number, upto: number) => {
      for (let rr = from; rr < upto; rr++) {
        const el = root?.querySelector(`td[data-r="${rr}"][data-c="${c}"]`)?.querySelector<HTMLElement>("input:not([type=checkbox]),select");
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
    const srcIdx = f && f.c === ci && rows[f.r] ? f.r : rows.findIndex((r) => hasVal(r, c));
    if (srcIdx < 0) return void toast.error("Chưa có ô nào của cột này có giá trị để điền.");
    const src = rows[srcIdx];
    const patch = Object.fromEntries(keysOf(c).map((k) => [k, src[k] ?? ""]));
    setRows((prev) => prev.map((r) => ({ ...r, ...patch })));
    toast.success(`Đã điền cả cột "${c.label}" theo dòng ${srcIdx + 1}.`);
  };
  /** Cột nào chép sang được cột nào: cùng loại, hoặc cùng là ô chữ/số/chọn (chép nguyên giá trị). */
  const compatible = (a: Col, b: Col) => a.kind === b.kind || (["text", "num", "combo"].includes(a.kind) && ["text", "num", "combo"].includes(b.kind));
  const copyColumn = (srcCi: number, dstCi: number) => {
    const s = cols[srcCi];
    const d = cols[dstCi];
    if (!d) return;
    setRows((prev) => prev.map((r) => ({ ...r, ...(s.kind === "load" ? { loadStatus: r.loadStatus, loadStatusNote: r.loadStatusNote } : { [d.key]: r[s.key] ?? "" }) })));
    toast.success(`Đã chép cột "${s.label}" sang cột "${d.label}".`);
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
  const handleSave = async (andAddNew: boolean) => {
    const filled = rows.map((r, i) => ({ r, n: i + 1 })).filter(({ r }) => !isBlank(r));
    if (filled.length === 0) {
      toast.error("Chưa nhập dòng nào!");
      return;
    }
    for (const { r, n } of filled) {
      if (!dateOf(r)) return void toast.error(`Dòng ${n}: Năm/Tháng/Ngày không hợp lệ.`);
      if (!r.shift.trim()) return void toast.error(`Dòng ${n}: chưa chọn Ca.`);
      if (!r.vehicleNo.trim()) return void toast.error(`Dòng ${n}: chưa chọn Số xe.`);
      if (!r.cargoType.trim()) return void toast.error(`Dòng ${n}: chưa chọn Chủng loại hàng.`);
      if (!(Number(r.tripCount) >= 1)) return void toast.error(`Dòng ${n}: Số chuyến phải từ 1 trở lên.`);
      if (r.loadStatus === "Khác" && !/^\d+\/[1-9]\d*$/.test(r.loadStatusNote.trim().replace(/\s+/g, "")))
        return void toast.error(`Dòng ${n}: Tải trọng "Khác" cần ghi dạng x/y (vd 1/2).`);
    }
    const records = filled.map(({ r }) => ({
      ...r,
      // tra theo MÃ rồi đổi sang TÊN cho phần lưu (đang tra theo tên)
      cargoType: nameOfCode(rawCargoTypes, r.cargoType),
      excavationArea: nameOfCode(rawExcavationAreas, r.excavationArea),
      pickupLocation: nameOfCode(rawReceivingPoints, r.pickupLocation),
      unloadLocationName: nameOfCode(rawUnloadingPoints, r.unloadLocationName),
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
      if (payloads.length === 1) await createMutation.mutateAsync(payloads[0]);
      else await bulkCreateMutation.mutateAsync(payloads);
      toast.success(`Đã lưu ${filled.length} dòng (${payloads.length} phiếu) — đã vào Đối chiếu, xem ở trang Báo chuyến.`);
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
    const onDocPaste = (e: ClipboardEvent) => {
      if (e.defaultPrevented) return;
      const a = document.activeElement as HTMLElement | null;
      if (!a || !wrapRef.current?.contains(a)) return;
      const td = a.closest("td[data-c]") as HTMLElement | null;
      if (!td) return;
      const text = (e.clipboardData?.getData("text/plain") ?? "").replace(/\r/g, "").replace(/\n+$/, "");
      if (!/[\t\n]/.test(text)) return;
      e.preventDefault();
      pasteRef.current(text, td);
    };
    document.addEventListener("paste", onDocPaste);
    return () => document.removeEventListener("paste", onDocPaste);
  }, [isOpen]);

  useModalShortcuts({ isOpen: isOpen && !smartOpen, mode: "add", onAddTrip: addRow, onSave: handleSave });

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

  return (
    <>
      {smartOpen && <SmartEntryDialog kind="transport" options={smartOptions} onAdd={handleSmartAdd} onClose={() => setSmartOpen(false)} />}
      <Dialog open={isOpen && !smartOpen} onOpenChange={(o) => !o && onClose()}>
        <DialogContent
          className="w-[99vw] max-w-[99vw] sm:max-w-[99vw] h-[96vh] max-h-[96vh] flex flex-col p-0 bg-white dark:bg-gray-950 border border-gray-200 dark:border-gray-800 shadow-2xl rounded-xl overflow-hidden [&>button:last-child]:hidden"
        >
          <DialogHeader className="flex flex-row items-center justify-between px-5 py-3 border-b border-gray-200 dark:border-gray-800 shrink-0">
            <div className="flex items-center gap-2.5">
              <div className="p-2 rounded-lg bg-blue-100 dark:bg-blue-950 text-blue-700 dark:text-blue-300">
                <Truck className="w-5 h-5" />
              </div>
              <div>
                <DialogTitle className="text-base font-bold">Tạo mới nhập liệu vận tải</DialogTitle>
                <p className="text-xs text-gray-500">Nhập nhiều dòng một lúc — mỗi dòng một chuyến; các dòng cùng ngày, ca, số xe, thẻ lương tự gom thành một phiếu khi lưu.</p>
              </div>
            </div>
            <button type="button" onClick={onClose} aria-label="Đóng" className="p-1.5 rounded-md hover:bg-gray-100 dark:hover:bg-gray-800">
              <X className="w-5 h-5" />
            </button>
          </DialogHeader>

          <div className="flex-1 min-h-0 flex flex-col px-5 py-3 gap-2">
            <div className="flex items-center justify-between shrink-0">
              <span className="text-xs font-bold text-blue-700 dark:text-blue-400 tracking-widest uppercase">Danh sách chuyến ({filledCount} dòng đã nhập)</span>
              <div className="flex items-center gap-2">
                <Button variant="outline" size="sm" onClick={addRow} className="h-8 text-xs gap-1.5 border-blue-500 text-blue-700 hover:bg-blue-50 font-semibold">
                  <Plus className="w-3.5 h-3.5" />
                  Thêm dòng (F3)
                </Button>
                <Button variant="outline" size="sm" onClick={() => setSmartOpen(true)} className="h-8 text-xs gap-1.5 border-amber-500 text-amber-700 hover:bg-amber-50 font-semibold">
                  <Sparkles className="w-3.5 h-3.5" />
                  Nhập liệu thông minh (Ảnh/Excel)
                </Button>
              </div>
            </div>

            <div ref={wrapRef} data-grid-paste="off" className="relative flex-1 min-h-0 flex flex-col">
              {/* gợi ý cho các ô Năm/Tháng/Ngày/Ca (ô gõ, dán được) */}
              <datalist id="tdl-year">{yearOpts.map((y) => <option key={y} value={y} />)}</datalist>
              <datalist id="tdl-month">{Array.from({ length: 12 }, (_, i) => <option key={i} value={String(i + 1)} />)}</datalist>
              <datalist id="tdl-day">{Array.from({ length: 31 }, (_, i) => <option key={i} value={String(i + 1)} />)}</datalist>
              <datalist id="tdl-shift">{md.shiftOptions.map((o) => <option key={o.value} value={o.value} label={o.label} />)}</datalist>
            <div className="flex-1 min-h-0 overflow-auto border border-gray-200 dark:border-gray-700 rounded-lg">
              <table className="border-collapse text-xs" style={{ width: totalW, minWidth: totalW }}>
                <thead className="sticky top-0 z-10">
                  <tr className="bg-gray-100 dark:bg-gray-900 text-gray-800 dark:text-gray-100 font-bold">
                    <th className={`${bd} px-1 py-2 text-center`} style={{ width: 44 }}>
                      STT
                    </th>
                    {cols.map((c, ci) => (
                      <th key={c.key} className={`${bd} px-1.5 py-2 text-left align-top ${c.kind === "auto" ? "bg-gray-200/70 dark:bg-gray-800" : ""}`} style={{ width: c.w }}>
                        {c.label}
                        {c.req && <span className="text-red-500"> *</span>}
                        {copyable(c) && (
                          <button type="button" title="Điền cả cột / sao chép cột…" onClick={(e) => openPop(e, "colMenu", ci)} className="ml-1 inline-flex align-middle p-0.5 rounded hover:bg-blue-100 text-blue-700 font-normal">
                            <MoreHorizontal className="w-4 h-4" />
                          </button>
                        )}
                      </th>
                    ))}
                    <th className={`${bd} px-1 py-2`} style={{ width: 70 }} />
                  </tr>
                </thead>
                <tbody
                  onPaste={handlePaste}
                  onKeyDown={onCellKeyDown}
                  onFocusCapture={(e) => {
                    const td = (e.target as HTMLElement).closest("td[data-c]") as HTMLElement | null;
                    if (td) lastFocus.current = { r: Number(td.dataset.r), c: Number(td.dataset.c) };
                  }}
                >
                  {rows.map((r, i) => (
                    <tr key={r._id} className="hover:bg-blue-50/40 dark:hover:bg-blue-950/20">
                      <td className={`${bd} px-1 py-1 text-center text-gray-500`}>{i + 1}</td>
                      {cols.map((c, ci) => (
                        <td key={c.key} data-r={i} data-c={ci} className={`${bd} px-1 py-1`}>
                          {renderCell(r, c, i)}
                        </td>
                      ))}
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
                    </tr>
                  ))}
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
              mode="add"
              sessionsCount={filledCount}
              isSaving={saving}
              onCancel={onClose}
              onSaveAndNew={() => handleSave(true)}
              onSave={() => handleSave(false)}
            />
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
};
