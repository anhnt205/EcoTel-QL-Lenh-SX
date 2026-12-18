import { useEffect, useMemo, useRef, useState } from "react";
import { DraftBanner, useDraft } from "@/lib/useDraft";
import { toast } from "sonner";
import { MonthRangePicker, splitByMonth } from "../design/MonthInput";
import DIcon from "../design/DIcon";
import { ColResizer, ColumnToggleButton, TableLayoutButton, useTableLayout } from "../design/tableLayout";
import ViewGrid, { type ViewColumn } from "../design/ViewGrid";
import { MatrixQuickImportDialog, type MxResult } from "../design/MatrixQuickImportDialog";
import { moveItem, useRowDnD } from "../design/useRowDnD";
import { ColumnFillMenu } from "@/components/table/ColumnFillMenu";
import { RowCopyMenu } from "@/components/table/RowCopyMenu";
import { parseRowSpec } from "@/lib/rowCopy";
import { isFilled, pickSourceRow, useFocusedRow } from "@/lib/columnFill";
import "@/styles/catalog-design.css";
import {
  Combobox,
  ComboboxChip,
  ComboboxChips,
  ComboboxChipsInput,
  ComboboxContent,
  ComboboxEmpty,
  ComboboxItem,
  ComboboxList,
  ComboboxValue,
  useComboboxAnchor,
} from "@/components/ui/combobox";
import api from "@/config/api.config";
import { createCatalogService } from "../catalogService";
import { densityParameterConfig } from "../configs";
import type { DensityBatch, DensityParameterResponse } from "./types";
import { refLabel, refOptionProps } from "../design/refLookup";
import { FlatErrorPanel, jumpToRowEl, useFlatRowErrors } from "@/modules/dataentry/components/FlatRowErrors";
import { FlatFilterButton, FlatFilterStatus, useFlatRowFilter } from "@/modules/dataentry/components/FlatRowFilter";
import { uniqProblems, type RowErrors, type RowProblem } from "@/modules/dataentry/shared/flatRowErrors";

interface CargoTypeOption {
  id: number;
  code: string;
  name: string;
  cargoGroupName?: string | null;
  acceptanceProductName?: string | null;
  ttlClhName?: string | null;
}

interface ExcavationAreaOption {
  id: number;
  code?: string | null;
  name: string;
}

/** Payload gửi lên — khớp `DensityParameterRequest` phía backend. */
interface DensityParameterPayload {
  id?: number;
  cargoTypeId: number;
  excavationAreaId: number | null;
  effectiveFrom: string;
  effectiveTo: string;
  densityWet: number | null;
  densityDry: number | null;
  note: string | null;
}

/** Một khoảng thời gian hiệu lực trong năm, gắn liền một dòng nhập tỷ trọng. */
interface Period {
  id: number;
  effectiveFrom: string;
  effectiveTo: string;
  densityWet: string;
  densityDry: string;
  note: string;
}

/** Một chủng loại hàng đã chọn, kèm các khoảng thời gian của nó. */
interface Group {
  cargoTypeCode: string;
  /** Khu vực xúc riêng của nhóm — chỉ dùng khi SỬA CẢ NĂM (mỗi nhóm một khu vực). Bỏ trống (undefined) = lấy khu vực chọn chung ở trên. */
  areaId?: number | null;
  periods: Period[];
}

/** Cột của bảng nhập (không kể STT và nút xoá) — dùng cho "Hiển thị bảng": kéo độ rộng, độ cao hàng như bảng Chủng loại hàng. */
const DENSITY_COLS = [
  { key: "time", label: "Thời gian" },
  { key: "code", label: "Mã chủng loại hàng" },
  { key: "name", label: "Chủng loại hàng" },
  { key: "group", label: "Nhóm chủng loại hàng" },
  { key: "spnt", label: "Sản phẩm nghiệm thu" },
  { key: "ttl", label: "TTL CLH" },
  { key: "dry", label: "Tỷ trọng (không QA)" },
  { key: "wet", label: "Tỷ trọng (QA)" },
  { key: "note", label: "Ghi chú" },
];
/** Cột được phép ẩn ở bảng NHẬP (không bắt buộc, không định danh) — xem `hid`. */
const DENSITY_HIDEABLE = new Set(["name", "group", "spnt", "ttl", "note"]);
/** Bảng nhập (Tạo mới / Sửa / Sửa cả năm / Sao chép) có cột Khu vực xúc ở TỪNG DÒNG như bảng xem — một năm gồm nhiều khu vực (Cao Sơn, Khe Chàm…), mỗi mã hàng có dòng riêng cho từng khu vực (2026-12-18). */
const DENSITY_COLS_AREA = [DENSITY_COLS[0], { key: "area", label: "Khu vực xúc" }, ...DENSITY_COLS.slice(1)];
const DENSITY_VIEW_COLS: ViewColumn[] = DENSITY_COLS.map((c) => ({
  ...c,
  align: c.key === "dry" || c.key === "wet" ? "right" : "left",
  strong: c.key === "code",
}));
type DensityViewRow = { g: Group; p: Period; c?: CargoTypeOption; areaName?: string };
const densityViewText = (r: DensityViewRow, k: string): string => {
  switch (k) {
    case "time":
      return `${formatVN(r.p.effectiveFrom)} – ${formatVN(r.p.effectiveTo)}`;
    case "area":
      return r.areaName ?? "";
    case "code":
      return r.g.cargoTypeCode;
    case "name":
      return r.c?.name ?? "";
    case "group":
      return r.c?.cargoGroupName ?? "";
    case "spnt":
      return r.c?.acceptanceProductName ?? "";
    case "ttl":
      return r.c?.ttlClhName ?? "";
    case "dry":
      return r.p.densityDry;
    case "wet":
      return r.p.densityWet;
    default:
      return r.p.note;
  }
};

/** Cột nhập được của bảng → trường của khoảng thời gian (menu "⋯" điền cả cột / chép cột). Cột tĩnh (mã, tên, nhóm…) không có. */
const DENSITY_FILL: Record<string, (keyof Omit<Period, "id">)[]> = {
  time: ["effectiveFrom", "effectiveTo"],
  dry: ["densityDry"],
  wet: ["densityWet"],
  note: ["note"],
};

/** Bề rộng tối thiểu từng cột (px): ô nhập/ô ngày cần rộng hơn chữ đang có. */
const DENSITY_FLOOR: Record<string, number> = { time: 370, area: 170, code: 100, name: 100, group: 100, spnt: 100, ttl: 80, dry: 130, wet: 120, note: 150 };
/** Chữ dùng để đo "vừa nội dung": chỉ các cột tĩnh (cột có ô nhập/ô ngày dùng bề rộng tối thiểu, tránh cột nhảy khi gõ). */
const densityFitText = (r: DensityViewRow, k: string): string => (["time", "area", "dry", "wet", "note"].includes(k) ? "" : densityViewText(r, k));

const currentYear = new Date().getFullYear();
const YEAR_OPTIONS = Array.from({ length: 7 }, (_, i) => currentYear - 3 + i);

const defaultPeriod = (year: number, nextId: () => number): Period => ({
  id: nextId(),
  effectiveFrom: `${year}-01-01`,
  effectiveTo: `${year}-12-31`,
  densityWet: "",
  densityDry: "",
  note: "",
});

/** yyyy-MM-dd, tính theo UTC-nửa đêm để tránh lệch ngày do múi giờ máy khách. */
const parseISO = (s: string) => new Date(`${s}T00:00:00Z`);
const toISO = (d: Date) => d.toISOString().slice(0, 10);
const ONE_DAY_MS = 86_400_000;

/** Chỉ dùng để HIỂN THỊ cột "Thời gian" ở chế độ xem — dạng tháng/năm (MM/yyyy); ô nhập vẫn chọn đến ngày. */
const formatVN = (s: string) => {
  const [y, m] = s.split("-");
  return `${m}/${y}`;
};

/**
 * MỌI cặp khoảng chồng lấn nhau (khoảng sau bắt đầu trước khi khoảng trước kết thúc) — 2026-12-05 (chủ dự án: "báo thiếu chỗ nào,
 * nháy đỏ lên"): trả đủ các cặp để tô đỏ mọi khoảng liên quan, không chỉ báo "có chồng lấn" như trước.
 */
const overlapPairs = <P extends { effectiveFrom: string; effectiveTo: string }>(list: P[]): [P, P][] => {
  const ok = list.filter((p) => p.effectiveFrom && p.effectiveTo && p.effectiveFrom <= p.effectiveTo);
  const out: [P, P][] = [];
  for (let i = 0; i < ok.length; i++)
    for (let j = i + 1; j < ok.length; j++)
      if (ok[i].effectiveFrom <= ok[j].effectiveTo && ok[j].effectiveFrom <= ok[i].effectiveTo) out.push([ok[i], ok[j]]);
  return out;
};

/** Ô có giá trị nhưng không đọc được thành số (vd dán từ Excel/ảnh ra chữ). */
const notNumber = (s: string) => !!s.trim() && !Number.isFinite(Number(s.trim().replace(",", ".")));

