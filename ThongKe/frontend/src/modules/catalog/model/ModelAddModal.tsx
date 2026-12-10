import { useEffect, useMemo, useRef, useState } from "react";
import { ThHead } from "@/components/table/ThHead";
import { RowCopyMenu } from "@/components/table/RowCopyMenu";
import { parseRowSpec } from "@/lib/rowCopy";
import { toast } from "sonner";
import { MonthRangePicker, splitByMonth } from "../design/MonthInput";
import DIcon from "../design/DIcon";
import { ColResizer, TableLayoutButton, useTableLayout } from "../design/tableLayout";
import ViewGrid, { ColumnsMenuButton, type ViewColumn } from "../design/ViewGrid";
import { MatrixQuickImportDialog, type MxResult } from "../design/MatrixQuickImportDialog";
import { moveItem, useRowDnD } from "../design/useRowDnD";
import { DraftBanner, useDraft } from "@/lib/useDraft";
import { ColumnFillMenu } from "@/components/table/ColumnFillMenu";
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
import type { ModelPeriodResponse } from "./types";
import { refLabel, refOptionProps } from "../design/refLookup";
import { loadModelVehicles, splitValues, typeCodesOf, typeKeysIn, vehiclesOfType, type ModelVehicle } from "./vehicleSplit";
import { FlatErrorPanel, jumpToRowEl, useFlatRowErrors } from "@/modules/dataentry/components/FlatRowErrors";
import { FlatFilterButton, FlatFilterStatus, useFlatRowFilter } from "@/modules/dataentry/components/FlatRowFilter";
import { uniqProblems, type RowErrors, type RowProblem } from "@/modules/dataentry/shared/flatRowErrors";

const BASE_PATH = "/model-periods";

interface CargoTypeOption {
  id: number;
  code: string;
  name: string;
}

/** Giá trị cột ở Nhập liệu thông minh khi tiêu đề là mã CHỦNG LOẠI XE (sẽ tách ra từng số xe) — phân biệt với số xe. */
const TYPE_PREFIX = "@type:";

/** Payload gửi lên — khớp `ModelPeriodRequest` phía backend. */
interface ModelPeriodPayload {
  id?: number;
  cargoTypeId: number;
  excavationAreaId: number | null;
  effectiveFrom: string;
  effectiveTo: string;
  note: string | null;
  values: Record<string, number>;
}

/** Một khoảng thời gian hiệu lực, gắn liền một dòng (một chủng loại hàng). */
interface SubPeriod {
  id: number;
  effectiveFrom: string;
  effectiveTo: string;
  values: Record<string, string>;
  note: string;
}

/** Một dòng — một chủng loại hàng, có thể có nhiều khoảng thời gian riêng. */
interface Row {
  id: number;
  cargoTypeCode: string;
  /** Khu vực xúc riêng của dòng — chỉ dùng khi SỬA/SAO CHÉP cả năm (một năm có thể gồm nhiều khu vực). Không có (undefined) = lấy khu vực chọn chung ở trên; null = Tất cả khu vực. */
  areaId?: number | null;
  periods: SubPeriod[];
}

interface ExcavationAreaOption {
  id: number;
  code?: string | null;
  name: string;
}

const currentYear = new Date().getFullYear();
const YEAR_OPTIONS = Array.from({ length: 7 }, (_, i) => currentYear - 3 + i);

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
const notNumber = (s: string | undefined) => !!s?.trim() && !Number.isFinite(Number(s.trim().replace(",", ".")));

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

/** Chữ ký so sánh nội dung bảng (bỏ id nội bộ, không phân biệt thứ tự khoá, bỏ ô trống) — để biết bảng đang sửa có khác bản gốc không. */
const modelSig = (v: { year: number; excavationAreaId?: string; cargoCodes: string[]; vehicleCodes: string[]; rows: Row[] }) =>
  JSON.stringify([
    v.year,
    v.excavationAreaId ?? "",
    v.cargoCodes,
    v.vehicleCodes,
    // đồng bộ dòng luôn xếp theo thứ tự mã đã chọn → chuẩn hoá thứ tự trước khi so để bảng chưa sửa không bị coi là "đã khác"
    [...v.rows]
      .sort((a, b) => v.cargoCodes.indexOf(a.cargoTypeCode) - v.cargoCodes.indexOf(b.cargoTypeCode))
      .map((r) => [
      r.cargoTypeCode,
      r.areaId ?? null,
      r.periods.map((p) => [
        p.effectiveFrom,
        p.effectiveTo,
        p.note,
        Object.keys(p.values)
          .sort()
          .filter((k) => p.values[k] !== "")
          .map((k) => [k, p.values[k]]),
      ]),
    ]),
  ]);

/** Bảng ban đầu của chế độ SỬA/SAO CHÉP cả năm — phải khớp đúng cách effect nạp dữ liệu ở `ModelAddModal` (dùng để so sánh với bản đang nhập). */
const modelSeedSig = (recs: ModelPeriodResponse[], mode: Mode): string => {
  const srcYear = Number(recs[0].effectiveFrom.slice(0, 4));
  const targetYear = mode === "copyYear" ? srcYear + 1 : srcYear;
  const vcodes = new Set<string>();
  recs.forEach((r) => Object.keys(r.values).forEach((key) => vcodes.add(key)));
  const areaSet = new Set(recs.map((r) => r.excavationAreaId ?? null));
  const onlyArea = areaSet.size === 1 ? [...areaSet][0] : null;
  const byCode = new Map<string, Row>();
  [...recs]
    .sort((a, b) => a.id - b.id) /* thứ tự đã nhập (id tăng dần) — không tự xếp lại theo mã hàng */
    .forEach((r) => {
      const key = `${r.excavationAreaId ?? "null"}|${r.cargoTypeCode}`;
      let row = byCode.get(key);
      if (!row) {
        row = { id: 0, cargoTypeCode: r.cargoTypeCode, areaId: r.excavationAreaId ?? null, periods: [] };
        byCode.set(key, row);
      }
      row.periods.push({
        id: 0,
        effectiveFrom: mode === "copyYear" ? shiftToYear(r.effectiveFrom, targetYear) : r.effectiveFrom,
        effectiveTo: mode === "copyYear" ? shiftToYear(r.effectiveTo, targetYear) : r.effectiveTo,
        values: Object.fromEntries(Object.entries(r.values).map(([k, v]) => [k, String(v)])),
        note: r.note ?? "",
      });
    });
  const seeded = [...byCode.values()];
  return modelSig({
    year: targetYear,
    excavationAreaId: onlyArea != null ? String(onlyArea) : "",
    cargoCodes: [...new Set(seeded.map((r) => r.cargoTypeCode))],
    vehicleCodes: [...vcodes],
    rows: seeded,
  });
};

/**
 * Modal "Thêm mới mô hình" — thiết kế riêng, phỏng theo đúng
 * `DensityAddModal.tsx` (màn Tỷ trọng) về khung modal + thuật toán tách kỳ
 * (`splitPeriod`), khác ở hai điểm theo đúng mockup + yêu cầu chủ dự án:
 *
 * 1. "Số xe *" là combobox multi-choice DÙNG CHUNG cho cả bảng — mỗi số xe
 *    chọn là MỘT cột, khoá giá trị = số xe (2026-12-05, trước đó là mã
 *    Chủng loại xe; "Thêm cả chủng loại xe" thêm mọi xe của chủng loại,
 *    nút "Tách theo số xe" đổi cột chủng loại cũ ra từng xe — vehicleSplit.ts).
 * 2. "Mã chủng loại" là dropdown SỬA ĐƯỢC trên TỪNG dòng (Density hiện
 *    dòng dạng chữ, sinh tự động từ multi-select mã hàng ở trên) — dòng
 *    được thêm qua nút "+ Thêm dòng", không phải tự sinh theo lựa chọn.
 *
 * Lưu PHẲNG — mỗi khoảng thời gian của mỗi dòng là một `ModelPeriodRequest`
 * riêng, gửi qua `/model-periods/bulk`. Sửa thì thay THẲNG bằng
 * `/model-periods/batch` (xoá bản ghi cũ + tạo lại trong một giao dịch) —
 * xem lý do ở `ModelPeriodService#replaceBatch` phía backend.
 */
