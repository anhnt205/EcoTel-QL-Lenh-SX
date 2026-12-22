import { createContext, useContext, useMemo, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useAuth } from "@/auth/useAuth";
import { bulkCreate } from "@/modules/deptentry/deptEntryService";
import { shiftIdOf } from "@/modules/deptentry/entryLogic";
import { useMasterData } from "@/modules/dataentry/hooks/useMasterData";
import { resolveCatalog } from "@/modules/dataentry/shared/smartEntryLogic";
import { RECONCILIATION_QUERY_KEY, reconciliationService } from "@/modules/reconciliation/services/reconciliation.service";
import { Combobox, ComboboxChip, ComboboxChips, ComboboxChipsInput, ComboboxContent, ComboboxEmpty, ComboboxItem, ComboboxList, ComboboxValue, useComboboxAnchor } from "@/components/ui/combobox";
import { KpiCard, StatCard } from "@/modules/reconciliation/components/StaticCard";
import { flexRender, getCoreRowModel, useReactTable, type ColumnDef } from "@tanstack/react-table";
import { AlertTriangle, Check, CheckCircle2, ChevronDown, Download, Layers, Pencil, Plus, RotateCcw, Save, Search, Truck, X } from "lucide-react";
import { useHref } from "react-router-dom";
import { toast } from "sonner";
import api from "@/config/api.config";
import { downloadPlainWorkbook } from "@/lib/excelBook";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { TanstackColumnToggle, usePersistentColumnVisibility } from "@/components/table/ColumnVisibilityPopover";
import { createSelectionStore, selectColumn, useSelectedIds } from "@/components/table/rowSelection";
import { ColumnOrderReset, useFlatColumnOrder } from "@/modules/dataentry/components/FlatColumnOrder";
import { applyColumnOrder } from "@/modules/dataentry/shared/columnOrder";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { DatePickerString } from "@/components/common/DatePickerString";
import RowsPerPage, { PageArrows } from "@/components/table/RowsPerPage";
import { displayTextFilter, useTanstackLayout } from "@/components/table/useTanstackLayout";
import { useLiveQueryInvalidation } from "@/hooks/useLiveQueryInvalidation";
import { fullRange } from "@/lib/utils";
import {
  SERVER_ROW_OPTIONS,
  serverTableOptions,
  useDebouncedValue,
  useServerGrid,
  SERVER_MAX_PAGE_SIZE,
  type GridBase,
  type GridRequest,
  type GridPage,
  type GridRowOut,
} from "@/modules/dataentry/shared/serverGrid";
import { computeCommonSpans } from "@/modules/reconciliation/columns/reconSpans";
import { ReconciliationTabs } from "@/modules/reconciliation/components/ReconciliationTabs";

/**
 * ĐỐI CHIẾU Vận tải ↔ Sàng tuyển tiêu thụ (2026-12-19). Chỉ xem lệch — không duyệt. Máy chủ ghép theo Ngày + Ca + Số xe rồi so
 * Máy xúc, Chủng loại hàng, Số chuyến, Nơi nhận tải, Nơi dỡ tải (xem SangTuyenReconciliationService.java). Dữ liệu đọc thẳng từ Nhập
 * liệu → Vận tải sửa ở đâu (Nhập liệu, Đối chiếu Khai thác) màn này cũng đổi theo.
 */

type Counts = { all: number; [status: string]: number };
type CompareGrid = GridPage<unknown> & { counts?: Counts };

const STATUS = { MATCH: "Khớp", DIFF: "Lệch", ONLY_VT: "Chỉ có Vận tải", ONLY_ST: "Chỉ có Sàng tuyển" } as const;


/** Ô lệch: tô vàng đúng ô (như màn Đối chiếu Vận tải ↔ Khai thác). */
const DIFF_CELL = "bg-amber-200 font-semibold text-amber-950 dark:bg-amber-800/60 dark:text-amber-50";

type R = GridRowOut;
const cellOf = (r: R, k: string) => r.cells?.[k] ?? "";
const diffOf = (r: R) => new Set((r.cells?.diff ?? "").split(",").filter(Boolean));

/** Cột chữ; `diffKey` = tên trong ô `diff` của máy chủ (Cargo, Trips, From, To). */
const DIFF_KEY: Record<string, string> = {};

/** Vùng màu như bảng Đối chiếu Vận tải ↔ Khai thác (tk-skin.css `.tks-recon` + data-zone): chung = xanh đậm, Vận tải = xanh lá,
 *  Sàng tuyển = xanh da trời, Kết quả = tím. */
const zoneOf = (id: string): string => (id === "g-vt" ? "transport" : id === "g-st" ? "mining" : id === "g-result" || id === "status" ? "result" : id === "g-action" || id === "editAction" ? "action" : "common");

/**
 * SỬA TẠI CHỖ phía Vận tải (2026-12-19, chủ dự án: "bút Chỉnh sửa giống bảng Vận tải ↔ Khai thác", "dữ liệu 2 bảng vận tải ở đối chiếu phải
 * đồng nhất"): lưu bằng CÙNG API với màn Đối chiếu Khai thác (PUT /reconciliation/trips/bulk) → ghi thẳng vào chuyến Vận tải gốc,
 * nên Nhập liệu + cả hai màn Đối chiếu cùng thấy. Chỉ sửa được khi dòng gồm đúng MỘT chuyến Vận tải (cột ẩn `vtTripId`).
 * Phân quyền theo người nhập (ai nhập mới sửa, admin sửa chung) sẽ thêm sau — hiện máy chủ kiểm quyền Sửa như màn Khai thác.
 */
type EditState = { rowId: string; tripId: number; orig: Record<string, string>; draft: Record<string, string> };
const VT_EDIT_COLS = ["vtCargo", "vtTrips", "vtFrom", "vtTo"];
const EditCtx = createContext<{
  edit: EditState | null;
  saving: boolean;
  setDraft: (k: string, v: string) => void;
  start: (r: R) => void;
  save: () => Promise<void>;
  cancel: () => void;
  /** Đặt các ô đang sửa về dữ liệu ban đầu của dòng (vẫn ở chế độ sửa) — 2026-12-23 */
  reset: () => void;
} | null>(null);