type ErrTdProps = { "data-err"?: string; title?: string; className: string; style?: React.CSSProperties };
/**
 * Thuộc tính <td> ô lỗi theo mẫu chung (FlatRowErrors.cellProps) — 2026-12-05: thêm nền đỏ nhạt INLINE vì CSS `.entry-clean` tô nền
 * dòng chẵn (#f2f7ff) đè mất lớp `bg-red-100` của mẫu chung.
 */
const errTd = (ep: ErrTdProps, className = "", style?: React.CSSProperties) => ({
  "data-err": ep["data-err"],
  title: ep.title,
  className: `${className} ${ep.className}`.trim(),
  style: { ...style, ...ep.style },
});
/** Thuộc tính <td> ô STT theo mẫu chung (FlatRowErrors.sttProps) — nền đỏ đậm, chữ trắng INLINE (lý do như `errTd`). */
const errStt = (sp: Omit<ErrTdProps, "data-err">, style?: React.CSSProperties) => ({
  title: sp.title,
  className: sp.title ? sp.className : "",
  style: { ...style, ...sp.style },
});


/** Sửa một ô ngày thì tự nối tiếp khoảng liền kề trong cùng mã hàng: đổi "Đến" → "Từ" của khoảng SAU = Đến + 1 ngày; đổi "Từ" → "Đến" của khoảng TRƯỚC = Từ − 1 ngày. */
const chainPeriods = <P extends { id: number; effectiveFrom: string; effectiveTo: string }>(
  periods: P[],
  periodId: number,
  key: "effectiveFrom" | "effectiveTo",
  value: string,
): P[] => {
  const idx = periods.findIndex((p) => p.id === periodId);
  if (idx === -1) return periods;
  const out = periods.map((p) => (p.id === periodId ? { ...p, [key]: value } : p));
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return out;
  const shifted = (days: number) => toISO(new Date(parseISO(value).getTime() + days * ONE_DAY_MS));
  if (key === "effectiveTo" && idx + 1 < out.length) out[idx + 1] = { ...out[idx + 1], effectiveFrom: shifted(1) };
  if (key === "effectiveFrom" && idx > 0) out[idx - 1] = { ...out[idx - 1], effectiveTo: shifted(-1) };
  return out;
};

type Mode = "create" | "view" | "edit" | "editYear" | "copyYear";

/** Dời một ngày yyyy-MM-dd sang năm khác (29/02 sang năm không nhuận → 28/02). */
const shiftToYear = (iso: string, y: number) => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(iso)) return iso;
  const mmdd = iso.slice(5);
  const d = mmdd === "02-29" && new Date(y, 1, 29).getMonth() !== 1 ? "02-28" : mmdd;
  return `${y}-${d}`;
};

/** Chữ ký so sánh nội dung bảng (bỏ id nội bộ) — để biết bảng đang sửa có khác bản gốc không. */
const densitySig = (v: { year: number; excavationAreaId: string; cargoTypeCodes: string[]; groups: Group[] }) =>
  JSON.stringify([
    v.year,
    v.excavationAreaId,
    v.cargoTypeCodes,
    // đồng bộ nhóm luôn xếp theo thứ tự mã đã chọn → chuẩn hoá thứ tự trước khi so để bảng chưa sửa không bị coi là "đã khác"
    [...v.groups]
      .sort((a, b) => v.cargoTypeCodes.indexOf(a.cargoTypeCode) - v.cargoTypeCodes.indexOf(b.cargoTypeCode))
      .map((g) => [g.cargoTypeCode, g.areaId ?? null, g.periods.map((p) => [p.effectiveFrom, p.effectiveTo, p.densityWet, p.densityDry, p.note])]),
  ]);

/** Bảng ban đầu của chế độ SỬA/SAO CHÉP cả năm — phải khớp đúng cách effect nạp dữ liệu ở `DensityAddModal`. */
const densitySeedSig = (recs: DensityParameterResponse[], mode: Mode): string => {
  const srcYear = Number(recs[0].effectiveFrom.slice(0, 4));
  const targetYear = mode === "copyYear" ? srcYear + 1 : srcYear;
  const areaSet = new Set(recs.map((r) => r.excavationAreaId ?? null));
  const onlyArea = areaSet.size === 1 ? [...areaSet][0] : null;
  const byKey = new Map<string, Group>();
  [...recs]
    .sort((a, b) => a.id - b.id) /* thứ tự đã nhập (id tăng dần) — không tự xếp lại theo mã hàng */
    .forEach((r) => {
      const key = `${r.excavationAreaId ?? "null"}|${r.cargoTypeCode}`;
      let g = byKey.get(key);
      if (!g) {
        g = { cargoTypeCode: r.cargoTypeCode, areaId: r.excavationAreaId, periods: [] };
        byKey.set(key, g);
      }
      g.periods.push({
        id: 0,
        effectiveFrom: mode === "copyYear" ? shiftToYear(r.effectiveFrom, targetYear) : r.effectiveFrom,
        effectiveTo: mode === "copyYear" ? shiftToYear(r.effectiveTo, targetYear) : r.effectiveTo,
        densityWet: r.densityWet == null ? "" : String(r.densityWet),
        densityDry: r.densityDry == null ? "" : String(r.densityDry),
        note: r.note ?? "",
      });
    });
  const seeded = [...byKey.values()];
  return densitySig({ year: targetYear, excavationAreaId: onlyArea != null ? String(onlyArea) : "", cargoTypeCodes: [...new Set(seeded.map((g) => g.cargoTypeCode))], groups: seeded });
};

/**
 * Modal "Thêm mới tỷ trọng" — thiết kế riêng cho danh mục Tỷ trọng, thay cho
 * modal chung `CatalogFormModal`. Dùng chung cho CẢ BA việc: thêm mới, xem
 * chi tiết một LÔ đã lưu, và sửa một lô đã lưu — chỉ khác nhau ở `mode`.
 *
 * Khác biệt cốt lõi với modal chung: người dùng không gõ tay từng dòng.
 * Chọn NĂM + Khu vực xúc (áp dụng chung cho cả lượt nhập) rồi chọn NHIỀU mã
 * chủng loại hàng — bảng tự sinh một dòng cho mỗi mã, tự điền tên/nhóm/SPNT/
 * TTL CLH từ danh mục Chủng loại hàng, người dùng chỉ còn gõ hai ô tỷ trọng.
 * MỌI dòng đều có nút "+" để tách khoảng thời gian của chính dòng đó thành
 * hai — bấm lại vào khoảng vừa tách được tiếp, nên chia được thành bao
 * nhiêu khoảng nhỏ tuỳ ý trong năm, không giới hạn một lần chia đôi.
 *
 * Lưu xuống vẫn PHẲNG — mỗi khoảng thời gian của mỗi mã hàng là một bản ghi
 * `DensityParameterRequest` riêng, gửi qua `/density-parameters/bulk`. Tầng
 * "phiếu"/"lô" trên màn hình chỉ là cách nhập/xem cho nhanh, không có gì lưu
 * thêm — bảng danh mục ngoài tự gộp lại thành LÔ từ đúng các bản ghi phẳng
 * này (xem `types.ts#groupIntoBatches`).
 *
 * Chế độ SỬA lưu bằng cách THAY THẾ toàn bộ lô: tạo bộ bản ghi mới trước
 * (nếu lỗi thì dữ liệu cũ còn nguyên, không mất gì), chỉ xoá các bản ghi cũ
 * SAU KHI tạo mới thành công — tránh khoảng hở kiểu "xoá trước, lỡ tạo mới
 * lỗi thì mất trắng dữ liệu".
 */