export function ModelAddModal({
  open,
  mode = "create",
  record,
  yearRecords,
  onClose,
  onSaved,
}: {
  open: boolean;
  /** "create" thêm mới trống · "view" chỉ xem · "edit" sửa một bản ghi đã có. */
  mode?: Mode;
  /** Bản ghi hiện có — bắt buộc khi `mode` là "view"/"edit", bỏ trống khi "create". */
  record?: ModelPeriodResponse;
  /** Mọi bản ghi của một NĂM — bắt buộc khi `mode` là "editYear" (sửa cả năm) hoặc "copyYear" (sao chép năm). */
  yearRecords?: ModelPeriodResponse[];
  onClose: () => void;
  onSaved: () => void;
}) {
  const service = useMemo(() => createCatalogService<ModelPeriodPayload>(BASE_PATH), []);
  const isReadOnly = mode === "view";
  const yearMode = mode === "editYear" || mode === "copyYear";
  /** Chỉnh sửa = sửa dữ liệu ĐÃ CÓ: không thêm/bớt mã hàng, chủng loại xe, khoảng thời gian */
  const lockStructure = mode === "edit" || mode === "editYear";

  const [year, setYear] = useState(currentYear);
  const [excavationAreaId, setExcavationAreaId] = useState<string>("");
  const [excavationAreas, setExcavationAreas] = useState<ExcavationAreaOption[]>([]);
  const [cargoCodes, setCargoCodes] = useState<string[]>([]);
  const [vehicleCodes, setVehicleCodes] = useState<string[]>([]);
  const [rows, setRows] = useState<Row[]>([]);
  const [cargoTypes, setCargoTypes] = useState<CargoTypeOption[]>([]);
  const [cargoReload, setCargoReload] = useState(0);
  // 2026-12-05: cột giá trị = SỐ XE (danh mục Xe), không còn là Chủng loại xe — xem vehicleSplit.ts
  const [vehicles, setVehicles] = useState<ModelVehicle[]>([]);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [quickOpen, setQuickOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // 2026-12-05 (chủ dự án: "tương tự các UI tạo mới khác cũng báo thế này nhé"): lỗi theo dòng theo mẫu chung của bảng nhập liệu
  const rowErrors = useFlatRowErrors();
  const tableWrapRef = useRef<HTMLDivElement>(null);

  const vehicleAnchorRef = useComboboxAnchor();
  const cargoAnchorRef = useComboboxAnchor();
  // năm hiện chọn — giữ trong ref để effect đồng bộ dòng dùng cho dòng MỚI mà không ghi đè ngày của dòng cũ
  const yearRef = useRef(year);
  yearRef.current = year;
  // khu vực chọn chung ở trên — dùng cho dòng MỚI thêm khi sửa/sao chép cả năm
  const areaRef = useRef(excavationAreaId);
  areaRef.current = excavationAreaId;
  const modeRef = useRef(mode);
  modeRef.current = mode;
  const idRef = useRef(0);
  const nextId = () => ++idRef.current;

  const defaultPeriod = (y: number = yearRef.current): SubPeriod => ({
    id: nextId(),
    effectiveFrom: `${y}-01-01`,
    effectiveTo: `${y}-12-31`,
    values: {},
    note: "",
  });

  // Nạp lại từ đầu mỗi lần mở. "view"/"edit" nạp từ bản ghi truyền vào —
  // suy luôn "Chủng loại xe" từ các khoá đã có trong `values` để cột hiện
  // đúng ngay. "create" nạp một dòng trống để bắt đầu.
  useEffect(() => {
    if (!open) return;
    setError(null);
    rowErrors.clear();
    if (record) {
      // khoá giá trị = đúng mã Chủng loại xe (không còn đuôi .CS/.KC — khu vực xúc là trường riêng)
      setVehicleCodes(Object.keys(record.values));
      setYear(Number(record.effectiveFrom.slice(0, 4)));
      setExcavationAreaId(record.excavationAreaId != null ? String(record.excavationAreaId) : "");
      setCargoCodes([record.cargoTypeCode]);
      setRows([
        {
          id: nextId(),
          cargoTypeCode: record.cargoTypeCode,
          periods: [
            {
              id: nextId(),
              effectiveFrom: record.effectiveFrom,
              effectiveTo: record.effectiveTo,
              values: Object.fromEntries(Object.entries(record.values).map(([k, v]) => [k, String(v)])),
              note: record.note ?? "",
            },
          ],
        },
      ]);
    } else if (yearMode && yearRecords?.length) {
      // SỬA/SAO CHÉP CẢ NĂM: nạp MỌI bản ghi của năm — mỗi mã hàng một dòng với các khoảng thời gian theo ngày; cột xe suy từ các khoá có giá trị.
      const srcYear = Number(yearRecords[0].effectiveFrom.slice(0, 4));
      const targetYear = mode === "copyYear" ? srcYear + 1 : srcYear;
      setYear(targetYear);
      const vcodes = new Set<string>();
      yearRecords.forEach((r) => Object.keys(r.values).forEach((key) => vcodes.add(key)));
      setVehicleCodes([...vcodes]);
      // khu vực chung: mọi bản ghi cùng một khu vực thì chọn sẵn khu vực đó (nhiều khu vực → ô hiện "Nhiều khu vực", dòng giữ nguyên)
      const areaSet = new Set(yearRecords.map((r) => r.excavationAreaId ?? null));
      const onlyArea = areaSet.size === 1 ? [...areaSet][0] : null;
      setExcavationAreaId(onlyArea != null ? String(onlyArea) : "");
      const byCode = new Map<string, Row>();
      [...yearRecords]
        .sort((a, b) => a.id - b.id) /* thứ tự đã nhập (id tăng dần) — không tự xếp lại theo mã hàng */
        .forEach((r) => {
          const key = `${r.excavationAreaId ?? "null"}|${r.cargoTypeCode}`;
          let row = byCode.get(key);
          if (!row) {
            row = { id: nextId(), cargoTypeCode: r.cargoTypeCode, areaId: r.excavationAreaId ?? null, periods: [] };
            byCode.set(key, row);
          }
          row.periods.push({
            id: nextId(),
            effectiveFrom: mode === "copyYear" ? shiftToYear(r.effectiveFrom, targetYear) : r.effectiveFrom,
            effectiveTo: mode === "copyYear" ? shiftToYear(r.effectiveTo, targetYear) : r.effectiveTo,
            values: Object.fromEntries(Object.entries(r.values).map(([k, v]) => [k, String(v)])),
            note: r.note ?? "",
          });
        });
      const seeded = [...byCode.values()];
      setRows(seeded);
      setCargoCodes([...new Set(seeded.map((r) => r.cargoTypeCode))]);
    } else {
      setVehicleCodes([]);
      setYear(currentYear);
      setExcavationAreaId("");
      setCargoCodes([]);
      setRows([]);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, record, yearRecords, mode]);

  useEffect(() => {
    if (!open) return;
    (async () => {
      try {
        const res = await api.get("/cargo-types", { params: { size: 500 } });
        setCargoTypes((res.data?.data?.content ?? res.data?.data ?? []) as CargoTypeOption[]);
      } catch {
        toast.error("Không tải được danh sách chủng loại hàng.");
      }
    })();
    (async () => {
      try {
        // Danh mục Xe (số xe + "Chủng loại xe" — KHÔNG phải "Chủng loại xe (NL)", chủ dự án xác nhận 2026-11-26)
        setVehicles(await loadModelVehicles());
      } catch {
        toast.error("Không tải được danh sách xe.");
      }
    })();
    (async () => {
      try {
        const res = await api.get("/excavation-areas", { params: { size: 500 } });
        setExcavationAreas((res.data?.data?.content ?? res.data?.data ?? []) as ExcavationAreaOption[]);
      } catch {
        toast.error("Không tải được danh sách khu vực xúc.");
      }
    })();
  }, [open, cargoReload]);

  // Đồng bộ dòng theo ô "Mã chủng loại hàng": chọn mã nào là có dòng của mã đó (theo ĐÚNG thứ tự chọn), giữ nguyên dữ liệu đã nhập
  // của dòng còn được chọn (khi sửa cả năm một mã có thể có nhiều dòng theo khu vực — giữ hết), bỏ dòng của mã bị bỏ chọn;
  // dòng mới = cả năm đang chọn, chưa có tỷ lệ.
  useEffect(() => {
    setRows((prev) => {
      const kept = prev.filter((r) => cargoCodes.includes(r.cargoTypeCode));
      const have = new Set(kept.map((r) => r.cargoTypeCode));
      const added = cargoCodes
        .filter((c) => !have.has(c))
        .map((code): Row => ({
          id: nextId(),
          cargoTypeCode: code,
          ...(modeRef.current === "editYear" || modeRef.current === "copyYear" ? { areaId: areaRef.current ? Number(areaRef.current) : null } : null),
          periods: [defaultPeriod(yearRef.current)],
        }));
      const order = new Map(cargoCodes.map((c, i) => [c, i]));
      return [...kept, ...added].sort((a, b) => (order.get(a.cargoTypeCode) ?? 0) - (order.get(b.cargoTypeCode) ?? 0));
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cargoCodes]);

  // Cột của bảng nhập (không kể STT/nút xoá) cho "Hiển thị bảng": kéo độ rộng, độ cao hàng như bảng Chủng loại hàng
  const modelCols = useMemo(
    () => [
      { key: "time", label: "Thời gian" },
      { key: "code", label: "Mã chủng loại hàng" },
      { key: "name", label: "Chủng loại hàng" },
      ...vehicleCodes.map((code) => ({ key: code, label: code })),
      { key: "note", label: "Ghi chú" },
    ],
    [vehicleCodes],
  );
  // Chế độ XEM: danh sách phẳng (mỗi khoảng thời gian một dòng) cho bảng gọn có lọc cột / ẩn hiện cột
  const viewCols: ViewColumn[] = useMemo(
    () => modelCols.map((c, i) => (i < 3 || c.key === "note" ? { ...c, strong: c.key === "code" } : { ...c, align: "right" as const })),
    [modelCols],
  );
  const viewRows = useMemo(() => {
    const byCode = new Map(cargoTypes.map((c) => [c.code, c]));
    return rows.flatMap((r) => r.periods.map((p) => ({ r, p, name: byCode.get(r.cargoTypeCode)?.name ?? "" })));
  }, [rows, cargoTypes]);
  // 2026-12-08 (chủ dự án: "thêm lọc như ở bảng vào trong các ô nhập liệu"): phễu lọc kiểu Excel ở tiêu đề cột của bảng nhập — mỗi
  // khoảng thời gian một dòng (id = id khoảng, khớp data-row-id); chỉ ẨN dòng, Lưu vẫn lưu tất cả
  const rowFilter = useFlatRowFilter(
    viewRows,
    (x, _i, k) =>
      (k === "time"
        ? x.p.effectiveFrom && x.p.effectiveTo
          ? `${formatVN(x.p.effectiveFrom)} – ${formatVN(x.p.effectiveTo)}`
          : ""
        : k === "code"
          ? x.r.cargoTypeCode
          : k === "name"
            ? x.name
            : k === "note"
              ? x.p.note
              : (x.p.values[k] ?? "")
      ).trim(),
    (x) => String(x.p.id),
  );
  /** Khoảng thời gian đang bị lọc ẩn? */
  const filteredOut = (p: SubPeriod) => rowFilter.hidden.has(String(p.id));
  /** Tới dòng lỗi — dòng đang bị lọc ẩn thì bỏ lọc trước. */
  const jumpTo = (id: string) => {
    if (rowFilter.hidden.has(id)) {
      rowFilter.clear();
      setTimeout(() => jumpToRowEl(tableWrapRef.current, id), 50);
    } else jumpToRowEl(tableWrapRef.current, id);
  };
  // "vừa nội dung": chỉ đo cột tên (tĩnh); cột chọn mã/ngày/ô số dùng bề rộng tối thiểu để không nhảy khi gõ
  // Kéo thả đổi vị trí DÒNG mã hàng (hàm di chuyển gán sau early return qua ref)
  const moveRef = useRef<(from: number, to: number) => void>(() => {});
  const dnd = useRowDnD((f, t) => moveRef.current(f, t));
  const layout = useTableLayout(
    "popup:model-add",
    modelCols,
    viewRows,
    (x, k) => (k === "name" ? x.name : ""),
    (k) => ({ time: 370, code: 120, name: 100, note: 170 } as Record<string, number>)[k] ?? 100,
    48,
  );
  // Menu "⋯" ở tiêu đề cột: dòng đang đứng = chỉ số PHẲNG (mã hàng × khoảng thời gian), gắn qua `data-r` ở mỗi <tr>
  const { focusedRow, onFocusCapture } = useFocusedRow();

  // Nháp bản nhập dở (chỉ Thêm mới) — xem lib/useDraft.tsx. Chưa chọn mã hàng / chủng loại xe nào = chưa nhập gì.
  const draftValue = useMemo(() => ({ year, excavationAreaId, cargoCodes, vehicleCodes, rows }), [year, excavationAreaId, cargoCodes, vehicleCodes, rows]);
  // SỬA/SAO CHÉP cả năm cũng có nháp (khoá riêng theo năm); chỉ lưu khi bảng đã KHÁC bản gốc, mở xem rồi đóng không tạo nháp.
  // Trang bỏ `yearRecords` ngay lúc đóng cửa sổ → nhớ lại năm/chữ ký gốc lần cuối để lần ghi nháp lúc đóng vẫn đúng khoá, đúng tên.
  const lastYearKey = useRef<string | null>(null);
  const lastSeedSig = useRef<string | null>(null);
  const seedSigNow = useMemo(() => (yearMode && yearRecords?.length ? modelSeedSig(yearRecords, mode) : null), [yearMode, yearRecords, mode]);
  if (seedSigNow && yearRecords?.length) {
    lastYearKey.current = yearRecords[0].effectiveFrom.slice(0, 4);
    lastSeedSig.current = seedSigNow;
  }
  const yk = lastYearKey.current;
  const draftKind = mode === "copyYear" ? "copy" : "edit";
  const draft = useDraft(
    mode === "create" ? `model-add` : yk ? `model-${draftKind}:${yk}` : null,
    draftValue,
    open && (mode === "create" || (yearMode && !!yk)),
    (v) => (mode === "create" ? v.cargoCodes.length === 0 && v.vehicleCodes.length === 0 : lastSeedSig.current == null || modelSig(v) === lastSeedSig.current),
    mode === "create"
      ? { title: "Thêm mới Mô hình" }
      : { title: `${mode === "copyYear" ? "Sao chép" : "Sửa"} Mô hình năm ${yk}`, recordId: `${draftKind}:${yk}` },
    (d) => applyDraft(d),
  );

  /**
   * 2026-12-05 (chủ dự án: "cả 2 bảng nếu thiếu trường thì khi ấn xác nhận phải báo thiếu chỗ nào, nháy đỏ lên, còn nếu vẫn đang dán
   * thì ko cần báo, trường nào chưa nhận được cũng nháy đỏ", "ghi dòng số: lỗi nhé", "tương tự các UI tạo mới khác cũng báo thế này
   * nhé"): kiểm MỌI khoảng thời gian (mỗi khoảng = một <tr>, id = id khoảng), báo ĐỦ lỗi thay vì dừng ở lỗi đầu. Số dòng = STT của
   * dòng mã hàng; dòng có nhiều khoảng thì ghi thêm "khoảng N: …". Ô trống bắt buộc = `missing` (chỉ báo khi bấm Xác nhận); sai số /
   * chồng lấn / không có trong danh mục = báo ngay khi đang nhập. Lỗi chung (chưa chọn mã/số xe, còn cột chủng loại xe) ở `handleSubmit`.
   */
  const computeRowErrors = (): RowErrors[] => {
    const known = new Set(cargoTypes.map((c) => c.code));
    const probs = new Map<number, RowProblem[]>();
    const add = (pid: number, p: RowProblem) => probs.set(pid, [...(probs.get(pid) ?? []), p]);
    const pos = new Map<number, { ri: number; pi: number }>();
    rows.forEach((r, ri) => r.periods.forEach((p, pi) => pos.set(p.id, { ri, pi })));
    rows.forEach((r) => {
      r.periods.forEach((p) => {
        if (cargoTypes.length > 0 && !known.has(r.cargoTypeCode))
          add(p.id, { keys: ["code"], msg: `mã "${r.cargoTypeCode}" không có trong danh mục Chủng loại hàng`, missing: false });
        if (!p.effectiveFrom || !p.effectiveTo) add(p.id, { keys: ["time"], msg: "thiếu Thời gian", missing: true });
        else if (p.effectiveFrom > p.effectiveTo) add(p.id, { keys: ["time"], msg: "Thời gian: tháng đầu phải trước tháng cuối", missing: false });
        const bad = vehicleCodes.filter((k) => notNumber(p.values[k]));
        bad.forEach((k) => add(p.id, { keys: [k], msg: `xe ${k}: giá trị không phải số`, missing: false }));
        if (vehicleCodes.length > 0 && !vehicleCodes.some((k) => p.values[k]?.trim()))
          add(p.id, { keys: vehicleCodes, msg: "thiếu giá trị (chưa nhập cho số xe nào)", missing: true });
      });
    });
    // chồng lấn: trong cùng dòng, và giữa các dòng cùng (khu vực xúc, mã hàng) — tô đỏ MỌI khoảng liên quan
    const buckets = new Map<string, SubPeriod[]>();
    for (const r of rows) {
      const area = r.areaId !== undefined ? r.areaId : excavationAreaId ? Number(excavationAreaId) : null;
      const k = `${area}|${r.cargoTypeCode}`;
      buckets.set(k, [...(buckets.get(k) ?? []), ...r.periods]);
    }
    for (const list of buckets.values()) {
      for (const [a, b] of overlapPairs(list)) {
        const pa = pos.get(a.id)!;
        const pb = pos.get(b.id)!;
        const other = (x: { ri: number }, y: { ri: number; pi: number }) =>
          x.ri === y.ri ? `khoảng ${y.pi + 1}` : `dòng ${y.ri + 1} (cùng mã, cùng khu vực xúc)`;
        add(a.id, { keys: ["time"], msg: `Thời gian chồng lấn ${other(pa, pb)}`, missing: false });
        add(b.id, { keys: ["time"], msg: `Thời gian chồng lấn ${other(pb, pa)}`, missing: false });
      }
    }
    const out: RowErrors[] = [];
    rows.forEach((r, ri) =>
      r.periods.forEach((p, pi) => {
        const ps = probs.get(p.id);
        if (!ps?.length) return;
        const pre = r.periods.length > 1 ? `khoảng ${pi + 1}: ` : "";
        out.push({ id: String(p.id), n: ri + 1, where: "", problems: uniqProblems(ps).map((x) => ({ ...x, msg: pre + x.msg })) });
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
  }, [open, isReadOnly, rows, vehicleCodes, excavationAreaId, cargoTypes]);

  if (!open) return null;

  /** Đổ nháp vào bảng: cấp lại id (idRef khởi đầu từ 0 sau khi tải lại trang → tránh trùng id). */
  const restoreDraft = () => {
    const d = draft.restore();
    if (d) applyDraft(d);
  };
  const applyDraft = (d: typeof draftValue) => {
    setYear(d.year);
    setExcavationAreaId(d.excavationAreaId ?? ""); // nháp cũ (trước khi có Khu vực xúc) không có trường này
    setVehicleCodes(d.vehicleCodes);
    // Nháp cũ (trước 2026-11-26) lưu khoá "<xe>.CS"/"<xe>.KC" → đổi về "<xe>" (ưu tiên giá trị .CS, thiếu thì lấy .KC)
    const stripTail = (values: Record<string, string>) => {
      const out: Record<string, string> = {};
      const put = (suffix: ".CS" | ".KC") =>
        Object.entries(values).forEach(([k, v]) => {
          if (k.endsWith(suffix)) out[k.slice(0, -3)] = v;
        });
      put(".KC");
      put(".CS");
      Object.entries(values).forEach(([k, v]) => {
        if (!k.endsWith(".CS") && !k.endsWith(".KC")) out[k] = v;
      });
      return out;
    };
    setRows(d.rows.map((r) => ({ ...r, id: nextId(), periods: r.periods.map((p) => ({ ...p, id: nextId(), values: stripTail(p.values) })) })));
    setCargoCodes(d.cargoCodes); // effect đồng bộ giữ nguyên các dòng đã khôi phục theo mã hàng
  };

  const cargoByCode = new Map(cargoTypes.map((c) => [c.code, c]));
  // mỗi SỐ XE đã chọn = MỘT cột, khoá giá trị chính là số xe (2026-12-05). Dữ liệu cũ còn cột mã chủng loại xe → nút "Tách theo số xe".
  const activeColumns = vehicleCodes;
  const vehicleByCode = new Map(vehicles.map((v) => [v.code, v]));
  const typeCols = typeKeysIn(vehicleCodes, vehicles);
  const typeOptions = typeCodesOf(vehicles);

  /** Thay mỗi cột CHỦNG LOẠI XE bằng các cột SỐ XE của chủng loại đó (giữ vị trí), giá trị chép sang từng xe; ô số xe đã có giữ nguyên. */
  const splitTypeColumns = () => {
    if (typeCols.length === 0) return;
    const nextCodes: string[] = [];
    for (const k of vehicleCodes) {
      const list = typeCols.includes(k) ? vehiclesOfType(vehicles, k) : [k];
      list.forEach((c) => !nextCodes.includes(c) && nextCodes.push(c));
    }
    setRows((prev) => prev.map((r) => ({ ...r, periods: r.periods.map((p) => ({ ...p, values: splitValues(p.values, vehicles) })) })));
    setVehicleCodes(nextCodes);
    toast.success(`Đã tách ${typeCols.length} cột chủng loại xe thành ${nextCodes.length - (vehicleCodes.length - typeCols.length)} cột số xe.`);
  };
  /** Thêm mọi số xe của một chủng loại xe vào các cột. */
  const addVehiclesOfType = (typeCode: string) => {
    const list = vehiclesOfType(vehicles, typeCode);
    setVehicleCodes((prev) => [...prev, ...list.filter((c) => !prev.includes(c))]);
  };

  /**
   * Nhập nhanh (ảnh/Excel): thêm mã hàng + số xe thấy trong bảng nguồn vào các ô chọn, rồi điền giá trị vào khoảng thời gian ĐẦU TIÊN
   * của mỗi mã hàng (mã đã có thì ghi đè đúng các ô có trong nguồn, ô khác giữ nguyên). Cột tiêu đề là mã CHỦNG LOẠI XE → tách ra từng số xe.
   */
  const applyQuick = (res: MxResult) => {
    const colKey = (c: string) => (c.startsWith(TYPE_PREFIX) ? c.slice(TYPE_PREFIX.length) : c);
    const rawByRow = new Map<string, Record<string, string>>();
    res.cells.forEach((c) => rawByRow.set(c.row, { ...(rawByRow.get(c.row) ?? {}), [colKey(c.col)]: c.value }));
    const byRow = new Map([...rawByRow].map(([k, v]) => [k, splitValues(v, vehicles)]));
    const vcodes = [...new Set(res.cols.flatMap((c) => (c.startsWith(TYPE_PREFIX) ? vehiclesOfType(vehicles, colKey(c)) : [c])))];
    setRows((prev) => {
      const have = new Set(prev.map((r) => r.cargoTypeCode));
      const added: Row[] = res.rows
        .filter((c, i) => !have.has(c) && res.rows.indexOf(c) === i)
        .map((code) => ({
          id: nextId(),
          cargoTypeCode: code,
          ...(yearMode ? { areaId: areaRef.current ? Number(areaRef.current) : null } : null),
          periods: [defaultPeriod(yearRef.current)],
        }));
      return [...prev, ...added].map((r) => {
        const vals = byRow.get(r.cargoTypeCode);
        return !vals ? r : { ...r, periods: r.periods.map((p, i) => (i === 0 ? { ...p, values: { ...p.values, ...vals } } : p)) };
      });
    });
    setCargoCodes((prev) => [...prev, ...res.rows.filter((c, i) => !prev.includes(c) && res.rows.indexOf(c) === i)]);
    setVehicleCodes((prev) => [...prev, ...vcodes.filter((c) => !prev.includes(c))]);
    toast.success(`Đã thêm ${res.rows.length} dòng (${res.cells.length} ô) từ bảng nguồn.`);
  };

  /** Đổi Năm: khi SAO CHÉP thì dời toàn bộ ngày của bảng sang năm mới. */
  const changeYear = (y: number) => {
    setYear(y);
    if (mode === "copyYear") {
      setRows((prev) =>
        prev.map((r) => ({
          ...r,
          periods: r.periods.map((p) => ({ ...p, effectiveFrom: shiftToYear(p.effectiveFrom, y), effectiveTo: shiftToYear(p.effectiveTo, y) })),
        })),
      );
    }
  };

  /** Kéo thả: đưa dòng `from` tới vị trí `to`; thứ tự ô "Mã chủng loại hàng" đổi theo để effect đồng bộ không xếp lại. */
  const moveRow = (from: number, to: number) => {
    const next = moveItem(rows, from, to);
    if (next === rows) return;
    setRows(next);
    setCargoCodes(next.map((r) => r.cargoTypeCode));
  };
  moveRef.current = moveRow;

  /** Xóa cả dòng = bỏ luôn mã đó khỏi ô "Mã chủng loại hàng". */
  const removeRow = (rowId: number) => {
    const target = rows.find((r) => r.id === rowId);
    setRows((prev) => prev.filter((r) => r.id !== rowId));
    // chỉ bỏ mã khỏi ô chọn khi không còn dòng nào khác (khu vực khác) của cùng mã
    if (target && !rows.some((r) => r.id !== rowId && r.cargoTypeCode === target.cargoTypeCode)) {
      setCargoCodes((prev) => prev.filter((c) => c !== target.cargoTypeCode));
    }
  };

  /** Sửa/sao chép cả năm: chọn khu vực xúc ở ô trên cùng thì ÁP CHO MỌI dòng (không chọn thì giữ nguyên khu vực từng dòng). */
  const applyAreaToAll = (value: string) => {
    setExcavationAreaId(value);
    setRows((prev) => prev.map((r) => ({ ...r, areaId: value === "" ? null : Number(value) })));
  };

  const setPeriodField = (rowId: number, periodId: number, key: "effectiveFrom" | "effectiveTo" | "note", value: string) =>
    setRows((prev) =>
      prev.map((r) =>
        r.id !== rowId
          ? r
          : {
              ...r,
              periods:
                key === "effectiveFrom" || key === "effectiveTo"
                  ? chainPeriods(r.periods, periodId, key, value)
                  : r.periods.map((p) => (p.id !== periodId ? p : { ...p, [key]: value })),
            },
      ),
    );

  const setPeriodValue = (rowId: number, periodId: number, vehicleKey: string, value: string) =>
    setRows((prev) =>
      prev.map((r) =>
        r.id !== rowId
          ? r
          : {
              ...r,
              periods: r.periods.map((p) =>
                p.id !== periodId ? p : { ...p, values: { ...p.values, [vehicleKey]: value } },
              ),
            },
      ),
    );

  /**
   * Menu "⋯" — điền cả cột: mọi khoảng thời gian của mọi dòng lấy giá trị ở dòng đang đứng (hoặc dòng đầu có giá trị).
   * `colKey`: "time" (Từ–Đến), "note", hoặc mã chủng loại xe (cột giá trị của xe đó).
   */
  const fillColumn = (colKey: string, label: string) => {
    const get = (p: SubPeriod) => (colKey === "time" ? (isFilled(p.effectiveFrom) && isFilled(p.effectiveTo) ? p.effectiveFrom : "") : colKey === "note" ? p.note : p.values[colKey]);
    const flat = rows.flatMap((r) => r.periods);
    const src = pickSourceRow(flat, focusedRow.current, (p) => !filteredOut(p) && isFilled(get(p)));
    if (src < 0) return void toast.error(`Chưa có ô nào của cột "${label}" có giá trị để điền.`);
    const s = flat[src];
    // đang lọc: chỉ điền dòng đang hiện
    const apply = (p: SubPeriod): SubPeriod =>
      filteredOut(p)
        ? p
        : colKey === "time"
          ? { ...p, effectiveFrom: s.effectiveFrom, effectiveTo: s.effectiveTo }
          : colKey === "note"
            ? { ...p, note: s.note }
            : { ...p, values: { ...p.values, [colKey]: s.values[colKey] } };
    setRows((prev) => prev.map((r) => ({ ...r, periods: r.periods.map(apply) })));
    toast.success(`Đã điền cả cột "${label}" theo dòng ${src + 1}.`);
  };
  /**
   * Sao chép NGANG (2026-12-10): chép nội dung MỘT dòng (thời gian, số xe từng chủng loại, ghi chú) sang các dòng khác theo số dòng
   * ("3", "3-5", "2,4,7"; đếm từng khoảng thời gian như cột STT). Mã chủng loại hàng giữ nguyên.
   */
  const copyRowTo = (srcPeriodId: number, spec: string) => {
    const flat = rows.flatMap((r) => r.periods);
    const srcIdx = flat.findIndex((p) => p.id === srcPeriodId);
    if (srcIdx < 0) return;
    const parsed = parseRowSpec(spec, srcIdx + 1, flat.length);
    if (!parsed.ok) return void toast.error(parsed.error);
    const ids = new Set(parsed.targets.map((n) => flat[n - 1]?.id).filter((x): x is number => x != null));
    if (ids.size === 0) return void toast.error(`Bảng chỉ có ${flat.length} dòng.`);
    const s = flat[srcIdx];
    setRows((prev) =>
      prev.map((r) => ({
        ...r,
        periods: r.periods.map((p) => (ids.has(p.id) ? { ...p, effectiveFrom: s.effectiveFrom, effectiveTo: s.effectiveTo, note: s.note, values: { ...s.values } } : p)),
      })),
    );
    toast.success(`Đã chép dòng ${srcIdx + 1} sang ${ids.size} dòng.`);
  };
  /** Chép cả cột giá trị của một chủng loại xe sang cột của chủng loại xe khác (trên từng khoảng thời gian; đang lọc: chỉ dòng đang hiện). */
  const copyVehicleColumn = (srcKey: string, dstKey: string) => {
    setRows((prev) =>
      prev.map((r) => ({
        ...r,
        periods: r.periods.map((p) => (filteredOut(p) ? p : { ...p, values: { ...p.values, [dstKey]: p.values[srcKey] ?? "" } })),
      })),
    );
    toast.success(`Đã chép cột "${srcKey}" sang cột "${dstKey}".`);
  };

  /** Tách MỘT khoảng thành hai khoảng liền kề, chia đôi theo ngày — xem `DensityAddModal.splitPeriod`. */
  const splitPeriod = (rowId: number, periodId: number) =>
    setRows((prev) =>
      prev.map((r) => {
        if (r.id !== rowId) return r;
        const idx = r.periods.findIndex((p) => p.id === periodId);
        if (idx === -1) return r;
        const target = r.periods[idx];
        const cut = splitByMonth(target.effectiveFrom, target.effectiveTo);
        if (!cut) {
          toast.error("Khoảng thời gian này chỉ có 1 tháng, không tách được.");
          return r;
        }
        const { firstTo, secondFrom } = cut;
        const periods = [...r.periods];
        periods.splice(
          idx,
          1,
          { ...target, effectiveTo: firstTo },
          { ...target, id: nextId(), effectiveFrom: secondFrom, values: { ...target.values } },
        );
        return { ...r, periods };
      }),
    );

  const removePeriod = (rowId: number, periodId: number) =>
    setRows((prev) =>
      prev.map((r) =>
        r.id !== rowId || r.periods.length === 1 ? r : { ...r, periods: r.periods.filter((p) => p.id !== periodId) },
      ),
    );

  /** Lỗi chung (không gắn dòng) — vẫn hiện ở khung lỗi cuối biểu như cũ. */
  const globalError = (): string | null => {
    if (rows.length === 0) return "Chọn ít nhất một mã chủng loại hàng.";
    if (vehicleCodes.length === 0) return "Chọn ít nhất một số xe.";
    if (typeCols.length > 0) return `Còn cột theo chủng loại xe (${typeCols.join(", ")}) — bấm "Tách theo số xe" trước khi lưu.`;
    return null;
  };

  const handleSubmit = async () => {
    const msg = globalError();
    if (msg) {
      setError(msg);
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
      const payloads: ModelPeriodPayload[] = rows.flatMap((r) => {
        const cargoTypeId = cargoByCode.get(r.cargoTypeCode)!.id;
        return r.periods.map((p) => ({
          cargoTypeId,
          excavationAreaId: r.areaId !== undefined ? r.areaId : excavationAreaId ? Number(excavationAreaId) : null,
          effectiveFrom: p.effectiveFrom,
          effectiveTo: p.effectiveTo,
          note: p.note.trim() || null,
          values: Object.fromEntries(
            activeColumns
              .filter((k) => p.values[k]?.trim())
              .map((k) => [k, Number(p.values[k].replace(",", "."))]),
          ),
        }));
      });
      // Sao chép = tạo bản MỚI. 2026-12-10 (chủ dự án: "tôi tạo cho khu vực xúc khác mà"): chỉ chặn khi năm đích ĐÃ CÓ mô hình của đúng
      // (khu vực xúc, mã hàng) sắp tạo — khu vực xúc khác trong cùng năm vẫn sao chép được (trước đây chặn cả năm).
      if (mode === "copyYear") {
        const all = await api.get(BASE_PATH, { params: { size: 1000 } });
        const existing = (all.data?.data?.content ?? all.data?.data ?? []) as { effectiveFrom: string; cargoTypeId: number; excavationAreaId?: number | null; excavationAreaName?: string }[];
        const taken = new Map<string, string>();
        for (const r of existing) {
          if (!r.effectiveFrom.startsWith(`${year}-`)) continue;
          taken.set(`${r.excavationAreaId ?? "null"}|${r.cargoTypeId}`, r.excavationAreaName ?? "Tất cả khu vực");
        }
        const clash = payloads.find((p) => taken.has(`${p.excavationAreaId ?? "null"}|${p.cargoTypeId}`));
        if (clash) {
          setError(`Năm ${year} đã có mô hình của khu vực xúc "${taken.get(`${clash.excavationAreaId ?? "null"}|${clash.cargoTypeId}`)}" cho một số mã hàng trong bảng này — đổi khu vực xúc hoặc năm khác (hoặc dùng Sửa).`);
          setSubmitting(false);
          return;
        }
      }
      if ((mode === "edit" && record) || (mode === "editYear" && yearRecords?.length)) {
        const deleteIds = mode === "editYear" ? (yearRecords ?? []).map((r) => r.id) : [record!.id];
        const res = await api.put(`${BASE_PATH}/batch`, { deleteIds, creates: payloads });
        const saved = (res.data?.data ?? []) as unknown[];
        toast.success(mode === "editYear" ? `Đã cập nhật năm ${year} — ${saved.length} bản ghi.` : `Đã cập nhật — ${saved.length} bản ghi.`);
        draft.clear();
      } else {
        await service.bulkCreate(payloads);
        toast.success(`Đã thêm ${payloads.length} bản ghi.`);
        draft.clear(); // thêm mới hoặc sao chép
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

  const totalPeriods = rows.reduce((n, r) => n + r.periods.length, 0);
  const mixedAreas = new Set(rows.map((r) => r.areaId ?? null)).size > 1;

  const title =
    mode === "view"
      ? "Chi tiết mô hình"
      : mode === "edit"
        ? "Sửa mô hình"
        : mode === "editYear"
          ? `Sửa bảng mô hình năm ${year}`
          : mode === "copyYear"
            ? "Sao chép bảng mô hình"
            : "Thêm mới mô hình";
  const subtitle =
    mode === "view"
      ? "Xem lại bản ghi đã lưu — bấm nút Sửa ở bảng danh mục nếu cần chỉnh."
      : mode === "edit"
        ? "Sửa xong bấm Lưu thay đổi — hệ thay toàn bộ dữ liệu cũ bằng dữ liệu mới."
        : mode === "editYear"
          ? "Sửa cả bảng mô hình của năm: đổi thời gian và giá trị đã có (không thêm/bớt mã hàng, số xe). Lưu thay toàn bộ dữ liệu của năm này bằng bảng mới."
          : mode === "copyYear"
            ? "Sao chép cả bảng mô hình của năm cũ — đổi ô Năm để dời toàn bộ ngày sang năm mới, chỉnh sửa rồi bấm Xác nhận để tạo."
        : "Chọn Năm, Mã chủng loại hàng và Số xe (hoặc thêm cả chủng loại xe) — bảng tự sinh dòng theo mã đã chọn, mỗi số xe là một cột; mỗi dòng tách được nhiều khoảng thời gian.";

  // Thời gian + Mã chủng loại hàng (có dấu *) là cột BẮT BUỘC / định danh dòng → không cho ẩn; các cột còn lại (tên, số xe, ghi chú) ẩn được.
  // Ẩn chỉ che hiển thị, không xoá dữ liệu đã nhập; kiểm tra và lưu vẫn chạy trên mọi cột.
  const lockedCols = ["time", "code"];
  const hid = (k: string) => !lockedCols.includes(k) && layout.hidden.has(k);
  const shownVehicleCols = activeColumns.filter((k) => !hid(k));
  const headRows = 2;
  const shownWidth = modelCols.reduce((s, c) => (hid(c.key) ? s : s + layout.widthOf(c.key)), 0);
  /** Chỉ số phẳng của khoảng đầu tiên mỗi dòng — cho `data-r` (dòng nguồn của "Điền cả cột"). */
  const rowBase: number[] = [];
  rows.reduce((n, r) => (rowBase.push(n), n + r.periods.length), 0);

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

        <div
          className="modal-body"
          style={isReadOnly ? { display: "flex", flexDirection: "column", overflow: "hidden", minHeight: 0, padding: "8px 14px", flex: "1 1 auto" } : undefined}
        >
          {!isReadOnly && draft.pending && (
            <DraftBanner
              savedAt={draft.pending.savedAt}
              summary={`${draft.pending.data.rows.length} dòng`}
              onRestore={restoreDraft}
              onDiscard={draft.discard}
            />
          )}
          {!isReadOnly && (
            /* mb lớn: danh sách xổ xuống của combobox nổi (portal) không tự né nội dung bên dưới — chỉ né mép màn hình.
               Sát ngay bảng thì dù chỉ 1 mục cũng đủ che mất hàng tiêu đề. */
            <div className="entry-top" style={{ display: "flex", flexWrap: "wrap", alignItems: "flex-end", gap: 14, marginBottom: 28 }}>
              <div className="form-group" style={{ width: 140 }}>
                <label>Năm *</label>
                <select className="field" value={String(year)} disabled={mode === "editYear"} onChange={(e) => changeYear(Number(e.target.value))}>
                  {(YEAR_OPTIONS.includes(year) ? YEAR_OPTIONS : [year, ...YEAR_OPTIONS]).map((y) => (
                    <option key={y} value={String(y)}>
                      {y}
                    </option>
                  ))}
                </select>
              </div>

              <div className="form-group" style={{ width: 240 }}>
                <label>Khu vực xúc</label>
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
              </div>

              <div className="form-group" style={{ minWidth: 300, flex: 1 }}>
                <label>Mã chủng loại hàng *</label>
                {/* 2026-12-05 (chủ dự án: "bảng tỷ trọng/mô hình, khi ấn chỉnh sửa thì cho chọn thêm chủng loại hàng, xe..."): khi Chỉnh
                    sửa cũng chọn THÊM (bớt) được mã hàng / xe — lưu sửa vốn thay toàn bộ bản ghi của năm/dòng bằng bảng đang thấy */}
                <Combobox items={cargoTypes.map((c) => c.code)} multiple value={cargoCodes} onValueChange={setCargoCodes}>
                  <ComboboxChips ref={cargoAnchorRef} className="min-h-[39px] flex-nowrap overflow-hidden rounded-[8px] border-[#cfdbec] text-sm">
                    <ComboboxValue placeholder="Chọn một hoặc nhiều mã...">
                      {cargoCodes.slice(0, 3).map((code) => (
                        <ComboboxChip key={code} className="rounded-full bg-[#b8c6dc] px-2.5 py-0.5 text-xs font-medium text-[#16294a]">
                          {code}
                        </ComboboxChip>
                      ))}
                      {cargoCodes.length > 3 && (
                        <span className="rounded-full bg-[#dde8f7] px-2.5 py-0.5 text-xs font-semibold text-[#16294a]">+{cargoCodes.length - 3}</span>
                      )}
                    </ComboboxValue>
                    <ComboboxChipsInput placeholder={cargoCodes.length === 0 ? "Chọn một hoặc nhiều mã..." : ""} className="text-sm" />
                  </ComboboxChips>
                  <ComboboxContent anchor={cargoAnchorRef} sideOffset={4} align="start" className="z-[120]">
                    <ComboboxEmpty className="py-2 text-xs text-gray-400">Không tìm thấy chủng loại hàng</ComboboxEmpty>
                    <ComboboxList>
                      {(code: string) => (
                        <ComboboxItem key={code} value={code} className="text-sm data-selected:bg-[#dde8f7] data-selected:font-medium">
                          <span className="font-mono text-xs text-gray-500">{code}</span>
                          {" — "}
                          {cargoTypes.find((c) => c.code === code)?.name ?? code}
                        </ComboboxItem>
                      )}
                    </ComboboxList>
                  </ComboboxContent>
                </Combobox>
              </div>

              <div className="form-group" style={{ minWidth: 300, flex: 1 }}>
                <label>Số xe *</label>
                <Combobox items={vehicles.map((v) => v.code)} multiple value={vehicleCodes} onValueChange={setVehicleCodes}>
                  <ComboboxChips ref={vehicleAnchorRef} className="min-h-[39px] flex-nowrap overflow-hidden rounded-[8px] border-[#cfdbec] text-sm">
                    <ComboboxValue placeholder="Chọn một hoặc nhiều số xe...">
                      {vehicleCodes.slice(0, 3).map((code) => (
                        <ComboboxChip key={code} className="rounded-full bg-[#b8c6dc] px-2.5 py-0.5 text-xs font-medium text-[#16294a]">
                          {code}
                        </ComboboxChip>
                      ))}
                      {vehicleCodes.length > 3 && (
                        <span className="rounded-full bg-[#dde8f7] px-2.5 py-0.5 text-xs font-semibold text-[#16294a]">+{vehicleCodes.length - 3}</span>
                      )}
                    </ComboboxValue>
                    <ComboboxChipsInput placeholder={vehicleCodes.length === 0 ? "Chọn một hoặc nhiều số xe..." : ""} className="text-sm" />
                  </ComboboxChips>
                  <ComboboxContent anchor={vehicleAnchorRef} sideOffset={4} align="start" className="z-[120]">
                    <ComboboxEmpty className="py-2 text-xs text-gray-400">Không tìm thấy số xe</ComboboxEmpty>
                    <ComboboxList>
                      {(code: string) => {
                        const v = vehicleByCode.get(code);
                        return (
                          <ComboboxItem key={code} value={code} className="text-sm data-selected:bg-[#dde8f7] data-selected:font-medium">
                            <span className="font-mono text-xs">{code}</span>
                            {v?.typeCode ? <span className="text-xs text-gray-500">{" — "}{v.typeCode}</span> : null}
                          </ComboboxItem>
                        );
                      }}
                    </ComboboxList>
                  </ComboboxContent>
                </Combobox>
              </div>

              {(
                <div className="form-group" style={{ width: 230 }}>
                  <label>Thêm cả chủng loại xe</label>
                  <select
                    className="field"
                    value=""
                    onChange={(e) => e.target.value && addVehiclesOfType(e.target.value)}
                    title="Chọn một chủng loại xe để thêm TẤT CẢ số xe thuộc chủng loại đó vào các cột"
                  >
                    <option value="">Chọn chủng loại xe...</option>
                    {typeOptions.map((t) => (
                      <option key={t} value={t}>
                        {t} ({vehiclesOfType(vehicles, t).length} xe)
                      </option>
                    ))}
                  </select>
                </div>
              )}
            </div>
          )}

          {/* Dữ liệu cũ khai theo CHỦNG LOẠI XE (trước 2026-12-05) hoặc vừa nhập theo chủng loại → tách ra từng số xe */}
          {!isReadOnly && typeCols.length > 0 && (
            <div className="form-error" style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap", marginBottom: 12 }}>
              <span>
                Có {typeCols.length} cột đang theo <b>chủng loại xe</b> ({typeCols.join(", ")}). Mô hình nay khai theo <b>số xe</b> — tách để mỗi xe
                thuộc chủng loại nhận cùng giá trị, rồi sửa riêng từng xe nếu cần.
              </span>
              <button className="btn btn-primary" type="button" onClick={splitTypeColumns}>
                Tách theo số xe
              </button>
            </div>
          )}

          {/* Thanh công cụ của bảng nhập: Hiển thị cột + Hiển thị bảng (căn phải như các UI khác) */}
          {!isReadOnly && (
            <div style={{ display: "flex", alignItems: "center", justifyContent: "flex-start", gap: 8, marginBottom: 12 }}>
              {mode === "create" && (
                <button className="btn" type="button" onClick={() => setQuickOpen(true)} title="Chụp ảnh bảng / chọn file Excel — tự tách mã hàng, số xe và giá trị (cột là chủng loại xe thì tự tách ra từng số xe)">
                  <DIcon name="upload" /> Nhập liệu thông minh (Ảnh/Excel)
                </button>
              )}
              <ColumnsMenuButton layout={layout} columns={modelCols.filter((c) => c.key !== "time" && c.key !== "code")} />
              <TableLayoutButton layout={layout} columns={modelCols} />
              <FlatFilterStatus filter={rowFilter} total={viewRows.length} />
            </div>
          )}

          {/* 2026-12-05: khung lỗi theo dòng (mẫu chung) ngay trên bảng — bấm một dòng lỗi để tới đúng dòng đó */}
          {!isReadOnly && rowErrors.list.length > 0 && (
            <div style={{ marginBottom: 8 }}>
              <FlatErrorPanel errors={rowErrors} onJump={jumpTo} />
            </div>
          )}

          {isReadOnly && rows.length === 0 ? (
            <p className="entry-empty">Không có dữ liệu.</p>
          ) : isReadOnly ? (
            <ViewGrid
              columns={viewCols}
              rows={viewRows}
              storageKey="view:model"
              summary={
                <div className="vg-summary">
                  <span>Thời gian<strong>{record ? `${formatVN(record.effectiveFrom)} – ${formatVN(record.effectiveTo)}` : "—"}</strong></span>
                  <span>Số xe<strong>{vehicleCodes.join(", ") || "—"}</strong></span>
                </div>
              }
              textOf={(x, k) => (k === "time" ? `${formatVN(x.p.effectiveFrom)} – ${formatVN(x.p.effectiveTo)}` : k === "code" ? x.r.cargoTypeCode : k === "name" ? x.name : k === "note" ? x.p.note : (x.p.values[k] ?? ""))}
            />
          ) : (
            <div className="modal-table-scroll entry-clean-wrap" ref={tableWrapRef}>
              <table
                className={`entry-table entry-clean ${layout.tableClass}`}
                style={{ tableLayout: "fixed", width: (isReadOnly ? 76 : 104) + shownWidth }}
              >
                <colgroup>
                  <col style={{ width: isReadOnly ? 76 : 104 }} />
                  {modelCols.map((c) => (
                    <col key={c.key} hidden={hid(c.key)} style={{ width: layout.widthOf(c.key) }} />
                  ))}
                </colgroup>
                <thead>
                  <tr>
                    <th rowSpan={headRows} style={{ textAlign: "center" }}>STT</th>
                    {modelCols.slice(0, 3).map((c) => (
                      <th key={c.key} rowSpan={headRows} hidden={hid(c.key)} style={{ position: "relative", ...(c.key === "time" ? { textAlign: "center" } : null) }}>
                        <ThHead label={<>{c.label}{c.key === "code" ? " *" : ""}</>} center={c.key === "time"}>
                        <FlatFilterButton filter={rowFilter} colKey={c.key} title={c.label} container={tableWrapRef} />
                        {c.key === "time" && <ColumnFillMenu label={c.label} onFill={() => fillColumn("time", c.label)} />}
                        </ThHead>
                        <ColResizer colKey={c.key} layout={layout} />
                      </th>
                    ))}
                    <th colSpan={Math.max(1, shownVehicleCols.length)} style={{ textAlign: "center" }}>
                      <div style={{ position: "sticky", left: 8, width: "fit-content", margin: "0 auto" }}>Số xe *</div>
                    </th>
                    <th rowSpan={headRows} hidden={hid("note")} style={{ position: "relative" }}>
                      <ThHead label="Ghi chú">
                      <FlatFilterButton filter={rowFilter} colKey="note" title="Ghi chú" container={tableWrapRef} />
                      <ColumnFillMenu label="Ghi chú" onFill={() => fillColumn("note", "Ghi chú")} />
                      </ThHead>
                      <ColResizer colKey="note" layout={layout} />
                    </th>
                  </tr>
                  <tr>
                    {shownVehicleCols.length > 0 ? (
                      shownVehicleCols.map((k) => (
                        <th key={k} style={{ position: "relative", textAlign: "center" }}>
                          <ThHead label={<>{k}</>} center>
                          <FlatFilterButton filter={rowFilter} colKey={k} title={`Số xe ${k}`} container={tableWrapRef} />
                          <ColumnFillMenu
                            label={k}
                            onFill={() => fillColumn(k, k)}
                            copyTargets={shownVehicleCols.length > 1 ? shownVehicleCols.filter((x) => x !== k).map((x) => ({ key: x, label: x })) : undefined}
                            onCopyTo={(dst) => copyVehicleColumn(k, dst)}
                          />
                          </ThHead>
                          <ColResizer colKey={k} layout={layout} />
                        </th>
                      ))
                    ) : (
                      <th style={{ textAlign: "center", fontWeight: 400, fontStyle: "italic", color: "#8aa0bd" }}>{activeColumns.length > 0 ? "Đã ẩn cột số xe" : "Chọn số xe"}</th>
                    )}
                  </tr>
                </thead>
                <tbody onFocusCapture={onFocusCapture}>
                  {rows.length === 0 && (
                    <>
                      <tr className="entry-ghost">
                        <td colSpan={modelCols.slice(0, 3).filter((c) => !hid(c.key)).length + 1 + Math.max(1, shownVehicleCols.length) + (hid("note") ? 0 : 1)} className="entry-ghost-hint">
                          Chọn mã chủng loại hàng, chọn số xe ...
                        </td>
                      </tr>
                      {[0, 1].map((i) => (
                        <tr key={`ghost${i}`} className="entry-ghost">
                          {Array.from({ length: modelCols.slice(0, 3).filter((c) => !hid(c.key)).length + 1 + Math.max(1, shownVehicleCols.length) + (hid("note") ? 0 : 1) }).map((_, j) => (
                            <td key={j}>
                              <span className="entry-skel" />
                            </td>
                          ))}
                        </tr>
                      ))}
                    </>
                  )}
                  {rows.map((r, ri) => {
                    // 2026-12-08: đang lọc — STT + nút kéo hiện ở khoảng ĐẦU TIÊN còn hiện của dòng (số giữ nguyên, không đánh lại)
                    const leadId = r.periods.find((x) => !filteredOut(x))?.id;
                    return r.periods.map((p, pi) => {
                      // 2026-12-05: lỗi theo dòng (mẫu chung) — id = id khoảng thời gian (mỗi khoảng một <tr>)
                      const rid = String(p.id);
                      if (filteredOut(p)) return null;
                      const lead = p.id === leadId;
                      const ce = (k: string, className = "", style?: React.CSSProperties) => errTd(rowErrors.cellProps(rid, k), className, style);
                      const st = errStt(rowErrors.sttProps(rid), { textAlign: "center", fontWeight: 700, color: "#5b6f8f" });
                      return (
                      <tr key={p.id} data-r={rowBase[ri] + pi} data-row-id={rid} {...dnd.rowProps(ri)}>
                        <td {...st}>
                          <div className="entry-stt" style={{ justifyContent: "center" }}>
                            {lead ? (
                              <span className="dnd-handle" {...dnd.handleProps(ri)} title="Kéo để đổi vị trí" aria-label="Kéo để đổi vị trí">
                                <DIcon name="grip" />
                              </span>
                            ) : (
                              <span className="dnd-handle ghost" />
                            )}
                            <span className="entry-stt-no">{lead ? ri + 1 : ""}</span>
                            {!isReadOnly && <RowCopyMenu rowNo={rowBase[ri] + pi + 1} onCopyTo={(spec) => copyRowTo(p.id, spec)} />}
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
                                    setPeriodField(r.id, p.id, "effectiveFrom", f);
                                    setPeriodField(r.id, p.id, "effectiveTo", t);
                                  }}
                                />
                              </div>
                              {!lockStructure && (
                              <span className="time-actions">
                            <button
                              className="icon-mini"
                              onClick={() => splitPeriod(r.id, p.id)}
                              title="Tách thời gian này thành hai khoảng"
                              aria-label="Tách thời gian này thành hai khoảng"
                            >
                              <DIcon name="plus" />
                            </button>
                            <button
                              className="icon-mini x"
                              onClick={() => (r.periods.length > 1 ? removePeriod(r.id, p.id) : removeRow(r.id))}
                              title={r.periods.length > 1 ? "Xoá khoảng thời gian này" : "Xoá dòng này"}
                              aria-label={r.periods.length > 1 ? "Xoá khoảng thời gian này" : "Xoá dòng này"}
                            >
                              <DIcon name="x" />
                            </button>
                              </span>
                              )}
                            </div>
                          )}
                        </td>
                        <td hidden={hid("code")} {...ce("code", "entry-text", { fontWeight: 700, color: "#1a4f9d" })}>
                          {r.cargoTypeCode}
                        </td>
                        <td hidden={hid("name")} className="entry-text">{cargoByCode.get(r.cargoTypeCode)?.name ?? ""}</td>
                        {shownVehicleCols.length === 0 && <td className="entry-ghost-cell" />}
                        {activeColumns.map((k) => (
                          <td key={k} hidden={hid(k)} {...ce(k)}>
                            {isReadOnly ? (
                              <span className="entry-text" style={{ textAlign: "right" }}>{p.values[k] ?? ""}</span>
                            ) : (
                              <input
                                className="field"
                                style={{ textAlign: "right" }}
                                type="number"
                                step="any"
                                value={p.values[k] ?? ""}
                                onChange={(e) => setPeriodValue(r.id, p.id, k, e.target.value)}
                              />
                            )}
                          </td>
                        ))}
                        <td hidden={hid("note")}>
                          {isReadOnly ? (
                            <span className="entry-text">{p.note || "—"}</span>
                          ) : (
                            <input className="field" value={p.note} onChange={(e) => setPeriodField(r.id, p.id, "note", e.target.value)} placeholder="Ghi chú..." />
                          )}
                        </td>
                      </tr>
                      );
                    });
                  })}
                </tbody>
              </table>
            </div>
          )}

          {rows.length > 0 && !isReadOnly && (
            <p className="entry-total">
              Tổng số{" "}
              <strong>
                {rows.length} dòng · {totalPeriods} khoảng thời gian
              </strong>
            </p>
          )}

          {error && <div className="form-error">{error}</div>}
        </div>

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
        title="mô hình"
        rowCreate={{ basePath: "/cargo-types", onChanged: () => setCargoReload((n) => n + 1) }}
        rowAxis={{ label: "Mã chủng loại hàng", options: cargoTypes.map((c) => ({ value: c.code, label: refLabel(c.code, c.name), alt: [c.name] })) }}
        colAxis={{
          // 2026-12-05: tiêu đề cột = SỐ XE; hoặc mã CHỦNG LOẠI XE → tách ra mọi số xe của chủng loại đó (applyQuick)
          label: "Số xe / Chủng loại xe",
          // 2026-12-10 (chủ dự án: "phần này cho tôi chọn theo CHỦNG LOẠI XE"): CHỦNG LOẠI XE đứng đầu danh sách (nhóm riêng, nhãn gọn), số xe ở nhóm sau
          options: [
            ...typeOptions.map((t) => ({
              value: `${TYPE_PREFIX}${t}`,
              label: `${t} — tách ra ${vehiclesOfType(vehicles, t).length} xe`,
              alt: [t],
              group: "Chủng loại xe",
            })),
            ...vehicles.map((v) => ({ value: v.code, label: v.typeCode ? `${v.code} (${v.typeCode})` : v.code, group: "Số xe" })),
          ],
        }}
        onApply={applyQuick}
        onClose={() => setQuickOpen(false)}
      />
    )}
    </>
  );
}
