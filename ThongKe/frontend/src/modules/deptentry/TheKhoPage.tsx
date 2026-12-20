import { useCallback, useEffect, useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Eye, FileText, Loader2 } from "lucide-react";
import { toast } from "sonner";
import type { ColumnDef } from "@tanstack/react-table";
import AppDataTable from "@/components/table/AppDataTable";
import { useConfirmDialog } from "@/components/ui/confirm-dialog";
import { EntryPageHeader } from "@/modules/dataentry/components/EntryPageHeader";
import type { EntryConfig } from "./entryConfigs";
import { deleteEntries, entriesBetween, recentEntries } from "./deptEntryService";
import { isoToDMY, type DeptEntry } from "./entryLogic";
import { TheKhoModal, type TheKhoSuggest } from "./TheKhoModal";
import { exportTheKho } from "./theKhoExcel";
import { blankCard, cardRowOf, loadCard, type Card, type CardRow } from "./theKho";

/**
 * Trang THẺ KHO THAN (Mẫu 25A-STTT-KT; 2026-12-17, bố cục dựng lại theo thẻ giấy 2026-12-20): danh sách các tờ thẻ theo Năm (mỗi tờ = một dòng đầu tờ `hdr`), tick → Chỉnh sửa / Xóa /
 * Tải xuống Excel, bấm mắt (hoặc Thêm mới / Chỉnh sửa) mở BIỂU gõ thẳng như file (TheKhoModal). Dòng nhập / xuất của tờ lấy theo mã tờ khi mở.
 */
const HDR = { hdr: ["1"] };
const distinct = (list: string[]) => [...new Set(list.map((s) => s.trim()).filter(Boolean))].sort((a, b) => a.localeCompare(b, "vi"));