function VtCell({ row, colId, right }: { row: R; colId: string; right?: boolean }) {
  const ctx = useContext(EditCtx);
  if (ctx?.edit?.rowId === row.id && VT_EDIT_COLS.includes(colId)) {
    return (
      <input
        value={ctx.edit.draft[colId] ?? ""}
        onChange={(e) => ctx.setDraft(colId, e.target.value)}
        list={`dl-${colId}`}
        inputMode={colId === "vtTrips" ? "numeric" : undefined}
        className="h-7 w-full rounded border border-amber-400 bg-white px-1.5 text-xs font-normal text-gray-900 outline-none focus:ring-1 focus:ring-amber-500"
      />
    );
  }
  return <span className={right ? "tabular-nums" : ""}>{cellOf(row, colId)}</span>;
}

function col(id: string, header: string, size: number, opts: { diffKey?: string; sortable?: boolean; right?: boolean } = {}): ColumnDef<R> {
  if (opts.diffKey) DIFF_KEY[id] = opts.diffKey;
  return {
    id,
    accessorFn: (r) => cellOf(r, id),
    meta: { headerTitle: header },
    size,
    header,
    enableSorting: false,
    cell: VT_EDIT_COLS.includes(id) ? ({ row }) => <VtCell row={row.original} colId={id} right={opts.right} /> : ({ getValue }) => <span className={opts.right ? "tabular-nums" : ""}>{getValue<string>()}</span>,
  };
}

/** Kho chọn dòng (tick) — như bảng Đối chiếu Khai thác. */
const selection = createSelectionStore();

const COLUMNS: ColumnDef<R>[] = [
  {
    id: "g-common",
    header: "THÔNG TIN CHUNG",
    columns: [
      selectColumn<R>(selection, (r) => r.id, 44),
      {
        id: "stt",
        header: "STT",
        size: 50,
        enableSorting: false,
        enableColumnFilter: false,
        enableHiding: false,
        cell: ({ row, table }) => <span className="text-gray-500">{table.getState().pagination.pageIndex * table.getState().pagination.pageSize + row.index + 1}</span>,
      },
      col("year", "Năm", 92, { sortable: true }),
      col("month", "Tháng", 96, { sortable: true }),
      col("day", "Ngày", 92, { sortable: true }),
      col("shift", "Ca", 64),
      col("vehicleNo", "Số xe", 104, { sortable: true }),
      col("excavator", "Máy xúc", 100),
      // 2026-12-22 (chủ dự án: "chỗ thông tin chung cho ĐVQL xe, ĐVQL máy hiển thị lên", rồi "cho 2 cột ĐVQL xuống cuối nhóm Thông tin chung"):
      // ĐVQL xe, ĐVQL máy nằm CUỐI nhóm Thông tin chung
      col("vehicleUnit", "ĐVQL xe", 100),
      col("excavatorUnit", "ĐVQL máy", 100),
    ],
  },
  {
    id: "g-vt",
    header: "BÁO CHUYẾN VẬN TẢI",
    columns: [
      col("vtCargo", "Chủng loại hàng", 130, { diffKey: "Cargo" }),
      col("vtTrips", "Số chuyến", 80, { diffKey: "Trips", right: true }),
      col("vtFrom", "Nơi nhận tải", 130, { diffKey: "From" }),
      col("vtTo", "Nơi dỡ tải", 130, { diffKey: "To" }),
      col("vtBy", "Người nhập", 150),
    ],
  },
  {
    id: "g-st",
    header: "BÁO CHUYẾN SÀNG TUYỂN TIÊU THỤ",
    columns: [
      col("stCargo", "Chủng loại hàng", 130, { diffKey: "Cargo" }),
      col("stTrips", "Số chuyến", 80, { diffKey: "Trips", right: true }),
      col("stFrom", "Nơi nhận tải", 130, { diffKey: "From" }),
      col("stTo", "Nơi dỡ tải", 130, { diffKey: "To" }),
      col("stBy", "Người nhập", 150),
    ],
  },
  // 2 cột cuối như bảng Đối chiếu Vận tải ↔ Khai thác: KẾT QUẢ (biểu tượng) · THAO TÁC (nút bút)
  {
    id: "g-result",
    header: "KẾT QUẢ",
    columns: [
      {
        id: "status",
        accessorFn: (r) => cellOf(r, "status"),
        meta: { headerTitle: "Kết quả" },
        header: "Kết quả",
        size: 100,
        cell: ({ getValue }) => {
          const v = getValue<string>();
          return v === STATUS.MATCH ? (
            <div className="mx-auto flex h-5 w-5 items-center justify-center rounded-full bg-emerald-100 text-emerald-700 ring-1 ring-emerald-300 dark:bg-emerald-950 dark:text-emerald-300" title="Khớp">
              <Check className="h-3.5 w-3.5 stroke-[3]" />
            </div>
          ) : (
            <div className="mx-auto flex h-5 w-5 items-center justify-center rounded-full bg-amber-100 text-amber-700 dark:bg-amber-950 dark:text-amber-400" title={v}>
              <AlertTriangle className="h-3.5 w-3.5 fill-amber-500 text-amber-100" />
            </div>
          );
        },
      },
    ],
  },
  {
    id: "g-action",
    header: "THAO TÁC",
    columns: [
      {
        id: "editAction",
        meta: { headerTitle: "Chỉnh sửa" },
        header: "Chỉnh sửa",
        size: 100,
        enableSorting: false,
        enableColumnFilter: false,
        cell: ({ row }) => <EditMenu row={row.original} />,
      },
    ],
  },
];

/** ISO yyyy-mm-dd của dòng (từ các ô Năm / Tháng / Ngày). */
const isoOf = (r: R) => `${cellOf(r, "year")}-${cellOf(r, "month").padStart(2, "0")}-${cellOf(r, "day").padStart(2, "0")}`;