export function DensityAddModal({
  open,
  mode = "create",
  batch,
  yearRecords,
  onClose,
  onSaved,
}: {
  open: boolean;
  /** "create" thêm mới trống · "view" chỉ xem · "edit" sửa một lô đã có · "editYear" sửa cả năm · "copyYear" sao chép cả năm sang năm mới. */
  mode?: Mode;
  /** Lô hiện có — bắt buộc khi `mode` là "view"/"edit", bỏ trống khi "create". */
  batch?: DensityBatch;
  /** Mọi bản ghi của một NĂM — bắt buộc khi `mode` là "editYear" (sửa cả bảng tỷ trọng của năm). */
  yearRecords?: DensityParameterResponse[];
  onClose: () => void;
  onSaved: () => void;
}) {
  const service = useMemo(
    () => createCatalogService<DensityParameterPayload>(densityParameterConfig.basePath),
    [],
  );

  const isReadOnly = mode === "view";
  /** Sửa/sao chép CẢ NĂM: nạp mọi bản ghi của năm, khu vực xúc chọn chung ở ô trên cùng. */
  const yearMode = mode === "editYear" || mode === "copyYear";
  /** Chỉnh sửa = sửa dữ liệu ĐÃ CÓ: không thêm/bớt mã hàng, khoảng thời gian */
  const lockStructure = mode === "edit" || mode === "editYear";

  const [year, setYear] = useState(currentYear);
  const [excavationAreaId, setExcavationAreaId] = useState<string>("");
  const [cargoTypeCodes, setCargoTypeCodes] = useState<string[]>([]);
  const [groups, setGroups] = useState<Group[]>([]);
  const [cargoTypes, setCargoTypes] = useState<CargoTypeOption[]>([]);
  const [cargoReload, setCargoReload] = useState(0);
  const [excavationAreas, setExcavationAreas] = useState<ExcavationAreaOption[]>([]);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [quickOpen, setQuickOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // 2026-12-05 (chủ dự án: "tương tự các UI tạo mới khác cũng báo thế này nhé"): lỗi theo dòng theo mẫu chung của bảng nhập liệu
  const rowErrors = useFlatRowErrors();
  const tableWrapRef = useRef<HTMLDivElement>(null);

  const cargoAnchorRef = useComboboxAnchor();
  const periodIdRef = useRef(0);
  const nextPeriodId = () => ++periodIdRef.current;

  // year đổi không được kéo lùi ngày của các nhóm ĐÃ có — chỉ nhóm MỚI sinh
  // ra sau đó mới dùng năm hiện tại. Giữ trong ref để effect dưới không phải
  // liệt kê `year` vào deps (liệt kê vào sẽ viết đè ngày của nhóm cũ).
  const yearRef = useRef(year);
  yearRef.current = year;
  // khu vực chọn chung ở trên — dùng cho nhóm MỚI thêm khi sửa cả năm
  const areaRef = useRef(excavationAreaId);
  areaRef.current = excavationAreaId;

  /**
   * Dữ liệu gốc để dựng nhóm khi `cargoTypeCodes` đổi — bản ghi có sẵn của
   * lô (view/edit) thắng giá trị mặc định "cả năm, tỷ trọng trống" của chế
   * độ thêm mới. Khoá bằng mã hàng vì trong MỘT lô, mỗi mã hàng có nhiều
   * nhất một bản ghi (khoá gộp của lô đã cố định Thời gian + Khu vực xúc).
   */
  const seedByCode = useMemo(() => {
    const m = new Map<string, DensityBatch["records"][number]>();
    batch?.records.forEach((r) => m.set(r.cargoTypeCode, r));
    return m;
  }, [batch]);

  // Nạp lại từ đầu mỗi lần mở. "view"/"edit" nạp từ lô truyền vào; "create"
  // nạp trống — đóng rồi mở lại coi như một lượt nhập mới. KHÔNG dựng
  // `groups` ở đây: effect đồng bộ theo `cargoTypeCodes` bên dưới đảm nhiệm
  // việc đó, để chỉ có DUY NHẤT một chỗ ghi vào `groups` — hai effect cùng
  // ghi vào state đó trong cùng một lượt render sẽ đua nhau bằng closure cũ
  // và effect chạy sau ghi đè mất kết quả của effect chạy trước.
  useEffect(() => {
    if (!open) return;
    setError(null);
    rowErrors.clear();
    if (batch) {
      setYear(Number(batch.effectiveFrom.slice(0, 4)));
      setExcavationAreaId(batch.excavationAreaId != null ? String(batch.excavationAreaId) : "");
      setCargoTypeCodes(batch.records.map((r) => r.cargoTypeCode));
    } else if ((mode === "editYear" || mode === "copyYear") && yearRecords?.length) {
      // SỬA CẢ NĂM: dựng nhóm trực tiếp từ MỌI bản ghi của năm — mỗi nhóm = (khu vực xúc, mã hàng), các khoảng thời gian theo thứ tự ngày.
      const srcYear = Number(yearRecords[0].effectiveFrom.slice(0, 4));
      // SAO CHÉP: mặc định sang năm kế tiếp (đổi ô Năm thì dời toàn bộ ngày theo); SỬA: giữ nguyên năm
      const targetYear = mode === "copyYear" ? srcYear + 1 : srcYear;
      setYear(targetYear);
      // khu vực chung: nếu mọi bản ghi cùng một khu vực thì chọn sẵn khu vực đó (nhiều khu vực → ô hiện "Nhiều khu vực", dòng giữ nguyên)
      const areaSet = new Set(yearRecords.map((r) => r.excavationAreaId ?? null));
      const onlyArea = areaSet.size === 1 ? [...areaSet][0] : null;
      setExcavationAreaId(onlyArea != null ? String(onlyArea) : "");
      const byKey = new Map<string, Group>();
      [...yearRecords]
        .sort((a, b) => a.id - b.id) /* thứ tự đã nhập (id tăng dần) — không tự xếp lại theo mã hàng */
        .forEach((r) => {
          const key = `${r.excavationAreaId ?? "null"}|${r.cargoTypeCode}`;
          let g = byKey.get(key);
          if (!g) {
            g = { cargoTypeCode: r.cargoTypeCode, areaId: r.excavationAreaId, periods: [] };
            byKey.set(key, g);
          }
          g.periods.push({
            id: nextPeriodId(),
            effectiveFrom: mode === "copyYear" ? shiftToYear(r.effectiveFrom, targetYear) : r.effectiveFrom,
            effectiveTo: mode === "copyYear" ? shiftToYear(r.effectiveTo, targetYear) : r.effectiveTo,
            densityWet: r.densityWet == null ? "" : String(r.densityWet),
            densityDry: r.densityDry == null ? "" : String(r.densityDry),
            note: r.note ?? "",
          });
        });
      const seeded = [...byKey.values()];
      setGroups(seeded);
      setCargoTypeCodes([...new Set(seeded.map((g) => g.cargoTypeCode))]);
    } else {
      setYear(currentYear);
      setExcavationAreaId("");
      setCargoTypeCodes([]);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, batch, yearRecords, mode]);

  useEffect(() => {
    if (!open) return;
    (async () => {
      try {
        const res = await api.get("/cargo-types", { params: { size: 500 } });
        const list = (res.data?.data?.content ?? res.data?.data ?? []) as CargoTypeOption[];
        setCargoTypes(list);
      } catch {
        toast.error("Không tải được danh sách chủng loại hàng.");
      }
    })();
    (async () => {
      try {
        const res = await api.get("/excavation-areas", { params: { size: 500 } });
        const list = (res.data?.data?.content ?? res.data?.data ?? []) as ExcavationAreaOption[];
        setExcavationAreas(list);
      } catch {
        toast.error("Không tải được danh sách khu vực xúc.");
      }
    })();
  }, [open, cargoReload]);

  const cargoByCode = useMemo(
    () => new Map(cargoTypes.map((c) => [c.code, c])),
    [cargoTypes],
  );

  // Đồng bộ nhóm theo lựa chọn mã hàng: thêm nhóm mới (kế thừa bản ghi có
  // sẵn trong `seedByCode` nếu có, không thì một khoảng = cả năm), giữ
  // nguyên dữ liệu đã gõ của nhóm còn được chọn, bỏ nhóm bị bỏ chọn.
  useEffect(() => {
    setGroups((prev) => {
      // giữ MỌI nhóm của mã còn được chọn (khi sửa cả năm một mã có thể có nhiều nhóm theo khu vực), thêm nhóm cho mã mới
      const kept = prev.filter((g) => cargoTypeCodes.includes(g.cargoTypeCode));
      const have = new Set(kept.map((g) => g.cargoTypeCode));
      const added = cargoTypeCodes.filter((c) => !have.has(c)).map((code): Group => {
        const seed = seedByCode.get(code);
        if (seed) {
          return {
            cargoTypeCode: code,
            periods: [
              {
                id: nextPeriodId(),
                effectiveFrom: seed.effectiveFrom,
                effectiveTo: seed.effectiveTo,
                densityWet: seed.densityWet == null ? "" : String(seed.densityWet),
                densityDry: seed.densityDry == null ? "" : String(seed.densityDry),
                note: seed.note ?? "",
              },
            ],
          };
        }
        return {
          cargoTypeCode: code,
          ...(mode === "editYear" || mode === "copyYear" ? { areaId: areaRef.current ? Number(areaRef.current) : null } : null),
          periods: [defaultPeriod(yearRef.current, nextPeriodId)],
        };
      });
      const order = new Map(cargoTypeCodes.map((c, i) => [c, i]));
      return [...kept, ...added].sort((a, b) => (order.get(a.cargoTypeCode) ?? 0) - (order.get(b.cargoTypeCode) ?? 0));
    });
  }, [cargoTypeCodes, seedByCode]);

  // Chế độ XEM: danh sách phẳng (mỗi khoảng thời gian một dòng) cho bảng gọn có lọc cột / ẩn hiện cột
  /** Tên khu vực xúc của một nhóm (riêng của nhóm, không có thì khu vực chọn chung ở trên; trống = Tất cả khu vực). */
  const areaIdOf = (g: Group): number | null => (g.areaId !== undefined ? g.areaId : excavationAreaId ? Number(excavationAreaId) : null);
  const areaNameOf = (g: Group) => {
    const id = areaIdOf(g);
    if (id == null) return "Tất cả khu vực";
    const a = excavationAreas.find((x) => x.id === id);
    return a ? a.name || a.code || "" : "";
  };
  const viewRows = useMemo(
    () =>
      groups.flatMap((g) => {
        const c = cargoByCode.get(g.cargoTypeCode);
        const areaName = areaNameOf(g);
        return g.periods.map((p) => ({ g, p, c, areaName }));
      }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [groups, cargoByCode, excavationAreas, excavationAreaId],
  );
  // 2026-12-08 (chủ dự án: "thêm lọc như ở bảng vào trong các ô nhập liệu"): phễu lọc kiểu Excel ở tiêu đề cột của bảng nhập — mỗi
  // khoảng thời gian một dòng (id = id khoảng, khớp data-row-id); chỉ ẨN dòng, Lưu vẫn lưu tất cả
  const rowFilter = useFlatRowFilter(
    viewRows,
    (r, _i, k) => (k === "time" && !(r.p.effectiveFrom && r.p.effectiveTo) ? "" : densityViewText(r, k).trim()),
    (r) => String(r.p.id),
  );
  /** Khoảng thời gian đang bị lọc ẩn? */
  const filteredOut = (p: Period) => rowFilter.hidden.has(String(p.id));
  /** Tới dòng lỗi — dòng đang bị lọc ẩn thì bỏ lọc trước. */
  const jumpTo = (id: string) => {
    if (rowFilter.hidden.has(id)) {
      rowFilter.clear();
      setTimeout(() => jumpToRowEl(tableWrapRef.current, id), 50);
    } else jumpToRowEl(tableWrapRef.current, id);
  };
  const cols = DENSITY_COLS_AREA;
  // Kéo thả đổi vị trí NHÓM mã hàng (hàm di chuyển gán sau early return qua ref)
  const moveRef = useRef<(from: number, to: number) => void>(() => {});
  const dnd = useRowDnD((f, t) => moveRef.current(f, t));
  const layout = useTableLayout(mode === "editYear" ? "popup:density-edit-year" : "popup:density-add", cols, viewRows, densityFitText, (k) => DENSITY_FLOOR[k] ?? 100, 48);
  // Menu "⋯" ở tiêu đề cột: dòng đang đứng = chỉ số PHẲNG (mã hàng × khoảng thời gian), gắn qua `data-r` ở mỗi <tr>
  const { focusedRow, onFocusCapture } = useFocusedRow();

  // Nháp bản nhập dở (chỉ Thêm mới) — xem lib/useDraft.tsx; nút "Bản nháp" ở góc phải mở lại đúng cửa sổ này.
  const draftValue = useMemo(() => ({ year, excavationAreaId, cargoTypeCodes, groups }), [year, excavationAreaId, cargoTypeCodes, groups]);
  // SỬA/SAO CHÉP cả năm cũng có nháp (khoá riêng theo năm); chỉ lưu khi bảng đã KHÁC bản gốc. Trang bỏ `yearRecords` ngay lúc đóng
  // → nhớ lại năm/chữ ký gốc lần cuối để lần ghi nháp lúc đóng vẫn đúng khoá, đúng tên.
  const lastYearKey = useRef<string | null>(null);
  const lastSeedSig = useRef<string | null>(null);
  const seedSigNow = useMemo(() => (yearMode && yearRecords?.length ? densitySeedSig(yearRecords, mode) : null), [yearMode, yearRecords, mode]);
  if (seedSigNow && yearRecords?.length) {
    lastYearKey.current = yearRecords[0].effectiveFrom.slice(0, 4);
    lastSeedSig.current = seedSigNow;
  }
  const yk = lastYearKey.current;
  const draftKind = mode === "copyYear" ? "copy" : "edit";
  const draft = useDraft(
    mode === "create" ? "density-add" : yearMode && yk ? `density-${draftKind}:${yk}` : null,
    draftValue,
    open && (mode === "create" || (yearMode && !!yk)),
    (v) => (mode === "create" ? v.cargoTypeCodes.length === 0 : lastSeedSig.current == null || densitySig(v) === lastSeedSig.current),
    mode === "create"
      ? { title: "Thêm mới Tỷ trọng" }
      : { title: `${mode === "copyYear" ? "Sao chép" : "Sửa"} Tỷ trọng năm ${yk}`, recordId: `${draftKind}:${yk}` },
    (d) => applyDraft(d),
  );
  /** Đổ nháp vào bảng: cấp lại id khoảng thời gian (bộ đếm id khởi đầu từ 0 sau khi tải lại trang). */
  const applyDraft = (d: typeof draftValue) => {
    setYear(d.year);
    setExcavationAreaId(d.excavationAreaId);
    setGroups(d.groups.map((g) => ({ ...g, periods: g.periods.map((p) => ({ ...p, id: nextPeriodId() })) })));
    setCargoTypeCodes(d.cargoTypeCodes); // effect đồng bộ giữ nguyên các nhóm đã khôi phục theo mã hàng
  };

  /**
   * 2026-12-05 (chủ dự án: "cả 2 bảng nếu thiếu trường thì khi ấn xác nhận phải báo thiếu chỗ nào, nháy đỏ lên, còn nếu vẫn đang dán
   * thì ko cần báo, trường nào chưa nhận được cũng nháy đỏ", "ghi dòng số: lỗi nhé", "tương tự các UI tạo mới khác cũng báo thế này
   * nhé"): kiểm MỌI khoảng thời gian (mỗi khoảng = một <tr>, id = id khoảng), báo ĐỦ lỗi thay vì dừng ở lỗi đầu. Số dòng = STT của mã
   * hàng; mã có nhiều khoảng thì ghi thêm "khoảng N: …". Ô trống bắt buộc = `missing` (chỉ báo khi bấm Xác nhận); sai/chồng lấn/không
   * có trong danh mục = báo ngay khi đang nhập.
   */
  const computeRowErrors = (): RowErrors[] => {
    const probs = new Map<number, RowProblem[]>();
    const add = (pid: number, p: RowProblem) => probs.set(pid, [...(probs.get(pid) ?? []), p]);
    const pos = new Map<number, { gi: number; pi: number }>();
    groups.forEach((g, gi) => g.periods.forEach((p, pi) => pos.set(p.id, { gi, pi })));
    groups.forEach((g) => {
      const known = cargoTypes.length === 0 || cargoByCode.has(g.cargoTypeCode);
      g.periods.forEach((p) => {
        if (!known) add(p.id, { keys: ["code"], msg: `mã "${g.cargoTypeCode}" không có trong danh mục Chủng loại hàng`, missing: false });
        if (!p.effectiveFrom || !p.effectiveTo) add(p.id, { keys: ["time"], msg: "thiếu Thời gian", missing: true });
        else if (p.effectiveFrom > p.effectiveTo) add(p.id, { keys: ["time"], msg: "Thời gian: tháng đầu phải trước tháng cuối", missing: false });
        if (notNumber(p.densityDry)) add(p.id, { keys: ["dry"], msg: "Tỷ trọng (không QA) không phải số", missing: false });
        if (notNumber(p.densityWet)) add(p.id, { keys: ["wet"], msg: "Tỷ trọng (QA) không phải số", missing: false });
        // không bắt buộc nhập cả hai cột — chỉ cần có ít nhất một tỷ trọng
        if (!p.densityWet.trim() && !p.densityDry.trim())
          add(p.id, { keys: ["dry", "wet"], msg: "thiếu Tỷ trọng (nhập ít nhất QA hoặc không QA)", missing: true });
      });
    });
    // chồng lấn: trong cùng mã hàng, và giữa các nhóm cùng (khu vực xúc, mã hàng) — tô đỏ MỌI khoảng liên quan
    const buckets = new Map<string, Period[]>();
    for (const g of groups) {
      const area = g.areaId !== undefined ? g.areaId : excavationAreaId ? Number(excavationAreaId) : null;
      const k = `${area}|${g.cargoTypeCode}`;
      buckets.set(k, [...(buckets.get(k) ?? []), ...g.periods]);
    }
    for (const list of buckets.values()) {
      for (const [a, b] of overlapPairs(list)) {
        const pa = pos.get(a.id)!;
        const pb = pos.get(b.id)!;
        const other = (x: { gi: number }, y: { gi: number; pi: number }) =>
          x.gi === y.gi ? `khoảng ${y.pi + 1}` : `dòng ${y.gi + 1} (cùng mã, cùng khu vực xúc)`;
        add(a.id, { keys: ["time"], msg: `Thời gian chồng lấn ${other(pa, pb)}`, missing: false });
        add(b.id, { keys: ["time"], msg: `Thời gian chồng lấn ${other(pb, pa)}`, missing: false });
      }
    }
    const out: RowErrors[] = [];
    groups.forEach((g, gi) =>
      g.periods.forEach((p, pi) => {
        const ps = probs.get(p.id);
        if (!ps?.length) return;
        const pre = g.periods.length > 1 ? `khoảng ${pi + 1}: ` : "";
        out.push({ id: String(p.id), n: gi + 1, where: "", problems: uniqProblems(ps).map((x) => ({ ...x, msg: pre + x.msg })) });
      }),
    );
    return out;
  };
  // Kiểm ngay khi đang nhập/dán (300ms sau lần sửa cuối) — trước lần Xác nhận đầu chỉ báo ô "chưa nhận" (mẫu chung `live`)
  useEffect(() => {
    if (!open || isReadOnly) return;
    const t = setTimeout(() => rowErrors.live(computeRowErrors()), 300);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, isReadOnly, groups, excavationAreaId, cargoTypes]);

  if (!open) return null;

  const setPeriodField = (
    groupIdx: number,
    periodId: number,
    key: keyof Omit<Period, "id">,
    value: string,
  ) =>
    setGroups((prev) =>
      prev.map((g, i) =>
        i !== groupIdx
          ? g
          : {
              ...g,
              periods:
                key === "effectiveFrom" || key === "effectiveTo"
                  ? chainPeriods(g.periods, periodId, key, value)
                  : g.periods.map((p) => (p.id !== periodId ? p : { ...p, [key]: value })),
            },
      ),
    );

  /**
   * Tách MỘT khoảng bất kỳ thành hai khoảng liền kề, chia đôi theo ngày.
   *
   * Nút "+" có ở MỌI dòng, không chỉ dòng cuối — bấm lại vào khoảng vừa
   * tách ra được tiếp, nên chia được thành bao nhiêu khoảng nhỏ tuỳ ý,
   * không giới hạn ở việc chia đôi một lần. Khoảng mới kế thừa tỷ trọng/ghi
   * chú của khoảng gốc — chỉ cần sửa lại ngày chia và các ô khác biệt.
   */
  const splitPeriod = (groupIdx: number, periodId: number) => {
    setGroups((prev) =>
      prev.map((g, i) => {
        if (i !== groupIdx) return g;
        const idx = g.periods.findIndex((p) => p.id === periodId);
        if (idx === -1) return g;
        const target = g.periods[idx];
        const cut = splitByMonth(target.effectiveFrom, target.effectiveTo);
        if (!cut) {
          toast.error("Khoảng thời gian này chỉ có 1 tháng, không tách được.");
          return g;
        }
        const { firstTo, secondFrom } = cut;
        const periods = [...g.periods];
        periods.splice(
          idx,
          1,
          { ...target, effectiveTo: firstTo },
          { ...target, id: nextPeriodId(), effectiveFrom: secondFrom },
        );
        return { ...g, periods };
      }),
    );
  };

  /** Xóa cả một nhóm (chỉ khi sửa cả năm, nhóm còn đúng 1 khoảng); bỏ luôn mã khỏi ô chọn nếu không còn nhóm nào của mã đó. */
  const removeGroup = (groupIdx: number) => {
    const target = groups[groupIdx];
    if (!target) return;
    setGroups((prev) => prev.filter((_, i) => i !== groupIdx));
    if (!groups.some((g, i) => i !== groupIdx && g.cargoTypeCode === target.cargoTypeCode)) {
      setCargoTypeCodes((prev) => prev.filter((c) => c !== target.cargoTypeCode));
    }
  };

  /** Đổi Năm: khi SAO CHÉP hoặc SỬA CẢ NĂM thì dời toàn bộ ngày của bảng sang năm mới (lưu sẽ thay bảng của năm cũ bằng bảng ở năm mới). */
  const changeYear = (y: number) => {
    setYear(y);
    if (mode === "copyYear" || mode === "editYear") {
      setGroups((prev) =>
        prev.map((g) => ({
          ...g,
          periods: g.periods.map((p) => ({ ...p, effectiveFrom: shiftToYear(p.effectiveFrom, y), effectiveTo: shiftToYear(p.effectiveTo, y) })),
        })),
      );
    }
  };

  /** Kéo thả: đưa nhóm `from` tới vị trí `to`; thứ tự ô "Mã chủng loại hàng" đổi theo để effect đồng bộ không xếp lại. */
  const moveGroup = (from: number, to: number) => {
    const next = moveItem(groups, from, to);
    if (next === groups) return;
    setGroups(next);
    setCargoTypeCodes([...new Set(next.map((g) => g.cargoTypeCode))]);
  };
  moveRef.current = moveGroup;

  /**
   * Nhập nhanh (ảnh/Excel): thêm các mã hàng thấy trong bảng nguồn rồi điền Tỷ trọng (không QA)/(QA) vào khoảng thời gian ĐẦU TIÊN
   * của mỗi mã (mã đã có thì chỉ ghi đè ô có trong nguồn). Cột lạ (tên, nhóm, ghi chú…) tự bỏ qua.
   */
  const applyQuick = (res: MxResult) => {
    const byRow = new Map<string, { dry?: string; wet?: string }>();
    res.cells.forEach((c) => byRow.set(c.row, { ...(byRow.get(c.row) ?? {}), [c.col]: c.value }));
    setGroups((prev) => {
      const have = new Set(prev.map((g) => g.cargoTypeCode));
      const added: Group[] = res.rows
        .filter((c, i) => !have.has(c) && res.rows.indexOf(c) === i)
        .map((code) => ({
          cargoTypeCode: code,
          ...(yearMode ? { areaId: areaRef.current ? Number(areaRef.current) : null } : null),
          periods: [defaultPeriod(yearRef.current, nextPeriodId)],
        }));
      return [...prev, ...added].map((g) => {
        const v = byRow.get(g.cargoTypeCode);
        if (!v) return g;
        return {
          ...g,
          periods: g.periods.map((p, i) =>
            i === 0 ? { ...p, ...(v.dry != null ? { densityDry: v.dry } : null), ...(v.wet != null ? { densityWet: v.wet } : null) } : p,
          ),
        };
      });
    });
    setCargoTypeCodes((prev) => [...prev, ...res.rows.filter((c, i) => !prev.includes(c) && res.rows.indexOf(c) === i)]);
    toast.success(`Đã thêm ${res.rows.length} mã hàng từ bảng nguồn.`);
  };

  /** Sửa cả năm: chọn khu vực xúc ở ô trên cùng thì ÁP CHO MỌI dòng của bảng (không chọn thì giữ nguyên khu vực từng dòng). */
  const applyAreaToAll = (value: string) => {
    // đang nhiều khu vực (Cao Sơn / Khe Chàm…): chọn ở ô trên cùng sẽ GHI ĐÈ khu vực của mọi dòng → hỏi trước (2026-12-18, mất phân tách khu vực khi lỡ chọn)
    if (new Set(groups.map((g) => g.areaId ?? null)).size > 1 && !window.confirm("Bảng đang có NHIỀU khu vực xúc. Đặt khu vực này cho TẤT CẢ các dòng (mất phân tách theo khu vực)? — Muốn đổi riêng từng dòng thì chọn ở cột Khu vực xúc của dòng đó.")) return;
    setExcavationAreaId(value);
    setGroups((prev) => prev.map((g) => ({ ...g, areaId: value === "" ? null : Number(value) })));
  };

  const removePeriod = (groupIdx: number, periodId: number) =>
    setGroups((prev) =>
      prev.map((g, i) =>
        i !== groupIdx || g.periods.length === 1
          ? g
          : { ...g, periods: g.periods.filter((p) => p.id !== periodId) },
      ),
    );

  /** Điền cả cột: mọi dòng (mọi khoảng thời gian của mọi mã hàng) lấy giá trị ở dòng đang đứng (hoặc dòng đầu có giá trị). */
  const fillColumn = (colKey: string, label: string) => {
    const keys = DENSITY_FILL[colKey];
    const flat = groups.flatMap((g) => g.periods);
    const src = pickSourceRow(flat, focusedRow.current, (p) => !filteredOut(p) && keys.every((k) => isFilled(p[k])));
    if (src < 0) return void toast.error(`Chưa có ô nào của cột "${label}" có giá trị để điền.`);
    const patch = Object.fromEntries(keys.map((k) => [k, flat[src][k]])) as Partial<Period>;
    // đang lọc: chỉ điền dòng đang hiện
    setGroups((prev) => prev.map((g) => ({ ...g, periods: g.periods.map((p) => (filteredOut(p) ? p : { ...p, ...patch })) })));
    toast.success(`Đã điền cả cột "${label}" theo dòng ${src + 1}.`);
  };
  /** Chép cả cột: trên từng dòng, cột đích = giá trị cột nguồn của chính dòng đó (đang lọc: chỉ dòng đang hiện). */
  const copyColumn = (srcCol: string, srcLabel: string, dstCol: string) => {
    const [s] = DENSITY_FILL[srcCol];
    const [d] = DENSITY_FILL[dstCol];
    setGroups((prev) => prev.map((g) => ({ ...g, periods: g.periods.map((p) => (filteredOut(p) ? p : { ...p, [d]: p[s] })) })));
    toast.success(`Đã chép cột "${srcLabel}" sang cột "${cols.find((c) => c.key === dstCol)?.label ?? dstCol}".`);
  };

  /**
   * Chép NỘI DUNG MỘT dòng (thời gian, tỷ trọng không QA / QA, ghi chú) sang các dòng khác theo số dòng ("3", "3-5", "2,4,7") — chiều NGANG
   * đi cặp với "Điền / sao chép cả cột" (chiều DỌC). Mã chủng loại hàng giữ nguyên (không thêm / bớt mã). 2026-12-10.
   */
  const copyRowTo = (srcPeriodId: number, spec: string) => {
    const flat = groups.flatMap((g) => g.periods);
    const srcIdx = flat.findIndex((p) => p.id === srcPeriodId);
    if (srcIdx < 0) return;
    const parsed = parseRowSpec(spec, srcIdx + 1, flat.length);
    if (!parsed.ok) return void toast.error(parsed.error);
    const over = spec.match(/d+/g)?.map(Number).filter((n) => n > flat.length) ?? [];
    if (over.length && parsed.targets.length === 0) return void toast.error(`Bảng chỉ có ${flat.length} dòng.`);
    const src = flat[srcIdx];
    const patch = { effectiveFrom: src.effectiveFrom, effectiveTo: src.effectiveTo, densityDry: src.densityDry, densityWet: src.densityWet, note: src.note };
    const targetIds = new Set(parsed.targets.map((n) => flat[n - 1]?.id).filter((x): x is number => x != null));
    setGroups((prev) => prev.map((g) => ({ ...g, periods: g.periods.map((p) => (targetIds.has(p.id) ? { ...p, ...patch } : p)) })));
    toast.success(`Đã chép dòng ${srcIdx + 1} sang ${targetIds.size} dòng.`);
  };

  const handleSubmit = async () => {
    // lỗi chung (không gắn dòng) vẫn hiện ở khung lỗi cuối biểu như cũ
    if (groups.length === 0) {
      setError("Chọn ít nhất một mã chủng loại hàng.");
      return;
    }
    // 2026-12-05 (chủ dự án: "khi ấn xác nhận phải báo thiếu chỗ nào, nháy đỏ lên", "ghi dòng số: lỗi nhé"): kiểm MỌI dòng, báo đủ
    // (kể cả ô thiếu) ở khung lỗi phía trên bảng + tô đỏ, nháy ô lỗi
    const errs = computeRowErrors();
    rowErrors.submit(errs);
    if (errs.length > 0) {
      setError(null);
      const e0 = errs[0];
      toast.error(
        errs.length === 1
          ? `Dòng ${e0.n}: ${e0.problems.map((p) => p.msg).join("; ")} — chưa lưu.`
          : `${errs.length} dòng có lỗi — chưa lưu. Xem danh sách lỗi phía trên bảng.`,
      );
      return;
    }
    setError(null);
    setSubmitting(true);
    try {
      const areaId = excavationAreaId ? Number(excavationAreaId) : null;
      const payloads = groups.flatMap((g) => {
        const cargoTypeId = cargoByCode.get(g.cargoTypeCode)!.id;
        return g.periods.map((p) => ({
          cargoTypeId,
          excavationAreaId: g.areaId !== undefined ? g.areaId : areaId,
          effectiveFrom: p.effectiveFrom,
          effectiveTo: p.effectiveTo,
          densityWet: p.densityWet.trim() ? Number(p.densityWet.replace(",", ".")) : null,
          densityDry: p.densityDry.trim() ? Number(p.densityDry.replace(",", ".")) : null,
          note: p.note.trim() || null,
        }));
      });
      // Sao chép = tạo bản MỚI; sửa cả năm mà đổi sang năm khác cũng vậy. 2026-12-10 (chủ dự án: "tôi tạo cho khu vực xúc khác mà"):
      // chỉ chặn khi năm đích ĐÃ CÓ tỷ trọng của đúng (khu vực xúc, mã hàng) sắp tạo — khu vực xúc khác trong cùng năm vẫn tạo được
      // (trước đây chặn cả năm nếu bất kỳ khu vực nào đã có dữ liệu).
      const srcYear = yearRecords?.length ? Number(yearRecords[0].effectiveFrom.slice(0, 4)) : year;
      if (mode === "copyYear" || (mode === "editYear" && year !== srcYear)) {
        const all = await api.get(densityParameterConfig.basePath, { params: { size: 1000 } });
        const existing = (all.data?.data?.content ?? all.data?.data ?? []) as { id: number; effectiveFrom: string; cargoTypeId: number; excavationAreaId: number | null; excavationAreaName?: string }[];
        const replacing = new Set(mode === "editYear" ? (yearRecords ?? []).map((r) => r.id) : []);
        const taken = new Map<string, string>();
        for (const r of existing) {
          if (replacing.has(r.id) || !r.effectiveFrom.startsWith(`${year}-`)) continue;
          taken.set(`${r.excavationAreaId ?? "null"}|${r.cargoTypeId}`, r.excavationAreaName ?? "Tất cả khu vực");
        }
        const clash = payloads.find((p) => taken.has(`${p.excavationAreaId ?? "null"}|${p.cargoTypeId}`));
        if (clash) {
          const where = taken.get(`${clash.excavationAreaId ?? "null"}|${clash.cargoTypeId}`);
          setError(`Năm ${year} đã có tỷ trọng của khu vực xúc "${where}" cho một số mã hàng trong bảng này — đổi khu vực xúc hoặc năm khác${mode === "copyYear" ? " (hoặc dùng Sửa)" : ""}.`);
          setSubmitting(false);
          return;
        }
      }
      if ((mode === "edit" && batch) || (mode === "editYear" && yearRecords?.length)) {
        // "Sửa" = thay THẲNG cả lô, một giao dịch backend duy nhất — KHÔNG
        // gọi tạo-rồi-xoá rời nhau ở đây. Trường hợp sửa phổ biến nhất là
        // chỉ đổi tỷ trọng, giữ nguyên thời gian; lúc đó bản ghi cũ và bản
        // ghi mới trùng nguyên khoảng ngày, và nếu tạo trước thì kiểm tra
        // chồng lấn phía backend sẽ coi chúng là hai bản ghi chồng nhau rồi
        // chặn nhầm. Backend xoá trước trong cùng giao dịch với tạo mới, và
        // rollback cả hai nếu tạo lỗi — xem `DensityParameterService#replaceBatch`.
        const res = await api.put(`${densityParameterConfig.basePath}/batch`, {
          deleteIds: (mode === "editYear" ? (yearRecords ?? []) : (batch?.records ?? [])).map((r) => r.id),
          creates: payloads,
        });
        const saved = (res.data?.data ?? []) as unknown[];
        toast.success(mode === "editYear" ? `Đã cập nhật năm ${year} — ${saved.length} tỷ trọng.` : `Đã cập nhật lô — ${saved.length} tỷ trọng.`);
        draft.clear();
      } else {
        await service.bulkCreate(payloads);
        toast.success(`Đã thêm ${payloads.length} tỷ trọng.`);
        draft.clear();
      }
      onSaved();
      onClose();
    } catch (e: unknown) {
      const res = (e as { response?: { data?: { message?: string } } }).response;
      setError(res?.data?.message ?? "Lưu thất bại. Kiểm tra lại dữ liệu.");
    } finally {
      setSubmitting(false);
    }
  };

  const totalPeriods = groups.reduce((n, g) => n + g.periods.length, 0);
  /** Chỉ số phẳng của khoảng đầu tiên mỗi nhóm — cho `data-r` (dòng nguồn của "Điền cả cột"). */
  const rowBase: number[] = [];
  groups.reduce((n, g) => (rowBase.push(n), n + g.periods.length), 0);

  const title =
    mode === "view" ? "Bảng tỷ trọng" : mode === "edit" ? "Sửa tỷ trọng" : mode === "editYear" ? `Sửa bảng tỷ trọng năm ${year}` : mode === "copyYear" ? "Sao chép bảng tỷ trọng" : "Thêm mới tỷ trọng";
  const subtitle =
    mode === "view"
      ? "Xem lại lô đã lưu — bấm nút Sửa ở bảng danh mục nếu cần chỉnh."
      : mode === "edit"
        ? "Sửa xong bấm Lưu thay đổi — hệ thay toàn bộ lô cũ bằng dữ liệu mới."
        : mode === "editYear"
          ? "Sửa cả bảng tỷ trọng của năm: đổi năm, thời gian (tách khoảng), khu vực xúc, tỷ trọng đã có (không thêm/bớt mã hàng). Lưu thay toàn bộ dữ liệu của năm này bằng bảng mới."
        : mode === "copyYear"
          ? "Sao chép cả bảng tỷ trọng của năm cũ — đổi ô Năm để dời toàn bộ ngày sang năm mới, chỉnh sửa rồi bấm Xác nhận để tạo."
        : "Chọn năm, khu vực xúc và các mã chủng loại hàng — bảng tự điền, chỉ cần gõ tỷ trọng";

  const mixedAreas = new Set(groups.map((g) => g.areaId ?? null)).size > 1;
  // 2026-12-09: ô "Hiển thị cột" chuẩn (ColumnToggleButton) — chỉ cột KHÔNG bắt buộc/không định danh được ẩn (ẩn không xoá dữ liệu;
  // kiểm tra/lưu vẫn chạy mọi cột). Không cho ẩn: Thời gian, Mã chủng loại hàng, 2 cột Tỷ trọng (bắt buộc nhập ít nhất một).
  const hid = (k: string) => DENSITY_HIDEABLE.has(k) && layout.hidden.has(k);
  const shownWidth = cols.reduce((s, c) => (hid(c.key) ? s : s + layout.widthOf(c.key)), 0);

  return (
    <>
    <div
      className="tkc-modal-overlay"
      style={isFullscreen ? { padding: 0 } : isReadOnly ? { padding: 8 } : undefined}
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        className="modal"
        style={isFullscreen ? { width: "100%", height: "100%", maxHeight: "100%", borderRadius: 0 } : { width: isReadOnly ? "fit-content" : "min(1560px, 100%)", ...(isReadOnly ? { minWidth: "min(760px, 98vw)", maxWidth: "98vw", maxHeight: "96vh" } : null) }}
        role="dialog"
        aria-modal="true"
        aria-label={title}
      >
        {/* Tiêu đề */}
        <div className="modal-header" style={isReadOnly ? { padding: "10px 18px" } : undefined}>
          <div>
            <h2 style={isReadOnly ? { margin: 0 } : undefined}>{title}</h2>
            {!isReadOnly && <p>{subtitle}</p>}
          </div>
          <button
            className="close-modal"
            style={{ marginLeft: "auto", marginRight: 6 }}
            aria-label={isFullscreen ? "Thu nhỏ cửa sổ" : "Phóng to cửa sổ"}
            title={isFullscreen ? "Thu nhỏ cửa sổ" : "Phóng to cửa sổ"}
            onClick={() => setIsFullscreen((v) => !v)}
          >
            <DIcon name={isFullscreen ? "minimize" : "maximize"} />
          </button>
          <button className="close-modal" aria-label="Đóng" onClick={onClose}>
            <DIcon name="x" />
          </button>
        </div>

        {/* Thân */}
        <div
          className="modal-body"
          style={isReadOnly ? { display: "flex", flexDirection: "column", overflow: "hidden", minHeight: 0, padding: "8px 14px", flex: "1 1 auto" } : undefined}
        >
          {draft.pending && (
            <DraftBanner
              savedAt={draft.pending.savedAt}
              summary={`${draft.pending.data.cargoTypeCodes.length} chủng loại hàng`}
              onRestore={() => {
                const d = draft.restore();
                if (d) applyDraft(d);
              }}
              onDiscard={draft.discard}
            />
          )}
          {isReadOnly ? null : (
            /* mb lớn: danh sách xổ xuống của combobox nổi qua portal, chỉ né mép màn hình chứ không né nội dung bên dưới —
               nếu sát bảng thì dù chỉ 1 mã hàng cũng che mất hàng tiêu đề của bảng nhập. */
            <div className="entry-top" style={{ display: "flex", flexWrap: "wrap", alignItems: "flex-end", gap: 14, marginBottom: 28 }}>
              <Field label="Năm *" style={{ width: 140 }}>
                <select className="field" value={String(year)} onChange={(e) => changeYear(Number(e.target.value))}>
                  {(YEAR_OPTIONS.includes(year) ? YEAR_OPTIONS : [year, ...YEAR_OPTIONS]).map((y) => (
                    <option key={y} value={String(y)}>
                      {y}
                    </option>
                  ))}
                </select>
              </Field>

              <Field label="Khu vực xúc" style={{ width: 280 }}>
                <select
                  className="field"
                  value={yearMode && mixedAreas ? "__mixed" : excavationAreaId}
                  onChange={(e) => (yearMode ? applyAreaToAll(e.target.value) : setExcavationAreaId(e.target.value))}
                >
                  {yearMode && mixedAreas && (
                    <option value="__mixed" disabled>
                      Nhiều khu vực (giữ nguyên từng dòng)
                    </option>
                  )}
                  <option value="">Tất cả khu vực</option>
                  {excavationAreas.map((a) => (
                    <option key={a.id} value={String(a.id)} {...refOptionProps(a.code, a.name)} />
                  ))}
                </select>
              </Field>

              <Field label="Mã chủng loại hàng *" style={{ minWidth: 320, flex: 1 }}>
                {/* 2026-12-05 (chủ dự án: "bảng tỷ trọng/mô hình, khi ấn chỉnh sửa thì cho chọn thêm chủng loại hàng, xe..."): khi
                    Chỉnh sửa cũng chọn THÊM (bớt) được mã hàng — lưu sửa vốn thay toàn bộ bản ghi của năm/lô bằng bảng đang thấy */}
                <Combobox items={cargoTypes.map((c) => c.code)} multiple disabled={isReadOnly} value={cargoTypeCodes} onValueChange={setCargoTypeCodes}>
                  <ComboboxChips ref={cargoAnchorRef} className="min-h-[39px] flex-nowrap overflow-hidden rounded-[8px] border-[#cfdbec] text-sm">
                    <ComboboxValue placeholder="Chọn một hoặc nhiều mã...">
                      {cargoTypeCodes.slice(0, 3).map((code) => (
                        <ComboboxChip key={code} className="rounded-full bg-[#b8c6dc] px-2.5 py-0.5 text-xs font-medium text-[#16294a]">
                          {code}
                        </ComboboxChip>
                      ))}
                      {cargoTypeCodes.length > 3 && (
                        <span className="rounded-full bg-[#dde8f7] px-2.5 py-0.5 text-xs font-semibold text-[#16294a]">+{cargoTypeCodes.length - 3}</span>
                      )}
                    </ComboboxValue>
                    <ComboboxChipsInput placeholder={cargoTypeCodes.length === 0 ? "Chọn một hoặc nhiều mã..." : ""} className="text-sm" />
                  </ComboboxChips>
                  <ComboboxContent anchor={cargoAnchorRef} sideOffset={4} align="start" className="z-[120]">
                    <ComboboxEmpty className="py-2 text-xs text-gray-400">Không tìm thấy chủng loại hàng</ComboboxEmpty>
                    <ComboboxList>
                      {(code: string) => (
                        <ComboboxItem key={code} value={code} className="text-sm data-selected:bg-[#dde8f7] data-selected:font-medium">
                          <span className="font-mono text-xs text-gray-500">{code}</span>
                          {" — "}
                          {cargoByCode.get(code)?.name ?? code}
                        </ComboboxItem>
                      )}
                    </ComboboxList>
                  </ComboboxContent>
                </Combobox>
              </Field>
            </div>
          )}

          {isReadOnly && groups.length === 0 ? (
            <p className="entry-empty">Không có dữ liệu.</p>
          ) : isReadOnly ? (
            <ViewGrid
              columns={DENSITY_VIEW_COLS}
              rows={viewRows}
              textOf={densityViewText}
              storageKey="view:density"
              summary={
                <div className="vg-summary">
                  <span>Năm<strong>{year}</strong></span>
                  <span>Khu vực xúc<strong>{batch?.excavationAreaName ?? "Tất cả khu vực"}</strong></span>
                  <span>Số mã hàng<strong>{groups.length}</strong></span>
                </div>
              }
            />
          ) : (
            <>
              <div style={{ display: "flex", alignItems: "center", justifyContent: "flex-start", gap: 8, marginBottom: 12 }}>
                {mode === "create" && (
                  <button className="btn" type="button" onClick={() => setQuickOpen(true)} title="Chụp ảnh bảng / chọn file Excel — tự tách mã hàng và tỷ trọng">
                    <DIcon name="upload" /> Nhập liệu thông minh (Ảnh/Excel)
                  </button>
                )}
                <ColumnToggleButton layout={layout} columns={cols.filter((c) => DENSITY_HIDEABLE.has(c.key))} />
                <TableLayoutButton layout={layout} columns={cols} />
                <FlatFilterStatus filter={rowFilter} total={viewRows.length} />
              </div>
              {/* 2026-12-05: khung lỗi theo dòng (mẫu chung) ngay trên bảng — bấm một dòng lỗi để tới đúng dòng đó */}
              {rowErrors.list.length > 0 && (
                <div style={{ marginBottom: 8 }}>
                  <FlatErrorPanel errors={rowErrors} onJump={jumpTo} />
                </div>
              )}
              <div className="modal-table-scroll entry-clean-wrap" ref={tableWrapRef}>
                <table
                  className={`entry-table entry-clean ${layout.tableClass}`}
                  style={{ tableLayout: "fixed", width: (isReadOnly ? 76 : 104) + shownWidth }}
                >
                  <colgroup>
                    <col style={{ width: isReadOnly ? 76 : 104 }} />
                    {cols.map((c) => (
                      <col key={c.key} hidden={hid(c.key)} style={{ width: layout.widthOf(c.key) }} />
                    ))}
                  </colgroup>
                  <thead>
                    <tr>
                      <th style={{ textAlign: "center" }}>STT</th>
                      {cols.map((c) => (
                        <th key={c.key} hidden={hid(c.key)} style={{ position: "relative", ...(c.key === "time" ? { textAlign: "center" } : null) }}>
                          {/* 2026-12-10 (chủ dự án: "tôi thấy có nút lọc / sao chép đâu"): tiêu đề dài bị cắt "…" làm MẤT nút Lọc / ⋯ ở các cột hẹp
                              (Mã chủng loại hàng, Tỷ trọng (không QA)…). Tiêu đề co lại bằng "…", hai nút luôn nằm cạnh, không bị cắt. */}
                          <div style={{ display: "flex", alignItems: "center", gap: 2, minWidth: 0, justifyContent: c.key === "time" ? "center" : "flex-start" }}>
                            <span title={c.label} style={{ minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                              {c.label}
                            </span>
                            <span style={{ display: "inline-flex", alignItems: "center", flex: "none" }}>
                              <FlatFilterButton filter={rowFilter} colKey={c.key} title={c.label} container={tableWrapRef} />
                              {DENSITY_FILL[c.key] && (
                                <ColumnFillMenu
                                  label={c.label}
                                  onFill={() => fillColumn(c.key, c.label)}
                                  copyTargets={
                                    // chỉ chép giữa 2 cột tỷ trọng (số); Thời gian, Ghi chú không có cột cùng loại
                                    ["dry", "wet"].includes(c.key)
                                      ? cols.filter((x) => x.key !== c.key && ["dry", "wet"].includes(x.key) && !hid(x.key)).map((x) => ({ key: x.key, label: x.label }))
                                      : undefined
                                  }
                                  onCopyTo={(k) => copyColumn(c.key, c.label, k)}
                                />
                              )}
                            </span>
                          </div>
                          <ColResizer colKey={c.key} layout={layout} />
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody onFocusCapture={onFocusCapture}>
                    {groups.length === 0 && (
                      <>
                        <tr className="entry-ghost">
                          <td colSpan={cols.filter((c) => !hid(c.key)).length + 1} className="entry-ghost-hint">
                            Chọn mã chủng loại hàng ...
                          </td>
                        </tr>
                        {[0, 1].map((i) => (
                          <tr key={`ghost${i}`} className="entry-ghost">
                            {Array.from({ length: cols.filter((c) => !hid(c.key)).length + 1 }).map((_, j) => (
                              <td key={j}>
                                <span className="entry-skel" />
                              </td>
                            ))}
                          </tr>
                        ))}
                      </>
                    )}
                    {groups.map((g, gi) => {
                      const cargo = cargoByCode.get(g.cargoTypeCode);
                      // 2026-12-08: đang lọc — STT + nút kéo hiện ở khoảng ĐẦU TIÊN còn hiện của mã (số giữ nguyên, không đánh lại)
                      const leadId = g.periods.find((x) => !filteredOut(x))?.id;
                      return g.periods.map((p, pi) => {
                        // 2026-12-05: lỗi theo dòng (mẫu chung) — id = id khoảng thời gian (mỗi khoảng một <tr>)
                        const rid = String(p.id);
                        if (filteredOut(p)) return null;
                        const lead = p.id === leadId;
                        const ce = (k: string, className = "", style?: React.CSSProperties) => errTd(rowErrors.cellProps(rid, k), className, style);
                        const st = errStt(rowErrors.sttProps(rid), { textAlign: "center", fontWeight: 700, color: "#5b6f8f" });
                        return (
                        <tr key={p.id} data-r={rowBase[gi] + pi} data-row-id={rid} {...dnd.rowProps(gi)}>
                          <td {...st}>
                            <div className="entry-stt" style={{ justifyContent: "center" }}>
                              {lead ? (
                                <span className="dnd-handle" {...dnd.handleProps(gi)} title="Kéo để đổi vị trí" aria-label="Kéo để đổi vị trí">
                                  <DIcon name="grip" />
                                </span>
                              ) : (
                                <span className="dnd-handle ghost" />
                              )}
                              <span className="entry-stt-no">{lead ? gi + 1 : ""}</span>
                              {/* sao chép NGANG: chép nội dung dòng này sang dòng khác (cặp với ⋯ ở tiêu đề cột = DỌC) */}
                              {!isReadOnly && <RowCopyMenu rowNo={rowBase[gi] + pi + 1} onCopyTo={(spec) => copyRowTo(p.id, spec)} />}
                            </div>
                          </td>
                          <td hidden={hid("time")} {...ce("time")}>
                            {isReadOnly ? (
                              <span className="entry-text">
                                {formatVN(p.effectiveFrom)} – {formatVN(p.effectiveTo)}
                              </span>
                            ) : (
                              <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                                <div style={{ flex: "1 1 0", minWidth: 0 }}>
                                  <MonthRangePicker
                                    from={p.effectiveFrom}
                                    to={p.effectiveTo}
                                    onChange={(f, t) => {
                                      setPeriodField(gi, p.id, "effectiveFrom", f);
                                      setPeriodField(gi, p.id, "effectiveTo", t);
                                    }}
                                  />
                                </div>
                                {/* Sửa vẫn được tách/gộp khoảng thời gian (không đổi tập mã hàng): nút Xoá chỉ hiện khi mã còn từ 2 khoảng trở lên */}
                                <span className="time-actions">
                              <button
                                className="icon-mini"
                                onClick={() => splitPeriod(gi, p.id)}
                                title="Tách thời gian này thành hai khoảng"
                                aria-label="Tách thời gian này thành hai khoảng"
                              >
                                <DIcon name="plus" />
                              </button>
                              {(!lockStructure || g.periods.length > 1) && (
                              <button
                                className={`icon-mini x ${g.periods.length > 1 || yearMode ? "" : "ghost"}`}
                                onClick={() => (g.periods.length > 1 ? removePeriod(gi, p.id) : removeGroup(gi))}
                                disabled={g.periods.length <= 1 && !yearMode}
                                title={g.periods.length > 1 ? "Xoá khoảng thời gian này" : "Xoá dòng này"}
                                aria-label={g.periods.length > 1 ? "Xoá khoảng thời gian này" : "Xoá dòng này"}
                              >
                                <DIcon name="x" />
                              </button>
                              )}
                                </span>
                              </div>
                            )}
                          </td>
                          <td hidden={hid("area")} {...ce("area")}>
                            {isReadOnly ? (
                              <span className="entry-text">{areaNameOf(g)}</span>
                            ) : (
                              <select
                                className="field"
                                value={areaIdOf(g) == null ? "" : String(areaIdOf(g))}
                                title="Khu vực xúc của dòng này"
                                onChange={(e) => {
                                  const v = e.target.value === "" ? null : Number(e.target.value);
                                  setGroups((prev) => prev.map((x, i) => (i === gi ? { ...x, areaId: v } : x)));
                                }}
                              >
                                <option value="">Tất cả khu vực</option>
                                {excavationAreas.map((a) => (
                                  <option key={a.id} value={String(a.id)}>
                                    {a.name || a.code}
                                  </option>
                                ))}
                              </select>
                            )}
                          </td>
                          <td hidden={hid("code")} {...ce("code", "entry-text", { fontWeight: 700, color: "#1a4f9d" })}>{g.cargoTypeCode}</td>
                          <td hidden={hid("name")} className="entry-text">{cargo?.name ?? ""}</td>
                          <td hidden={hid("group")} className="entry-text">{cargo?.cargoGroupName ?? ""}</td>
                          <td hidden={hid("spnt")} className="entry-text">{cargo?.acceptanceProductName ?? ""}</td>
                          <td hidden={hid("ttl")} className="entry-text">{cargo?.ttlClhName ?? ""}</td>
                          <td hidden={hid("dry")} {...ce("dry")}>
                            {isReadOnly ? (
                              <span className="entry-text">{p.densityDry}</span>
                            ) : (
                              <input
                                className="field"
                                type="number"
                                step="any"
                                value={p.densityDry}
                                onChange={(e) => setPeriodField(gi, p.id, "densityDry", e.target.value)}
                              />
                            )}
                          </td>
                          <td hidden={hid("wet")} {...ce("wet")}>
                            {isReadOnly ? (
                              <span className="entry-text">{p.densityWet}</span>
                            ) : (
                              <input
                                className="field"
                                type="number"
                                step="any"
                                value={p.densityWet}
                                onChange={(e) => setPeriodField(gi, p.id, "densityWet", e.target.value)}
                              />
                            )}
                          </td>
                          <td hidden={hid("note")}>
                            {isReadOnly ? (
                              <span className="entry-text">{p.note || "—"}</span>
                            ) : (
                              <input
                                className="field"
                                value={p.note}
                                onChange={(e) => setPeriodField(gi, p.id, "note", e.target.value)}
                                placeholder="Giai đoạn..."
                              />
                            )}
                          </td>
                        </tr>
                        );
                      });
                    })}
                  </tbody>
                </table>
              </div>
            </>
          )}

          {groups.length > 0 && !isReadOnly && (
            <p className="entry-total">
              Tổng số{" "}
              <strong>
                {groups.length} mã hàng · {totalPeriods} khoảng thời gian
              </strong>
            </p>
          )}

          {error && <div className="form-error">{error}</div>}
        </div>

        {/* Chân */}
        <div className="modal-footer" style={isReadOnly ? { padding: "8px 18px" } : undefined}>
          {isReadOnly ? (
            <button className="btn" onClick={onClose}>
              Đóng
            </button>
          ) : (
            <>
              <button className="btn" onClick={onClose} disabled={submitting}>
                Huỷ
              </button>
              <button className="btn btn-primary" onClick={handleSubmit} disabled={submitting}>
                {submitting ? "Đang lưu..." : mode === "edit" || mode === "editYear" ? "Lưu thay đổi" : "Xác nhận"}
              </button>
            </>
          )}
        </div>
      </div>
    </div>
    {quickOpen && (
      <MatrixQuickImportDialog
        title="tỷ trọng"
        unknownCol="ignore"
        rowCreate={{ basePath: "/cargo-types", onChanged: () => setCargoReload((n) => n + 1) }}
        rowAxis={{ label: "Mã chủng loại hàng", options: cargoTypes.map((c) => ({ value: c.code, label: refLabel(c.code, c.name), alt: [c.name] })) }}
        colAxis={{
          label: "Tỷ trọng",
          options: [
            { value: "dry", label: "Tỷ trọng (không QA)", alt: ["Tỷ trọng không QA", "Không QA", "TT không QA", "Tỷ trọng khô"] },
            { value: "wet", label: "Tỷ trọng (QA)", alt: ["Tỷ trọng QA", "QA", "TT QA", "Tỷ trọng ướt"] },
          ],
        }}
        onApply={applyQuick}
        onClose={() => setQuickOpen(false)}
      />
    )}
    </>
  );
}

function Field({ label, style, children }: { label: string; style?: React.CSSProperties; children: React.ReactNode }) {
  return (
    <div className="form-group" style={style}>
      <label>{label}</label>
      {children}
    </div>
  );
}