export default function TheKhoPage({ config }: { config: EntryConfig }) {
  const qc = useQueryClient();
  const { confirm, ConfirmDialogComponent } = useConfirmDialog();
  const thisYear = new Date().getFullYear();
  const [year, setYear] = useState(0);
  const [picked, setPicked] = useState<CardRow[]>([]);
  const [modal, setModal] = useState<{ card: Card; existing: DeptEntry[]; nonce: number } | null>(null);
  const [busy, setBusy] = useState(false);

  // mở năm có tờ mới nhất (chưa có → năm nay)
  useEffect(() => {
    let alive = true;
    recentEntries(config.slug, HDR)
      .catch(() => [] as DeptEntry[])
      .then((list) => alive && setYear((y) => y || Number((list[0]?.reportDate ?? "").slice(0, 4)) || thisYear));
    return () => {
      alive = false;
    };
  }, [config.slug, thisYear]);

  const q = useQuery({
    queryKey: ["deptEntries", config.slug, "cards", year],
    queryFn: () => entriesBetween(config.slug, `${year}-01-01`, `${year}-12-31`, HDR),
    enabled: year > 0,
  });
  const rows = useMemo<CardRow[]>(
    () => (q.data ?? []).map(cardRowOf).filter((r) => r.id).sort((a, b) => (a.ngayLapIso === b.ngayLapIso ? Number(b.toSo) - Number(a.toSo) : a.ngayLapIso < b.ngayLapIso ? 1 : -1)),
    [q.data],
  );
  const years = [...new Set([thisYear - 3, thisYear - 2, thisYear - 1, thisYear, year || thisYear])].sort((a, b) => b - a);

  // gợi ý cho các ô thông tin: giá trị các tờ đã lập
  const suggest = useMemo<TheKhoSuggest>(
    () => ({
      donVi: distinct(rows.map((r) => r.donVi)),
      chungLoai: distinct(rows.map((r) => r.chungLoai)),
      dvt: distinct(["Tấn", ...rows.map((r) => r.dvt)]),
      khoThan: distinct(rows.map((r) => r.khoThan)),
      doTro: distinct(rows.map((r) => r.doTro)),
      nguoiLap: distinct(rows.map((r) => r.nguoiLap)),
    }),
    [rows],
  );

  const refresh = useCallback(() => {
    void qc.invalidateQueries({ queryKey: ["deptEntries", config.slug] });
  }, [qc, config.slug]);

  /** các bản ghi (đầu tờ + dòng) của một tờ */
  const entriesOf = (r: CardRow) => entriesBetween(config.slug, r.ngayLapIso, r.ngayLapIso, { card: [r.id] });

  const openNew = () => {
    // điền sẵn các thông tin ít đổi theo tờ gần nhất (đơn vị, đơn vị tính, người lập thẻ, kho than, chủng loại)
    const last = rows[0];
    const today = new Date();
    const iso = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, "0")}-${String(today.getDate()).padStart(2, "0")}`;
    const card = blankCard({
      ngayLap: isoToDMY(iso),
      ...(last?.donVi ? { donVi: last.donVi } : {}),
      ...(last ? { dvt: last.dvt || "Tấn", nguoiLap: last.nguoiLap, khoThan: last.khoThan, chungLoai: last.chungLoai } : {}),
    });
    setModal({ card, existing: [], nonce: Date.now() });
  };
  const openRow = async (r: CardRow) => {
    setBusy(true);
    try {
      const list = await entriesOf(r);
      const card = loadCard(list);
      if (!card) return void toast.warning("Tờ này không còn dữ liệu.");
      setModal({ card, existing: list, nonce: Date.now() });
    } catch (err) {
      toast.error(`Không tải được tờ thẻ: ${err instanceof Error ? err.message : "lỗi máy chủ"}`);
    } finally {
      setBusy(false);
    }
  };
  const onEdit = () => {
    if (!picked.length) return void toast.warning("Vui lòng tick tờ thẻ cần chỉnh sửa!");
    if (picked.length > 1) toast.info(`Đang chọn ${picked.length} tờ — mở tờ đầu tiên trước.`);
    void openRow(picked[0]);
  };
  const onDelete = async () => {
    if (!picked.length) return void toast.warning("Vui lòng tick ít nhất 1 tờ để xóa!");
    const ok = await confirm({
      title: `Xác nhận xóa ${config.name}`,
      description: `Xóa ${picked.length} tờ thẻ kho (mọi dòng nhập / xuất của các tờ này)? Hành động này không thể hoàn tác trên CSDL.`,
      confirmText: "Xóa bản ghi",
      cancelText: "Hủy bỏ",
      variant: "destructive",
    });
    if (!ok) return;
    const tid = toast.loading("Đang xóa…");
    try {
      const ids = (await Promise.all(picked.map(entriesOf))).flat().map((e) => e.id);
      await deleteEntries(config.slug, ids);
      toast.success(`Đã xóa ${picked.length} tờ (${ids.length} bản ghi).`, { id: tid });
      setPicked([]);
      refresh();
    } catch (err) {
      toast.error(`Xóa thất bại: ${(err as { response?: { data?: { message?: string } } }).response?.data?.message ?? (err instanceof Error ? err.message : "lỗi máy chủ")}`, { id: tid });
    }
  };
  const onExport = async (all = false) => {
    const list = all ? rows : picked; // Tất cả = mọi tờ của năm đang xem (2026-12-19)
    if (!list.length) return void toast.warning(all ? "Năm này chưa có tờ thẻ nào." : "Tick tờ thẻ cần tải xuống (mỗi tờ một sheet), hoặc chọn \"Tải xuống (Tất cả)\".");
    setBusy(true);
    try {
      const cards = (await Promise.all(list.map(async (r) => loadCard(await entriesOf(r))))).filter((c): c is Card => !!c);
      await exportTheKho(cards, `${config.filePrefix}_${year}.xlsx`);
    } catch (err) {
      toast.error(`Không tải xuống được: ${err instanceof Error ? err.message : "lỗi"}`);
    } finally {
      setBusy(false);
    }
  };

  const cols = useMemo<ColumnDef<CardRow, unknown>[]>(
    () => [
      {
        id: "select",
        size: 40,
        enableSorting: false,
        enableColumnFilter: false,
        header: ({ table }) => (
          <input
            type="checkbox"
            aria-label="Chọn tất cả"
            className="h-4 w-4 cursor-pointer accent-blue-600"
            checked={table.getIsAllPageRowsSelected()}
            ref={(el) => {
              if (el) el.indeterminate = table.getIsSomePageRowsSelected();
            }}
            onChange={(e) => table.toggleAllPageRowsSelected(e.currentTarget.checked)}
          />
        ),
        cell: ({ row }) => <input type="checkbox" aria-label="Chọn tờ" className="h-4 w-4 cursor-pointer accent-blue-600" checked={row.getIsSelected()} onChange={(e) => row.toggleSelected(e.currentTarget.checked)} />,
      },
      { id: "stt", header: "STT", size: 56, enableSorting: false, enableColumnFilter: false, cell: ({ row, table }) => table.getPrePaginationRowModel().rows.findIndex((r) => r.id === row.id) + 1 },
      { id: "ngayLap", accessorKey: "ngayLap", header: "Ngày lập thẻ", sortingFn: (a, b) => (a.original.ngayLapIso < b.original.ngayLapIso ? -1 : 1) },
      { id: "toSo", accessorKey: "toSo", header: "Tờ số", sortingFn: (a, b) => Number(a.original.toSo) - Number(b.original.toSo) },
      { id: "tenBan", accessorKey: "tenBan", header: "Phiên bản" },
      { id: "khoThan", accessorKey: "khoThan", header: "Kho than" },
      { id: "chungLoai", accessorKey: "chungLoai", header: "Chủng loại" },
      { id: "dvt", accessorKey: "dvt", header: "Đơn vị tính" },
      { id: "doTro", accessorKey: "doTro", header: "Độ tro (AK)" },
      { id: "soDong", accessorKey: "soDong", header: "Số dòng", sortingFn: (a, b) => Number(a.original.soDong) - Number(b.original.soDong) },
      { id: "tongNhap", accessorKey: "tongNhap", header: "Tổng nhập" },
      { id: "tongXuat", accessorKey: "tongXuat", header: "Tổng xuất" },
      { id: "tonCuoi", accessorKey: "tonCuoi", header: "Tồn cuối" },
      { id: "nguoiLap", accessorKey: "nguoiLap", header: "Người lập thẻ" },
      {
        id: "view",
        size: 48,
        header: "Xem",
        enableSorting: false,
        enableColumnFilter: false,
        cell: ({ row }) => (
          <button type="button" className="mx-auto flex h-7 w-7 items-center justify-center rounded text-blue-600 hover:bg-blue-50 dark:hover:bg-blue-950/40" onClick={() => void openRow(row.original)} title="Mở tờ thẻ" aria-label="Mở tờ thẻ">
            <Eye className="h-4 w-4" />
          </button>
        ),
      },
    ],
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [config.slug],
  );

  return (
    <div className="p-6 space-y-4 bg-slate-50/50 dark:bg-gray-950 min-h-screen">
      <EntryPageHeader
        title={config.title}
        icon={<FileText className="w-7 h-7" />}
        onExport={() => void onExport(false)}
        onExportAll={() => void onExport(true)}
        hideUpload
        onAddNew={openNew}
        onEdit={onEdit}
        onDelete={() => void onDelete()}
        selectedCount={picked.length}
        isExporting={busy}
      />
      <div className="bg-white dark:bg-gray-900 rounded-xl border border-gray-200 dark:border-gray-800 shadow-sm p-4 space-y-3">
        <div className="flex flex-wrap items-center gap-3 text-sm">
          <span className="text-xs font-bold text-blue-700 dark:text-blue-400 tracking-widest uppercase">Danh sách thẻ kho ({rows.length})</span>
          <label className="flex items-center gap-2 font-semibold">
            Năm
            <select className="h-8 rounded border border-gray-300 dark:border-gray-700 bg-white dark:bg-gray-900 px-2" value={year || thisYear} onChange={(e) => setYear(Number(e.target.value))}>
              {years.map((v) => (
                <option key={v} value={v}>
                  {v}
                </option>
              ))}
            </select>
          </label>
          {(q.isFetching || busy) && <Loader2 className="w-4 h-4 animate-spin text-gray-400" />}
          <span className="text-xs text-gray-500">Thêm mới để lập tờ; tick tờ rồi bấm Chỉnh sửa / Xóa / Tải xuống, hoặc bấm mắt để mở tờ.</span>
        </div>
        <AppDataTable data={rows} columns={cols} loading={q.isLoading} getRowId={(r) => r.id} onSelectionChange={setPicked} showToolbar={false} showColumnFilters sortableHeaders gridLines compact defaultPageSize={10} />
      </div>
      {ConfirmDialogComponent}
      {modal && (
        <TheKhoModal
          key={modal.nonce}
          slug={config.slug}
          initial={modal.card}
          existing={modal.existing}
          suggest={suggest}
          onClose={() => setModal(null)}
          onSaved={refresh}
        />
      )}
    </div>
  );
}