/**
 * Nút bút «Chỉnh sửa» — mở màn Nhập liệu của bên cần sửa (tab mới), đã lọc sẵn đúng ngày + số xe của dòng. Màn này đọc thẳng
 * từ Nhập liệu nên sửa xong quay lại sẽ thấy dòng cập nhật (tự làm mới).
 */
/**
 * Nút «+ STTT» (như «+ KT» bên Đối chiếu Khai thác): dòng CHỈ CÓ Vận tải (đúng 1 chuyến) → tạo dòng Nhập liệu Sàng tuyển tiêu thụ
 * từ số liệu Vận tải (Chủng loại, Số xe, Số chuyến, Nơi nhận / Nơi dỡ, Ngày, Ca). Ghi thẳng vào Nhập liệu nên hai bên khớp ngay.
 */
function EditMenu({ row }: { row: R }) {
  const { user } = useAuth();
  const md = useMasterData();
  const qc = useQueryClient();
  const [adding, setAdding] = useState(false);
  const canAdd = cellOf(row, "status") === STATUS.ONLY_VT && !!cellOf(row, "vtTripId") && !!user?.permissions?.["entry-sang-tuyen"]?.c;
  const addSt = async () => {
    const trips = Number(cellOf(row, "vtTrips"));
    const shiftId = shiftIdOf((md.rawShifts ?? []) as { id: number; name: string }[], cellOf(row, "shift"));
    if (!window.confirm(`Tạo dòng Sàng tuyển tiêu thụ cho xe ${cellOf(row, "vehicleNo")} ngày ${isoOf(row).split("-").reverse().join("/")} ca ${cellOf(row, "shift")} (${trips} chuyến, ${cellOf(row, "vtCargo")}) theo số liệu Vận tải?`)) return;
    setAdding(true);
    try {
      await bulkCreate("sang-tuyen", [
        {
          reportDate: isoOf(row),
          shiftId,
          data: {
            entryType: "Nhập chuyển tải",
            cargoType: cellOf(row, "vtCargo"),
            vehicleNo: cellOf(row, "vehicleNo"),
            tripCount: trips,
            fromPoint: cellOf(row, "vtFrom"),
            toPoint: cellOf(row, "vtTo"),
          },
        },
      ]);
      toast.success("Đã bổ sung chuyến vào Nhập liệu Sàng tuyển tiêu thụ");
      void qc.invalidateQueries({ queryKey: [RECONCILIATION_QUERY_KEY] });
    } catch (err) {
      const e = err as { response?: { data?: { message?: string } }; message?: string };
      toast.error(`Bổ sung thất bại: ${e.response?.data?.message ?? e.message ?? "lỗi không rõ"}`);
    } finally {
      setAdding(false);
    }
  };
  const addBtn = canAdd ? (
    <Button
      type="button"
      size="sm"
      disabled={adding}
      onClick={() => void addSt()}
      className="h-7 gap-0.5 rounded-lg bg-emerald-600 px-2 text-xs font-semibold text-white hover:bg-emerald-700"
      title="Bổ sung chuyến Sàng tuyển tiêu thụ còn thiếu — ghi thẳng vào Nhập liệu Sàng tuyển tiêu thụ"
    >
      <Plus className="h-3.5 w-3.5" />
      STTT
    </Button>
  ) : null;
  return (
    <div className="flex items-center justify-center gap-1.5">
      {addBtn}
      <EditButtons row={row} />
    </div>
  );
}

function EditButtons({ row }: { row: R }) {
  const ctx = useContext(EditCtx);
  const qs = `?from=${isoOf(row)}&to=${isoOf(row)}&q=${encodeURIComponent(cellOf(row, "vehicleNo"))}`;
  const vtHref = useHref(`/nhap-lieu/van-tai${qs}`);
  const stHref = useHref(`/nhap-lieu/sang-tuyen-tieu-thu${qs}`);
  const open = (href: string) => window.open(href, "_blank", "noopener");
  const vtTripId = cellOf(row, "vtTripId");
  const notOwner = cellOf(row, "vtOwn") === "0";
  if (ctx?.edit?.rowId === row.id) {
    return (
      <div className="flex items-center justify-center gap-1.5">
        {/* 2026-12-23 (chủ dự án: "cột chỉnh sửa làm tương tự đối chiếu vận tải - khai thác"): Lưu chỉ icon + icon Đặt lại về dữ liệu gốc của dòng */}
        <Button type="button" size="sm" disabled={ctx.saving} onClick={() => void ctx.save()} title="Lưu" aria-label="Lưu" className="h-7 rounded-lg bg-blue-600 px-2 text-white hover:bg-blue-700">
          <Save className="h-3.5 w-3.5" />
        </Button>
        <Button
          type="button"
          size="sm"
          variant="ghost"
          disabled={ctx.saving || VT_EDIT_COLS.every((k) => (ctx.edit?.draft[k] ?? "") === (ctx.edit?.orig[k] ?? ""))}
          onClick={ctx.reset}
          title="Đặt lại về dữ liệu ban đầu của dòng"
          aria-label="Đặt lại về dữ liệu ban đầu"
          className="h-7 rounded-lg px-2 text-gray-500 hover:bg-gray-100 hover:text-gray-700 disabled:opacity-40"
        >
          <RotateCcw className="h-3.5 w-3.5" />
        </Button>
        <Button type="button" size="sm" variant="ghost" disabled={ctx.saving} onClick={ctx.cancel} title="Hủy thay đổi" className="h-7 rounded-lg px-2 text-gray-500 hover:bg-gray-100 hover:text-gray-700">
          <X className="h-3.5 w-3.5" />
        </Button>
      </div>
    );
  }
  // Ai nhập mới được sửa, admin sửa chung (2026-12-19): người khác chỉ thấy bút khóa (máy chủ cũng chặn)
  if (vtTripId && ctx && notOwner) {
    return (
      <Button type="button" size="sm" variant="outline" disabled title="Chỉ người nhập chuyến Vận tải này (hoặc admin) mới được sửa" className="mx-auto flex h-7 rounded-lg px-2 opacity-50">
        <Pencil className="h-3.5 w-3.5" />
      </Button>
    );
  }
  // dòng có đúng MỘT chuyến Vận tải: bấm bút = sửa ngay tại ô (ghi thẳng vào chuyến gốc → mọi màn Đối chiếu / Nhập liệu cùng đổi)
  if (vtTripId && ctx) {
    return (
      <Button
        type="button"
        size="sm"
        variant="outline"
        onClick={() => ctx.start(row)}
        title="Sửa số liệu Vận tải của dòng này — lưu xong ghi vào chuyến gốc, các màn Đối chiếu cùng cập nhật"
        className="mx-auto flex h-7 rounded-lg border-amber-400 px-2 text-amber-700 hover:bg-amber-50 dark:text-amber-300 dark:hover:bg-amber-950/40"
      >
        <Pencil className="h-3.5 w-3.5" />
      </Button>
    );
  }
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button type="button" size="sm" variant="outline" title="Dòng gồm nhiều bản ghi hoặc không có chuyến Vận tải — sửa ở Nhập liệu" className="mx-auto flex h-7 rounded-lg border-amber-400 px-2 text-amber-700 hover:bg-amber-50 dark:text-amber-300 dark:hover:bg-amber-950/40">
          <Pencil className="h-3.5 w-3.5" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        <DropdownMenuItem onSelect={() => open(vtHref)} className="cursor-pointer whitespace-nowrap text-sm font-medium">
          Sửa bên Vận tải
        </DropdownMenuItem>
        <DropdownMenuItem onSelect={() => open(stHref)} className="cursor-pointer whitespace-nowrap text-sm font-medium">
          Sửa bên Sàng tuyển tiêu thụ
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

/** 3 thẻ như Đối chiếu Khai thác: Tất cả / Số liệu khớp / Số liệu chưa khớp (= lệch + chỉ có một bên). */
const NOT_MATCH = [STATUS.DIFF, STATUS.ONLY_VT, STATUS.ONLY_ST] as string[];
/** dòng CÓ chuyến Vận tải / CÓ chuyến Sàng tuyển (ô số nhanh «Báo chuyến …» bấm vào = lọc các dòng đó). */
const HAS_VT = [STATUS.MATCH, STATUS.DIFF, STATUS.ONLY_VT] as string[];
const HAS_ST = [STATUS.MATCH, STATUS.DIFF, STATUS.ONLY_ST] as string[];
const cardColors = (tone: "slate" | "teal" | "amber") => ({
  slate: {
    active: "bg-slate-100/90 dark:bg-slate-800/80 border-slate-500 ring-2 ring-slate-500/40 shadow-md scale-[1.01]",
    iconBg: "bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300",
    label: "text-slate-800 dark:text-slate-200",
    value: "text-slate-900 dark:text-slate-100",
    hover: "hover:border-slate-400 hover:shadow-md",
  },
  teal: {
    active: "bg-teal-50/90 dark:bg-teal-950/70 border-teal-600 ring-2 ring-teal-600/40 shadow-md scale-[1.01]",
    iconBg: "bg-teal-100 dark:bg-teal-900/60 text-teal-600 dark:text-teal-400",
    label: "text-teal-900 dark:text-teal-300",
    value: "text-teal-700 dark:text-teal-300",
    hover: "hover:border-teal-400 hover:shadow-md",
  },
  amber: {
    active: "bg-amber-50/90 dark:bg-amber-950/70 border-amber-600 ring-2 ring-amber-600/40 shadow-md scale-[1.01]",
    iconBg: "bg-amber-100 dark:bg-amber-900/60 text-amber-600 dark:text-amber-400",
    label: "text-amber-900 dark:text-amber-300",
    value: "text-amber-600 dark:text-amber-400",
    hover: "hover:border-amber-400 hover:shadow-md",
  },
}[tone]);

export default function SangTuyenReconciliationPage() {
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");
  const [keyword, setKeyword] = useState("");
  const debounced = useDebouncedValue(keyword);
  const range = useMemo(() => fullRange(startDate, endDate), [startDate, endDate]);
  const base = useMemo<GridBase>(() => ({ fromDate: range.from, toDate: range.to, q: debounced }), [range.from, range.to, debounced]);

  // Ca / Số xe: ô chọn nhiều như Đối chiếu Vận tải ↔ Khai thác → gửi máy chủ như bộ lọc cột Ca / Số xe
  const [selectedShifts, setSelectedShifts] = useState<string[]>([]);
  const [selectedVehicles, setSelectedVehicles] = useState<string[]>([]);
  const shiftAnchorRef = useComboboxAnchor();
  const vehicleAnchorRef = useComboboxAnchor();
  const fixedFilters = useMemo(
    () => ({ ...(selectedShifts.length ? { shift: selectedShifts } : {}), ...(selectedVehicles.length ? { vehicleNo: selectedVehicles } : {}) }),
    [selectedShifts, selectedVehicles],
  );
  const useOptionsOf = (column: string) =>
    useQuery({
      queryKey: ["transportReports", "sangTuyenOptions", column, base.fromDate, base.toDate],
      queryFn: async () => ((await api.post("/reconciliation/sang-tuyen/values", { ...base, q: undefined, filters: {}, page: 0, size: 15, column })).data?.data?.values as string[] | undefined) ?? [],
      staleTime: 60_000,
    }).data ?? [];
  const availableShifts = useOptionsOf("shift");
  const availableVehicles = useOptionsOf("vehicleNo");

  // khoá bắt đầu "transportReports" → tín hiệu realtime khi Vận tải/Khai thác sửa dữ liệu làm mới bảng này
  const grid = useServerGrid<unknown>({
    url: "/reconciliation/sang-tuyen/grid",
    valuesUrl: "/reconciliation/sang-tuyen/values",
    queryKey: ["transportReports", "sangTuyenCompare"],
    base,
    fixedFilters,
  });
  useLiveQueryInvalidation([["transportReports"]]);

  const data = grid.data as CompareGrid | undefined;
  const rows = data?.rows ?? [];
  const counts = data?.counts;
  const server = grid.server;
  const statusSel = (server.columnFilters.find((f) => f.id === "status")?.value as string[] | undefined) ?? [];
  const sameSet = (a: string[], b: string[]) => a.length === b.length && a.every((x) => b.includes(x));
  const activeCard: "all" | "matched" | "mismatch" | "vt" | "st" | "" =
    statusSel.length === 0 ? "all" : sameSet(statusSel, [STATUS.MATCH]) ? "matched" : sameSet(statusSel, NOT_MATCH) ? "mismatch" : sameSet(statusSel, HAS_VT) ? "vt" : sameSet(statusSel, HAS_ST) ? "st" : "";

  const setStatusFilter = (value?: string[]) =>
    server.setColumnFilters((prev) => [...prev.filter((f) => f.id !== "status"), ...(value ? [{ id: "status", value }] : [])]);

  // như bảng Đối chiếu Khai thác: kéo mép đổi độ rộng (co tới 40px), ẩn/hiện cột nhớ theo máy, kéo tiêu đề đổi chỗ cột CÙNG NHÓM (lưu theo tài khoản)
  const layout = useTanstackLayout("sang-tuyen-compare", { minWidth: 40 });
  const [columnVisibility, setColumnVisibility] = usePersistentColumnVisibility("tk.sangtuyen.columns.v1");
  const colOrder = useFlatColumnOrder("sang-tuyen-columns", true, 2); // 2: đổi thứ tự mặc định — ĐVQL xe / ĐVQL máy xuống cuối nhóm Thông tin chung
  const leafInfo = useMemo(() => {
    const out: { id: string; group: string | null }[] = [];
    const walk = (defs: ColumnDef<R>[], group: string | null) => {
      for (const d of defs) {
        const id = String(d.id ?? "");
        if ("columns" in d && d.columns) walk(d.columns as ColumnDef<R>[], id);
        else out.push({ id, group });
      }
    };
    walk(COLUMNS, null);
    return out;
  }, []);
  const columnOrder = useMemo(() => applyColumnOrder(leafInfo.map((l) => l.id), colOrder.saved), [leafInfo, colOrder.saved]);
  const groupOf = useMemo(() => new Map(leafInfo.map((l) => [l.id, l.group])), [leafInfo]);
  const canDragCol = (id: string) => !!groupOf.get(id) && id !== "select" && id !== "stt";
  const canDropCol = (from: string, to: string) => canDragCol(from) && canDragCol(to) && groupOf.get(from) === groupOf.get(to);

  const table = useReactTable({
    data: rows,
    columns: COLUMNS,
    state: { columnSizing: layout.columnSizing, columnVisibility, columnOrder, sorting: server.sorting, columnFilters: server.columnFilters, pagination: server.pagination },
    onColumnVisibilityChange: setColumnVisibility,
    onSortingChange: server.setSorting,
    onColumnFiltersChange: server.setColumnFilters,
    ...serverTableOptions(server),
    onColumnSizingChange: layout.setColumnSizing,
    enableColumnResizing: true,
    columnResizeMode: "onChange",
    getCoreRowModel: getCoreRowModel(),
    defaultColumn: { filterFn: displayTextFilter },
    getRowId: (row) => row.id,
  });

  const pageRows = table.getRowModel().rows;
  const pageSpans = computeCommonSpans(
    pageRows.map((r) => r.original),
    (r) => ["year", "month", "day", "shift", "vehicleNo"].map((k) => cellOf(r, k)).join("|"),
    (r, colId) => cellOf(r, colId),
    ["year", "month", "day", "shift", "vehicleNo", "vehicleUnit", "excavator", "excavatorUnit"], // Máy xúc cùng giá trị trong cả nhóm (chỉ hiển thị) → gộp ô như Số xe
  );

  const total = server.total;
  const { pageIndex, pageSize } = server.pagination;
  // ── Sửa tại chỗ phía Vận tải ──────────────────────────────────────────────────────────────────────────────
  const md = useMasterData();
  const qc = useQueryClient();
  const [edit, setEdit] = useState<EditState | null>(null);
  const [saving, setSaving] = useState(false);
  type Cat = { id: number | string; name: string; code?: string };
  const lists = {
    vtCargo: md.rawCargoTypes as unknown as Cat[] | undefined,
    vtFrom: md.rawReceivingPoints as unknown as Cat[] | undefined,
    vtTo: md.rawUnloadingPoints as unknown as Cat[] | undefined,
  };
  const editCtx = {
    edit,
    saving,
    setDraft: (k: string, v: string) => setEdit((e) => (e ? { ...e, draft: { ...e.draft, [k]: v } } : e)),
    start: (r: R) => {
      const orig = Object.fromEntries(VT_EDIT_COLS.map((k) => [k, cellOf(r, k)]));
      setEdit({ rowId: r.id, tripId: Number(cellOf(r, "vtTripId")), orig, draft: { ...orig } });
    },
    cancel: () => setEdit(null),
    reset: () => setEdit((e) => (e ? { ...e, draft: { ...e.orig } } : e)),
    save: async () => {
      if (!edit) return;
      const item: Record<string, unknown> = { transportReportTripId: edit.tripId };
      let changed = false;
      const idOf = (key: "vtCargo" | "vtFrom" | "vtTo", label: string): number => {
        const hit = resolveCatalog(lists[key], edit.draft[key]);
        if (!hit) throw new Error(`Không tìm thấy ${label} "${edit.draft[key]}" trong danh mục`);
        return Number(hit.id);
      };
      try {
        for (const k of VT_EDIT_COLS) {
          if ((edit.draft[k] ?? "").trim() === (edit.orig[k] ?? "").trim()) continue;
          changed = true;
          if (k === "vtCargo") item.cargoTypeId = idOf("vtCargo", "Chủng loại hàng");
          else if (k === "vtFrom") item.receivingPointId = idOf("vtFrom", "Nơi nhận tải");
          else if (k === "vtTo") item.unloadingPointId = idOf("vtTo", "Nơi dỡ tải");
          else if (k === "vtTrips") {
            const n = Number((edit.draft.vtTrips ?? "").trim());
            if (!Number.isInteger(n) || n <= 0) throw new Error("Số chuyến phải là số nguyên dương");
            item.tripCount = n;
          }
        }
      } catch (e) {
        toast.error((e as Error).message);
        return;
      }
      if (!changed) {
        toast.info("Không có thay đổi dữ liệu cần lưu!");
        setEdit(null);
        return;
      }
      setSaving(true);
      try {
        await reconciliationService.updateTripsBulk([item as never], { ownerOnly: true });
        toast.success("Đã cập nhật chuyến Vận tải — các màn Đối chiếu và Nhập liệu cùng đổi.");
        setEdit(null);
        void qc.invalidateQueries({ queryKey: ["transportReports"] });
        void qc.invalidateQueries({ queryKey: [RECONCILIATION_QUERY_KEY] });
      } catch (err) {
        const msg = (err as { response?: { data?: { message?: string } }; message?: string }).response?.data?.message ?? (err as Error).message ?? "Lỗi khi lưu chuyến";
        toast.error(`Cập nhật thất bại: ${msg}`);
      } finally {
        setSaving(false);
      }
    },
  };
  const catOptions = (key: keyof typeof lists) => (lists[key] ?? []).map((c) => c.code || c.name).filter(Boolean);

  const selectedIds = useSelectedIds(selection);
  const [exporting, setExporting] = useState(false);
  const exportRef = useRef(false);

  /** Tải xuống (Excel): dòng đang tick hoặc TẤT CẢ dòng khớp bộ lọc (duyệt từng trang 500, tối đa 50.000), đúng cột đang hiện / thứ tự bảng. */
  const download = async (all: boolean) => {
    if (exportRef.current) return;
    const want = new Set(selectedIds);
    if (!all && want.size === 0) {
      toast.info("Chưa tick dòng nào — chọn dòng hoặc dùng «Tải xuống (Tất cả)».");
      return;
    }
    exportRef.current = true;
    setExporting(true);
    try {
      const leaves = table.getVisibleLeafColumns().filter((c) => c.id !== "select" && c.id !== "stt");
      const label = (c: (typeof leaves)[number]) => {
        const t = (c.columnDef.meta as { headerTitle?: string } | undefined)?.headerTitle ?? (typeof c.columnDef.header === "string" ? c.columnDef.header : c.id);
        const g = c.parent?.columnDef.header;
        return typeof g === "string" && c.parent?.id !== "g-common" ? `${g} - ${t}` : t;
      };
      const picked: GridRowOut[] = [];
      for (let page = 0; picked.length < 50000; page++) {
        const req: GridRequest = { ...grid.req, page, size: SERVER_MAX_PAGE_SIZE };
        const g = (await api.post("/reconciliation/sang-tuyen/grid", req)).data?.data as GridPage<unknown> | undefined;
        if (!g?.rows?.length) break;
        for (const r of g.rows) if (all || want.has(r.id)) picked.push(r);
        if (g.rows.length < SERVER_MAX_PAGE_SIZE || (page + 1) * SERVER_MAX_PAGE_SIZE >= (g.total ?? 0)) break;
      }
      if (!picked.length) {
        toast.info("Không có dòng nào để tải.");
        return;
      }
      const d = new Date();
      const stamp = `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, "0")}${String(d.getDate()).padStart(2, "0")}`;
      await downloadPlainWorkbook(`Doi_chieu_Van_tai_Sang_tuyen_${stamp}`, [
        {
          name: "Đối chiếu",
          headers: leaves.map(label),
          rows: picked.map((r) => leaves.map((c) => cellOf(r, c.id))),
          widths: leaves.map((c) => Math.max(10, Math.round(c.getSize() / 7))),
        },
      ]);
    } catch {
      toast.error("Không tải xuống được.");
    } finally {
      exportRef.current = false;
      setExporting(false);
    }
  };

  return (
    <EditCtx.Provider value={editCtx}>
    <div className="p-6 space-y-4 bg-slate-50/50 dark:bg-gray-950 min-h-screen">
      {(Object.keys(lists) as (keyof typeof lists)[]).map((k) => (
        <datalist key={k} id={`dl-${k}`}>
          {catOptions(k).map((o) => (
            <option key={o} value={o} />
          ))}
        </datalist>
      ))}
      <div className="space-y-3">
        <h1 className="text-xl font-bold text-[#1e293b] dark:text-gray-100 tracking-tight">ĐỐI CHIẾU VẬN TẢI ↔ SÀNG TUYỂN TIÊU THỤ</h1>
        <ReconciliationTabs />
        <p className="text-xs text-gray-500">
          Ghép theo Ngày + Ca + Số xe, so Máy xúc · Chủng loại hàng · Số chuyến · Nơi nhận tải · Nơi dỡ tải (Số chuyến cộng gộp theo xe). Ô lệch tô vàng.
          Chỉ xem — sửa dữ liệu ở Nhập liệu Vận tải / Sàng tuyển; bảng tự cập nhật.
        </p>
      </div>

      <div className="bg-white dark:bg-gray-900 p-4 rounded-xl border border-gray-200 dark:border-gray-800 shadow-sm">
        <div className="flex flex-wrap items-end gap-3 text-xs">
          <div className="flex flex-col gap-1">
            <span className="font-medium text-gray-600 dark:text-gray-400">Thời gian bắt đầu</span>
            <DatePickerString value={startDate} onChange={setStartDate} className="w-36" placeholder="(Tất cả)" allowClear />
          </div>
          <span className="pb-2 text-gray-400 font-bold">-</span>
          <div className="flex flex-col gap-1">
            <span className="font-medium text-gray-600 dark:text-gray-400">Thời gian kết thúc</span>
            <DatePickerString value={endDate} onChange={setEndDate} className="w-36" placeholder="(Tất cả)" allowClear />
          </div>
          <div className="flex flex-col gap-1 min-w-52.5 max-w-85">
            <span className="font-medium text-gray-600 dark:text-gray-400">Ca</span>
            <Combobox items={availableShifts} itemToStringLabel={(v: string) => `Ca ${v}`} multiple value={selectedShifts} onValueChange={setSelectedShifts}>
              <ComboboxChips ref={shiftAnchorRef} className="min-h-9 bg-white dark:bg-gray-900 border-gray-200 dark:border-gray-800 text-xs py-1">
                <ComboboxValue placeholder="Tất cả ca">
                  {selectedShifts.map((item) => (
                    <ComboboxChip key={item} className="text-xs py-0.5">
                      Ca {item}
                    </ComboboxChip>
                  ))}
                </ComboboxValue>
                <ComboboxChipsInput placeholder={selectedShifts.length === 0 ? "Chọn ca..." : ""} className="text-xs" />
              </ComboboxChips>
              <ComboboxContent anchor={shiftAnchorRef} sideOffset={4} align="start">
                <ComboboxEmpty className="text-xs py-2 text-gray-400">Không tìm thấy ca</ComboboxEmpty>
                <ComboboxList>
                  {(item: string) => (
                    <ComboboxItem key={item} value={item} className="text-xs py-1.5">
                      Ca {item}
                    </ComboboxItem>
                  )}
                </ComboboxList>
              </ComboboxContent>
            </Combobox>
          </div>
          <div className="flex flex-col gap-1 min-w-52.5 max-w-85">
            <span className="font-medium text-gray-600 dark:text-gray-400">Số xe</span>
            <Combobox items={availableVehicles} multiple value={selectedVehicles} onValueChange={setSelectedVehicles}>
              <ComboboxChips ref={vehicleAnchorRef} className="min-h-9 bg-white dark:bg-gray-900 border-gray-200 dark:border-gray-800 text-xs py-1">
                <ComboboxValue placeholder="Tất cả xe">
                  {selectedVehicles.map((item) => (
                    <ComboboxChip key={item} className="text-xs py-0.5">
                      {item}
                    </ComboboxChip>
                  ))}
                </ComboboxValue>
                <ComboboxChipsInput placeholder={selectedVehicles.length === 0 ? "Chọn số xe..." : ""} className="text-xs" />
              </ComboboxChips>
              <ComboboxContent anchor={vehicleAnchorRef} sideOffset={4} align="start">
                <ComboboxEmpty className="text-xs py-2 text-gray-400">Không tìm thấy xe</ComboboxEmpty>
                <ComboboxList>
                  {(item: string) => (
                    <ComboboxItem key={item} value={item} className="text-xs py-1.5">
                      {item}
                    </ComboboxItem>
                  )}
                </ComboboxList>
              </ComboboxContent>
            </Combobox>
          </div>
          <div className="flex flex-col gap-1 flex-1 min-w-45">
            <span className="font-medium text-gray-600 dark:text-gray-400">Tìm kiếm</span>
            <div className="relative">
              <Search className="w-3.5 h-3.5 absolute left-2.5 top-2.5 text-gray-400" />
              <Input value={keyword} onChange={(e) => setKeyword(e.target.value)} placeholder="Tìm kiếm" className="h-9 text-xs pl-8 bg-white dark:bg-gray-900" />
            </div>
          </div>
        </div>
      </div>

      {/* 3 thẻ như Đối chiếu Khai thác (bấm thẻ = lọc cột Kết quả) + 2 ô số nhanh Báo chuyến theo dữ liệu đang lọc */}
      <div className="grid grid-cols-1 sm:grid-cols-5 gap-3">
        <KpiCard
          config={{ key: "all", label: "TẤT CẢ", icon: Layers, value: counts?.all ?? 0, suffix: "dòng", colorClasses: cardColors("slate") }}
          isActive={activeCard === "all"}
          onClick={() => setStatusFilter(undefined)}
        />
        <KpiCard
          config={{
            key: "matched",
            label: "SỐ LIỆU KHỚP",
            icon: CheckCircle2,
            value: counts?.[STATUS.MATCH] ?? 0,
            suffix: `(${counts?.all ? Math.round(((counts[STATUS.MATCH] ?? 0) * 100) / counts.all) : 0}%)`,
            colorClasses: cardColors("teal"),
          }}
          isActive={activeCard === "matched"}
          onClick={() => setStatusFilter([STATUS.MATCH])}
        />
        <KpiCard
          config={{
            key: "mismatch",
            label: "SỐ LIỆU CHƯA KHỚP",
            icon: AlertTriangle,
            value: (counts?.all ?? 0) - (counts?.[STATUS.MATCH] ?? 0),
            suffix: `(${counts?.all ? Math.round((((counts.all ?? 0) - (counts[STATUS.MATCH] ?? 0)) * 100) / counts.all) : 0}%)`,
            colorClasses: cardColors("amber"),
          }}
          isActive={activeCard === "mismatch"}
          onClick={() => setStatusFilter(NOT_MATCH)}
        />
        <StatCard label="Báo chuyến Vận tải" value={counts?.tripsVt ?? 0} icon={Truck} tone="emerald" active={activeCard === "vt"} onClick={() => setStatusFilter(activeCard === "vt" ? undefined : HAS_VT)} />
        <StatCard label="Báo chuyến STTT" value={counts?.tripsSt ?? 0} icon={Layers} tone="violet" active={activeCard === "st"} onClick={() => setStatusFilter(activeCard === "st" ? undefined : HAS_ST)} />
      </div>

      <div className="space-y-3">
        <div className="flex items-center justify-between">
          <span className="text-xs font-semibold text-gray-500">
            Tổng số dòng: <strong className="text-gray-900 dark:text-gray-100">{total.toLocaleString("vi-VN")}</strong>
            {selectedIds.size > 0 && <span className="ml-3 text-blue-700">Đã chọn {selectedIds.size.toLocaleString("vi-VN")} dòng</span>}
          </span>
          <div className="flex items-center gap-2">
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button type="button" variant="outline" disabled={exporting} className="h-8 gap-1.5 border-gray-300 text-xs font-bold text-blue-700 hover:bg-blue-50">
                  <Download className="h-3.5 w-3.5" />
                  {exporting ? "Đang tải…" : "Tải xuống (Excel)"}
                  <ChevronDown className="h-3.5 w-3.5 opacity-70" />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                <DropdownMenuItem onSelect={() => void download(false)} className="cursor-pointer whitespace-nowrap text-sm font-medium">
                  Tải xuống (Danh sách đang chọn)
                </DropdownMenuItem>
                <DropdownMenuItem onSelect={() => void download(true)} className="cursor-pointer whitespace-nowrap text-sm font-medium">
                  Tải xuống (Tất cả)
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
            <ColumnOrderReset show={colOrder.isCustom} onReset={colOrder.reset} />
            {layout.button}
            <TanstackColumnToggle
              table={table}
              buttonClassName="inline-flex h-7 w-7 items-center justify-center rounded-md border border-blue-200 bg-white text-blue-700 hover:bg-blue-50 dark:bg-gray-900"
            />
          </div>
        </div>

        <div ref={layout.containerRef} className={`${layout.rowClass} border border-gray-200 dark:border-gray-800 rounded-xl overflow-x-auto dark:bg-gray-900 shadow-sm`}>
          <Table containerClassName="tks-recon" style={{ width: table.getTotalSize(), tableLayout: "fixed" }}>
            <colgroup>
              {table.getVisibleLeafColumns().map((c) => (
                <col key={c.id} style={{ width: c.getSize() }} />
              ))}
            </colgroup>
            {/* template như Đối chiếu Vận tải ↔ Khai thác: mỗi vùng một gam màu (tk-skin.css .tks-recon, data-zone) */}
            <TableHeader>
              {table.getHeaderGroups().map((headerGroup) => (
                <TableRow key={headerGroup.id} className="border-b border-gray-200 dark:border-gray-800 text-sm font-bold">
                  {headerGroup.headers.map((header) => {
                    const isLeaf = header.colSpan === 1 && !header.isPlaceholder && header.subHeaders.length === 0;
                    const colId = header.column.id;
                    const drag = isLeaf && canDragCol(colId);
                    return (
                      <TableHead
                        key={header.id}
                        colSpan={header.colSpan}
                        style={{ width: header.getSize(), minWidth: header.getSize(), position: "relative", paddingRight: isLeaf && header.column.getCanFilter() ? 28 : undefined }}
                        data-col={isLeaf ? colId : undefined}
                        data-zone={zoneOf(header.column.parent?.id ?? colId)}
                        className={`px-2 py-2.5 ${isLeaf ? "text-left" : "text-center"} border-r border-gray-200 dark:border-gray-700 last:border-r-0 font-bold whitespace-normal break-words leading-tight align-middle overflow-hidden ${drag ? colOrder.thClass(colId) : ""}`}
                        {...(drag ? colOrder.thProps(colId, columnOrder, canDropCol) : {})}
                      >
                        {header.isPlaceholder ? null : flexRender(header.column.columnDef.header, header.getContext())}
                        {isLeaf && layout.filterButton(header)}
                        {isLeaf ? layout.resizer(header) : layout.groupResizer(header)}
                      </TableHead>
                    );
                  })}
                </TableRow>
              ))}
            </TableHeader>
            <TableBody>
              {table.getRowModel().rows.length ? (
                table.getRowModel().rows.map((row, rowIdx) => (
                  <TableRow key={row.id} className="border-b border-gray-100 dark:border-gray-800 transition-colors">
                    {row.getVisibleCells().map((cell) => {
                      const dk = DIFF_KEY[cell.column.id];
                      const flagged = dk ? diffOf(row.original).has(dk) : false;
                      // gom nhóm Thông tin chung như Đối chiếu Khai thác: dòng liền nhau cùng Ngày + Ca + Số xe gộp một ô
                      const spanInfo = pageSpans[rowIdx];
                      const rowSpan = spanInfo?.spans[cell.column.id];
                      if (rowSpan === 0) return null;
                      const groupEnd = spanInfo && (spanInfo.groupEnd || (rowSpan && rowSpan > 1 && rowIdx + rowSpan - 1 < pageSpans.length && pageSpans[rowIdx + rowSpan - 1].groupEnd));
                      return (
                        <TableCell
                          key={cell.id}
                          data-zone={zoneOf(cell.column.parent?.id ?? cell.column.id)}
                          data-status={flagged ? "diff" : undefined}
                          data-col={cell.column.id}
                          rowSpan={rowSpan && rowSpan > 1 ? rowSpan : undefined}
                          className={`${["select", "status", "editAction"].includes(cell.column.id) ? "text-center" : "text-left"} px-2 py-2 overflow-hidden align-middle ${rowSpan && rowSpan > 1 ? "font-medium" : ""} ${groupEnd ? "!border-b-2 !border-b-[#9fb6d6]" : ""} ${flagged ? DIFF_CELL : ""}`}
                        >
                          {flexRender(cell.column.columnDef.cell, cell.getContext())}
                        </TableCell>
                      );
                    })}
                  </TableRow>
                ))
              ) : (
                <TableRow>
                  <TableCell colSpan={table.getVisibleLeafColumns().length} className="h-24 text-center text-xs text-gray-400">
                    {grid.query.isFetching ? "Đang tải…" : "Không có dòng nào phù hợp bộ lọc!"}
                  </TableCell>
                </TableRow>
              )}
            </TableBody>
          </Table>
        </div>

        <div className="flex flex-col sm:flex-row items-center justify-end gap-2 pt-1 text-xs text-gray-600 dark:text-gray-400">
          <RowsPerPage
            value={pageSize}
            onChange={(n) => table.setPageSize(n)}
            from={total ? pageIndex * pageSize + 1 : 0}
            to={Math.min((pageIndex + 1) * pageSize, total)}
            total={total}
            options={SERVER_ROW_OPTIONS}
          />
          <PageArrows
            canPrev={table.getCanPreviousPage()}
            canNext={table.getCanNextPage()}
            onPrev={() => table.previousPage()}
            onNext={() => table.nextPage()}
            onFirst={() => table.setPageIndex(0)}
            onLast={() => table.setPageIndex(Math.max(0, table.getPageCount() - 1))}
          />
        </div>
      </div>
    </div>
    </EditCtx.Provider>
  );
}
