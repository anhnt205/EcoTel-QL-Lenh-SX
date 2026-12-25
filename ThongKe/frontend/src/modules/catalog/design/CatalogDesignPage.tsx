import { Link } from "react-router-dom";
import { compareVi, compareViNumeric } from "@/lib/collator";
import RowsPerPage, { PageArrows, ROW_OPTIONS } from "@/components/table/RowsPerPage";
import React, { useEffect, useMemo, useRef, useState } from "react";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { toast } from "sonner";
import "@/styles/catalog-design.css";
import { useEmbedAutoHeight } from "@/hooks/useEmbedAutoHeight";
import { requestDeviceHours } from "@/lib/embed";
import { createCatalogService } from "../catalogService";
import { EMPTY_TEMPLATE_MSG, downloadCatalogExcel, importCatalogRows, importSummary, loadCatalogRefs, parseCatalogExcel } from "../catalogExcel";
import { catalogBreadcrumbTrail } from "../catalogGroups";
import type { CatalogConfig } from "../types";
import { CatalogDesignModal, DesignConfirmDelete } from "./CatalogDesignModal";
import DIcon from "./DIcon";
import ExcelFilterPopup, { distinctSorted } from "@/components/table/ExcelFilterPopup";
import { ColResizer, ColumnToggleButton, TableLayoutButton, useTableLayout } from "./tableLayout";
import { DraftButton, useDraftResume } from "@/lib/useDraft";

type Rec = Record<string, unknown> & { id?: number };

/** Thao tác của một dòng (ổn định — gọi bản mới nhất qua ref ở trang). */
interface RowActions {
  toggle: (id: number) => void;
  edit: (r: Rec) => void;
  copy: (r: Rec) => void;
  remove: (r: Rec) => void;
}

/**
 * Một dòng bảng danh mục, GHI NHỚ (2026-12-08, chủ dự án: "200 dòng ấn chọn tất cả là treo … rà soát tất cả các trang có bảng").
 * Vẽ lại chỉ khi dữ liệu dòng, STT, trạng thái chọn hoặc bộ cột đổi — tick một dòng không vẽ lại cả trang 200 dòng.
 */
const DesignRow = React.memo(function DesignRow({
  r,
  stt,
  checked,
  shownCols,
  canCreate,
  canDelete,
  extraRowActions,
  actions,
  textOf,
  link,
}: {
  r: Rec;
  link?: CatalogConfig["rowLink"];
  stt: number;
  checked: boolean;
  shownCols: { key: string; checkbox?: boolean }[];
  canCreate: boolean;
  canDelete: boolean;
  extraRowActions?: (row: Rec) => React.ReactNode;
  actions: RowActions;
  textOf: (r: Rec, key: string) => string;
}) {
  const id = Number(r.id);
  return (
    <tr className={checked ? "checked" : undefined}>
      <td className="center">
        <input className="checkbox" type="checkbox" aria-label="Chọn dòng" checked={checked} onChange={() => actions.toggle(id)} />
      </td>
      <td className="center">{stt}</td>
      {shownCols.map((c, ci) => {
        const text = textOf(r, c.key);
        return (
          <td key={c.key} className={ci === 0 ? "code" : undefined} title={text}>
            {c.checkbox && text ? (
              <DIcon name="check" style={{ color: "#12a26d", width: 18, height: 18 }} />
            ) : link?.key === c.key ? (
              <Link to={link.to(r)} className="font-semibold text-blue-700 hover:underline">{text}</Link>
            ) : (
              text
            )}
          </td>
        );
      })}
      <td className="actions-cell">
        <div className="row-actions">
          <button className="row-action edit" title="Chỉnh sửa" onClick={() => actions.edit(r)}>
            <DIcon name="edit" />
          </button>
          {extraRowActions?.(r)}
          {canCreate && (
            <button className="row-action copy" title="Sao chép" onClick={() => actions.copy(r)}>
              <DIcon name="copy" />
            </button>
          )}
          {canDelete && (
            <button className="row-action delete" title="Xóa" onClick={() => actions.remove(r)}>
              <DIcon name="trash" />
            </button>
          )}
        </div>
      </td>
    </tr>
  );
});

/** Danh mục nhỏ: tải một lần (tối đa 2000 dòng) rồi lọc/sắp xếp/phân trang ở trình duyệt. */
const FETCH_ALL_SIZE = 2000;
// dùng chung danh sách số dòng (2026-12-05: thêm 200, 500, 1000)
const PAGE_SIZES = ROW_OPTIONS;

const widthPx = (w?: string): number | undefined => {
  const m = /\[(\d+)px\]/.exec(w ?? "");
  return m ? Number(m[1]) : undefined;
};

type ModalState =
  | null
  | { type: "add" }
  | { type: "edit"; records: Rec[] }
  | { type: "copy"; records: Rec[] }
  | { type: "delete"; ids: number[]; label?: string };

/**
 * Trang danh mục THEO THIẾT KẾ (file "quan_ly_chung_loai_hang_than_cao_son.html", chủ dự án giao 2026-11-09):
 * đường dẫn, thẻ trắng (tiêu đề + mô tả + Thêm mới/Chỉnh sửa/Xóa), thanh công cụ (tìm kiếm, lọc nhóm, tổng số, Excel,
 * làm mới), bảng tiêu đề xanh có sắp xếp, phân trang. Dùng chung cho mọi danh mục cấu hình bằng `CatalogConfig`.
 */
export function CatalogDesignPage({
  config,
  extraActions,
  extraRowActions,
}: {
  config: CatalogConfig;
  /** Nút phụ cạnh nhóm nút trên cùng — vd bộ dựng khoá của màn STD (Đất CN). */
  extraActions?: React.ReactNode;
  /** Nút phụ ở cột Thao tác của từng dòng (vd mở hồ sơ tài sản của máy). */
  extraRowActions?: (row: Rec) => React.ReactNode;
}) {
  const service = useMemo(() => createCatalogService<Rec>(config.basePath), [config.basePath]);
  const contentRef = useRef<HTMLDivElement>(null);
  useEmbedAutoHeight(contentRef, 40);

  // ── dữ liệu ──
  const [searchInput, setSearchInput] = useState("");
  const [search, setSearch] = useState("");
  useEffect(() => {
    const t = setTimeout(() => setSearch(searchInput.trim()), 300);
    return () => clearTimeout(t);
  }, [searchInput]);

  const { data, isLoading, refetch } = useQuery({
    // Tìm kiếm + lọc cột làm ở trình duyệt (trên đúng các cột đang hiển thị) nên không gửi keyword lên máy chủ.
    queryKey: [config.basePath, config.fixedValues],
    queryFn: () => service.getAll({ page: 0, size: FETCH_ALL_SIZE, sort: "id,ASC", ...(config.fixedValues ?? {}) }), // thứ tự đã nhập (muốn sắp xếp thì bấm ở tiêu đề cột)
    placeholderData: keepPreviousData,
  });
  // Giờ hoạt động lũy kế: số liệu chỉ có bên Điều phối, lấy theo mã thiết bị qua khung cha (ngoài chế độ nhúng: để trống)
  const { data: deviceHours } = useQuery({
    queryKey: ["device-hours-by-code"],
    queryFn: requestDeviceHours,
    enabled: !!config.deviceHoursByCode,
    staleTime: 60_000,
  });
  const baseRows: Rec[] = data?.content ?? [];
  const allRows: Rec[] = useMemo(
    () =>
      config.deviceHoursByCode || config.valueFallbacks
        ? baseRows.map((r) => {
            const out: Rec = { ...r };
            // cột trống thì lấy giá trị cột khác (vd Số xe trống => Biển số/mã)
            for (const [key, from] of Object.entries(config.valueFallbacks ?? {})) {
              if (out[key] == null || String(out[key]).trim() === "") out[key] = r[from];
            }
            if (config.deviceHoursByCode) {
              const h = deviceHours?.[String(r.code ?? "").trim()];
              out.cumulativeHours = h === undefined ? "" : String(h);
            }
            return out;
          })
        : baseRows,
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [data, deviceHours, config.deviceHoursByCode, config.valueFallbacks],
  );

  // ── cột ──
  const cols = useMemo(
    () =>
      config.fields.map((f, i) => ({
        key: f.optionsPath ? f.key.replace(/Id$/, "Name") : f.key,
        label: f.label,
        sortable: true, // 2026-12-23: mọi cột đều sắp xếp được
        // đủ rộng để tên cột hiển thị TRỌN VẸN (chữ + biểu tượng sắp xếp/lọc)
        width: Math.max(config.designWidths?.[i] ?? widthPx(f.width) ?? 150, Math.ceil(f.label.length * 8.4) + 84),
        options: f.options,
        checkbox: f.type === "checkbox",
      })),
    [config],
  );
  /** Giá trị chữ của ô: cột chọn từ danh sách cố định (vd trạng thái) hiển thị NHÃN thay vì mã. */
  // 2026-12-08 (hiệu năng): tra cột theo khoá bằng bảng băm (trước `cols.find` cho MỖI ô — tìm kiếm/lọc chạy textOf trên hàng
  // nghìn dòng × mọi cột); hàm ổn định để dòng bảng ghi nhớ được
  const colByKey = useMemo(() => new Map(cols.map((c) => [c.key, c])), [cols]);
  const textOf = React.useCallback(
    (r: Rec, key: string): string => {
      const raw = String(r[key] ?? "");
      const col = colByKey.get(key);
      if (col?.checkbox) return raw.trim() === "" ? "" : "Có"; // cột tick: có giá trị = đã tick
      return col?.options?.find((o) => o.value === raw)?.label ?? raw;
    },
    [colByKey],
  );
  // Hiển thị bảng do người dùng chọn (mặc định: vừa nội dung — hiện đủ ký tự), lưu theo từng danh mục
  const layout = useTableLayout(`catalog:${config.basePath}:${config.title}`, cols, allRows, textOf);
  // Cột người dùng chọn hiển thị (nút "Hiển thị cột") — ghi nhớ để dòng bảng không vẽ lại khi chỉ tick chọn
  const shownCols = useMemo(() => cols.filter((c) => !layout.hidden.has(c.key)), [cols, layout.hidden]);
  const shownTotal = shownCols.reduce((s, c) => s + layout.widthOf(c.key), 0);

  /** Gợi ý ô tìm kiếm: liệt kê đủ tên các cột (giữ nguyên từ viết hoa toàn bộ như "TTL CLH"). */
  const searchHint = useMemo(
    () =>
      "Tìm kiếm theo " +
      cols
        .map((c) =>
          c.label
            .split(" ")
            .map((w) => (w.length > 1 && w === w.toUpperCase() && /[A-ZÀ-Ỵ]/.test(w) ? w : w.toLowerCase()))
            .join(" "),
        )
        .join(", "),
    [cols],
  );

  // ── lọc theo nội dung từng cột (nút 3 chấm dọc cạnh tiêu đề) ──
  const [colFilters, setColFilters] = useState<Record<string, string[]>>({});
  const [pop, setPop] = useState<{ key: string; label: string; anchor: HTMLElement } | null>(null);
  // Gom theo cột `config.groupBy` (vd thời gian): các nhóm đang MỞ chi tiết (mặc định đóng, bấm dòng nhóm để xem)
  const [openGroups, setOpenGroups] = useState<Set<string>>(new Set());
  const toggleGroup = (g: string) =>
    setOpenGroups((prev) => {
      const next = new Set(prev);
      if (next.has(g)) next.delete(g);
      else next.add(g);
      return next;
    });
  const setColFilterSel = (key: string, sel: string[] | null) => {
    setColFilters((p) => {
      const next = { ...p };
      if (sel) next[key] = sel;
      else delete next[key];
      return next;
    });
    setPage(1);
  };
  // ── lọc / sắp xếp / phân trang / chọn ──
  const [filter, setFilter] = useState("");
  const [sortKey, setSortKey] = useState("");
  const [sortDir, setSortDir] = useState<1 | -1>(1);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(15);
  const [selected, setSelected] = useState<Set<number>>(new Set());
  const [modal, setModal] = useState<ModalState>(null);
  const [busy, setBusy] = useState(false);

  const filterKey = config.filterField?.key;
  const groupKey = config.groupBy;
  const filterOptions = useMemo(
    () => (filterKey ? [...new Set(allRows.map((r) => String(r[filterKey] ?? "")).filter(Boolean))].sort(compareVi) : []),
    [allRows, filterKey],
  );

  const filtered = useMemo(() => {
    const q = search.toLowerCase();
    const colActive = Object.entries(colFilters);
    let list = allRows.filter((r) => {
      if (filterKey && filter && String(r[filterKey] ?? "") !== filter) return false;
      if (q && !cols.some((c) => textOf(r, c.key).toLowerCase().includes(q))) return false;
      return colActive.every(([k, sel]) => sel.includes(textOf(r, k)));
    });
    if (sortKey) {
      list = [...list].sort(
        (a, b) => sortDir * compareViNumeric(textOf(a, sortKey), textOf(b, sortKey)),
      );
    }
    // Gom nhóm: các dòng cùng giá trị cột gom nằm liền nhau (nhóm xếp theo lần xuất hiện đầu, trong nhóm giữ thứ tự đang có)
    if (groupKey) {
      const order = new Map<string, number>();
      list.forEach((r) => {
        const g = String(r[groupKey] ?? "");
        if (!order.has(g)) order.set(g, order.size);
      });
      list = [...list].sort((a, b) => (order.get(String(a[groupKey] ?? "")) ?? 0) - (order.get(String(b[groupKey] ?? "")) ?? 0));
    }
    return list;
  }, [allRows, filter, filterKey, sortKey, sortDir, search, colFilters, cols, groupKey]);

  // Giá trị hiện trong hộp lọc của cột đang mở (như Excel): các giá trị khác nhau của cột đó trong những dòng còn lại
  // sau khi áp ô tìm kiếm, bộ lọc nhanh và bộ lọc của CÁC cột khác.
  const popValues = useMemo(() => {
    if (!pop) return [] as string[];
    const q = search.toLowerCase();
    const others = Object.entries(colFilters).filter(([k]) => k !== pop.key);
    const list = allRows.filter((r) => {
      if (filterKey && filter && String(r[filterKey] ?? "") !== filter) return false;
      if (q && !cols.some((c) => textOf(r, c.key).toLowerCase().includes(q))) return false;
      return others.every(([k, sel]) => sel.includes(textOf(r, k)));
    });
    return distinctSorted(list.map((r) => textOf(r, pop.key)));
  }, [pop, allRows, filter, filterKey, search, colFilters, cols]);

  const pages = Math.max(1, Math.ceil(filtered.length / pageSize));
  const curPage = Math.min(page, pages);
  const start = (curPage - 1) * pageSize;
  const visible = filtered.slice(start, start + pageSize);
  const visibleIds = visible.map((r) => Number(r.id));
  const allVisibleSelected = visibleIds.length > 0 && visibleIds.every((id) => selected.has(id));

  const toggleSort = (key: string) => {
    if (sortKey === key) setSortDir((d) => (d === 1 ? -1 : 1));
    else {
      setSortKey(key);
      setSortDir(1);
    }
    setPage(1);
  };
  const toggleOne = (id: number) =>
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  const toggleAllVisible = (checked: boolean) =>
    setSelected((prev) => {
      const next = new Set(prev);
      visibleIds.forEach((id) => (checked ? next.add(id) : next.delete(id)));
      return next;
    });
  // 2026-12-05 (chủ dự án: "nên có thêm nút tick để người dùng tick tất cả các hàng được thay vì cứ lắt nhắt 100-200 1 lần"):
  // tick / bỏ tick MỌI dòng của mọi trang (theo tìm kiếm + bộ lọc đang áp)
  const allFilteredSelected = filtered.length > 0 && filtered.every((r) => selected.has(Number(r.id)));
  const toggleAllFiltered = (checked: boolean) =>
    setSelected((prev) => {
      const next = new Set(prev);
      filtered.forEach((r) => (checked ? next.add(Number(r.id)) : next.delete(Number(r.id))));
      return next;
    });

  // Thứ tự = thứ tự bảng ĐANG HIỂN THỊ (đã lọc + bấm sắp xếp cột) — 2026-12-09, "tải xuống phải theo thứ tự hàng cột trong phần mềm";
  // dòng đã tick mà đang bị bộ lọc ẩn xếp sau cùng
  const selectedRows = (() => {
    const shown = filtered.filter((r) => selected.has(Number(r.id)));
    const seen = new Set(shown.map((r) => Number(r.id)));
    return [...shown, ...allRows.filter((r) => selected.has(Number(r.id)) && !seen.has(Number(r.id)))];
  })();

  // Hàm thao tác của từng dòng — MỘT đối tượng ổn định, gọi bản mới nhất qua ref → dòng ghi nhớ không phải vẽ lại (2026-12-08)
  const rowActionsImpl = {
    toggle: toggleOne,
    edit: (r: Rec) => setModal({ type: "edit", records: [r] }),
    copy: (r: Rec) => setModal({ type: "copy", records: [r] }),
    remove: (r: Rec) => setModal({ type: "delete", ids: [Number(r.id)], label: labelOf(r) }),
  };
  const rowActionsRef = useRef(rowActionsImpl);
  rowActionsRef.current = rowActionsImpl;
  const rowActions = useMemo<RowActions>(
    () => ({
      toggle: (id) => rowActionsRef.current.toggle(id),
      edit: (r) => rowActionsRef.current.edit(r),
      copy: (r) => rowActionsRef.current.copy(r),
      remove: (r) => rowActionsRef.current.remove(r),
    }),
    [],
  );

  // Mở từ nút "Bản nháp" góc phải: mở lại đúng cửa sổ Thêm mới / Chỉnh sửa đang làm dở
  const resumeRef = useRef<{ ids?: string[] } | null>(null);
  const tryResume = () => {
    const r = resumeRef.current;
    if (!r) return;
    if (!r.ids) {
      resumeRef.current = null;
      setModal({ type: "add" });
      return;
    }
    const recs = allRows.filter((x) => r.ids!.includes(String(x.id)));
    if (recs.length === 0) return; // danh sách chưa tải xong — thử lại khi có dữ liệu
    resumeRef.current = null;
    setModal({ type: "edit", records: recs });
  };
  useDraftResume(
    (k) => k === `catalog:${config.basePath}` || k.startsWith(`catalog:${config.basePath}:edit:`),
    (rid) => {
      resumeRef.current = { ids: rid ? String(rid).split(",") : undefined };
      tryResume();
    },
  );
  useEffect(tryResume, [allRows]); // eslint-disable-line react-hooks/exhaustive-deps
  const labelOf = (r: Rec) => String(r[config.labelKey ?? config.fields[0]?.key ?? "id"] ?? "");

  // ── xóa ──
  const confirmDelete = async (ids: number[]) => {
    setBusy(true);
    try {
      if (ids.length === 1) await service.remove(ids[0]);
      else await service.bulkRemove(ids);
      toast.success(`Đã xóa ${ids.length} ${config.nounPhrase}.`);
      setSelected((prev) => {
        const next = new Set(prev);
        ids.forEach((id) => next.delete(id));
        return next;
      });
      setModal(null);
      refetch();
    } catch (e: unknown) {
      const res = (e as { response?: { data?: { message?: string } } }).response;
      toast.error(res?.data?.message ?? "Xóa thất bại.");
    } finally {
      setBusy(false);
    }
  };

  // ── Excel ──
  const importRef = useRef<HTMLInputElement>(null);
  const [isImporting, setIsImporting] = useState(false);
  const [isExporting, setIsExporting] = useState(false);
  /** Tải xuống: các dòng đang chọn; không chọn dòng nào = FILE TRỐNG chỉ có tiêu đề cột (2026-12-07) — kèm ô chọn lấy từ danh mục. */
  const handleExport = async () => {
    setIsExporting(true);
    try {
      const { count } = await downloadCatalogExcel(config, selectedRows, await loadCatalogRefs(config));
      toast.success(selectedRows.length > 0 ? `Đã tải ${count} dòng đã chọn.` : EMPTY_TEMPLATE_MSG);
    } catch {
      toast.error("Tải file thất bại.");
    } finally {
      setIsExporting(false);
    }
  };
  const handleImport = async (file: File) => {
    setIsImporting(true);
    try {
      const refs = await loadCatalogRefs(config);
      const parsed = await parseCatalogExcel(config, file, refs.lookups);
      if (parsed.errors.length > 0) {
        toast.error(
          `File có ${parsed.errors.length} lỗi:\n${parsed.errors.slice(0, 5).join("\n")}${parsed.errors.length > 5 ? `\n… và ${parsed.errors.length - 5} lỗi khác` : ""}`,
          { duration: 10000 },
        );
        if (parsed.payloads.length === 0) return;
      }
      // Dòng có ID (hoặc trùng MÃ dòng đã có) → cập nhật; còn lại → thêm mới (xem catalogExcel.importCatalogRows)
      const result = await importCatalogRows(config, service, parsed, allRows);
      toast.success(importSummary(config, result));
      refetch();
    } catch (e: unknown) {
      const res = (e as { response?: { data?: { message?: string } } }).response;
      toast.error(res?.data?.message ?? (e instanceof Error ? e.message : "Nhập file thất bại."));
    } finally {
      setIsImporting(false);
    }
  };

  const { trail, leaf } = catalogBreadcrumbTrail(config);
  const canDelete = config.canDelete !== false;
  const canCreate = config.canCreate !== false;
  const sortIcon = (key: string) => (
    <DIcon name={sortKey === key ? (sortDir === 1 ? "sort-asc" : "sort-desc") : "sort"} className="sort-icon" style={sortKey === key ? { opacity: 1 } : undefined} />
  );

  return (
    <div className="tkc">
      <div ref={contentRef}>
        <div className="breadcrumbs">
          <DIcon name="home" />
          {trail.map((b) => (
            <React.Fragment key={b}>
              <span>{b}</span>
              <DIcon name="chevron-right" className="crumb-chev" />
            </React.Fragment>
          ))}
          <strong>{leaf}</strong>
        </div>

        <section className="panel">
          <div className="panel-top">
            <div className="heading">
              <span className="heading-icon">
                <DIcon name="boxes" />
              </span>
              <div>
                <h1>{leaf}</h1>
                <p>{config.description ?? `Quản lý danh mục ${config.nounPhrase}`}</p>
              </div>
            </div>
            <div className="button-group">
              {/* 2026-12-01: bản nháp riêng của danh mục này */}
              <DraftButton className="btn" />
              {canCreate && (
                <button className="btn btn-primary" onClick={() => setModal({ type: "add" })}>
                  <DIcon name="plus" />
                  Thêm mới
                </button>
              )}
              <button
                className="btn"
                disabled={selected.size === 0}
                title={selected.size > 0 ? `Chỉnh sửa ${selected.size} dòng đã chọn` : "Tick chọn dòng trong bảng để chỉnh sửa"}
                onClick={() => selectedRows.length > 0 && setModal({ type: "edit", records: selectedRows })}
              >
                <DIcon name="edit" />
                Chỉnh sửa
              </button>
              {canDelete && (
                <button
                  className="btn btn-danger"
                  disabled={selected.size === 0}
                  title={selected.size === 0 ? "Tick chọn dòng trong bảng để xóa" : `Xóa ${selected.size} dòng đã chọn`}
                  onClick={() =>
                    setModal({
                      type: "delete",
                      ids: [...selected],
                      label: selectedRows.length === 1 ? labelOf(selectedRows[0]) : undefined,
                    })
                  }
                >
                  <DIcon name="trash" />
                  Xóa
                </button>
              )}
              {extraActions}
            </div>
          </div>

          <div className="toolbar">
            <div className="toolbar-left">
              <div className="search" style={{ "--hint-w": `${Math.ceil(searchHint.length * 6.8) + 90}px` } as React.CSSProperties}>
                <DIcon name="search" />
                <input
                  value={searchInput}
                  onChange={(e) => {
                    setSearchInput(e.target.value);
                    setPage(1);
                  }}
                  placeholder={searchHint}
                  title={searchHint}
                  aria-label={`Tìm kiếm ${config.nounPhrase}`}
                />
                {searchInput && (
                  <button className="search-clear" aria-label="Xóa tìm kiếm" onClick={() => setSearchInput("")}>
                    ×
                  </button>
                )}
              </div>
              {config.filterField && (
                <>
                  <label className="filter-label" htmlFor="tkc-filter">
                    <DIcon name="filter" />
                    {config.filterField.label}
                  </label>
                  <select
                    id="tkc-filter"
                    className="select"
                    value={filter}
                    onChange={(e) => {
                      setFilter(e.target.value);
                      setPage(1);
                    }}
                  >
                    <option value="">Tất cả</option>
                    {filterOptions.map((o) => (
                      <option key={o} value={o}>
                        {o}
                      </option>
                    ))}
                  </select>
                </>
              )}
              <div className="count">
                Tổng số bản ghi: <strong>{filtered.length}</strong>
              </div>
              {filtered.length > 0 && (
                <label className="select-all-rows" title="Tick / bỏ tick TẤT CẢ các dòng ở mọi trang (theo tìm kiếm, bộ lọc đang áp)">
                  <input className="checkbox" type="checkbox" checked={allFilteredSelected} onChange={(e) => toggleAllFiltered(e.target.checked)} />
                  Chọn tất cả {filtered.length} dòng
                  {selected.size > 0 && <span className="select-all-count">· đã chọn {selected.size}</span>}
                </label>
              )}
            </div>
            <div className="toolbar-right">
              {config.canExcel !== false && (
                <>
              <input
                ref={importRef}
                type="file"
                accept=".xlsx,.xls"
                hidden
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  e.target.value = "";
                  if (file) handleImport(file);
                }}
              />
              <button className="btn" disabled={isImporting} onClick={() => importRef.current?.click()}>
                <DIcon name="upload" />
                {isImporting ? "Đang nhập…" : "Tải lên (Excel)"}
              </button>
              <button
                className="btn"
                disabled={isExporting}
                title="Tải file Excel: các dòng đã chọn, không chọn dòng nào = tất cả dữ liệu đã có (kèm ô chọn lấy từ danh mục)"
                onClick={() => void handleExport()}
              >
                <DIcon name="download" />
                {isExporting ? "Đang tạo file…" : "Tải xuống (Excel)"}
              </button>
                </>
              )}
              <ColumnToggleButton layout={layout} columns={cols} />
              <TableLayoutButton layout={layout} columns={cols} />
              <button className="btn btn-icon" title="Làm mới danh sách" aria-label="Làm mới" onClick={() => refetch()}>
                <DIcon name="refresh" />
              </button>
            </div>
          </div>

          <div className="table-scroll">
            <table className={`data-table ${layout.tableClass}`} style={{ minWidth: 46 + 62 + shownTotal + 124 }}>
              <colgroup>
                <col style={{ width: 46 }} />
                <col style={{ width: 62 }} />
                {shownCols.map((c) => (
                  <col key={c.key} style={{ width: layout.widthOf(c.key) }} />
                ))}
                <col />
              </colgroup>
              <thead>
                <tr>
                  <th>
                    <input
                      className="checkbox"
                      type="checkbox"
                      aria-label="Chọn tất cả bản ghi trên trang"
                      checked={allVisibleSelected}
                      onChange={(e) => toggleAllVisible(e.target.checked)}
                    />
                  </th>
                  <th>STT</th>
                  {shownCols.map((c) => (
                    <th key={c.key} className={c.sortable ? "sortable" : undefined} onClick={c.sortable ? () => toggleSort(c.key) : undefined}>
                      <span className="th-inner">
                        <span className="th-label" title={c.label}>
                          {c.label}
                        </span>
                        <span className="th-tools">
                          {c.sortable && sortIcon(c.key)}
                          <button
                            type="button"
                            className={`col-filter-btn ${colFilters[c.key] ? "active" : ""}`}
                            title={colFilters[c.key] ? `Đang lọc ${colFilters[c.key].length} giá trị — bấm để sửa` : `Lọc theo ${c.label}`}
                            aria-label={`Lọc theo ${c.label}`}
                            onClick={(e) => {
                              e.stopPropagation();
                              if (pop?.key === c.key) {
                                setPop(null);
                                return;
                              }
                              setPop({ key: c.key, label: c.label, anchor: e.currentTarget });
                            }}
                          >
                            <DIcon name="more-vertical" />
                          </button>
                        </span>
                      </span>
                      <ColResizer colKey={c.key} layout={layout} />
                    </th>
                  ))}
                  <th>Thao tác</th>
                </tr>
              </thead>
              <tbody>
                {/* dòng GHI NHỚ (2026-12-08, hiệu năng: "200 dòng ấn chọn tất cả là treo"): tick một dòng chỉ vẽ lại dòng đó */}
                {visible.map((r, idx) => {
                  const id = Number(r.id);
                  const g = groupKey ? String(r[groupKey] ?? "") : "";
                  // dòng nhóm: chỉ vẽ khi dòng này đầu nhóm (trên trang này); đang tìm/lọc thì mở sẵn để thấy ngay kết quả
                  const firstOfGroup = !!groupKey && (idx === 0 || String(visible[idx - 1][groupKey!] ?? "") !== g);
                  const groupOpen = !groupKey || openGroups.has(g) || !!search || Object.keys(colFilters).length > 0;
                  const header = firstOfGroup ? (
                    <tr
                      key={`g:${g}`}
                      onClick={() => toggleGroup(g)}
                      style={{ cursor: "pointer", background: "#eef4ff", fontWeight: 600 }}
                      aria-expanded={groupOpen}
                    >
                      <td colSpan={shownCols.length + 3}>
                        <span style={{ display: "inline-block", width: 18 }}>{groupOpen ? "▾" : "▸"}</span>
                        {config.groupLabel ?? "Thời gian"}: <span style={{ color: "#1d4ed8" }}>{g || "(trống)"}</span>
                        <span style={{ fontWeight: 400, color: "#64748b" }}> — {filtered.filter((x) => String(x[groupKey!] ?? "") === g).length} dòng</span>
                      </td>
                    </tr>
                  ) : null;
                  if (!groupOpen) return header;
                  return (
                    <React.Fragment key={id}>
                      {header}
                      <DesignRow
                        r={r}
                        stt={start + idx + 1}
                        checked={selected.has(id)}
                        shownCols={shownCols}
                        canCreate={canCreate}
                        canDelete={canDelete}
                        extraRowActions={extraRowActions}
                        actions={rowActions}
                        textOf={textOf}
                        link={config.rowLink}
                      />
                    </React.Fragment>
                  );
                })}
              </tbody>
            </table>
            {!isLoading && visible.length === 0 && (
              <div className="empty-state">
                <DIcon name="search" />
                Không có bản ghi phù hợp
              </div>
            )}
          </div>

          <div className="pagination">
            <div className="pagination-info">
              <RowsPerPage
                value={pageSize}
                options={PAGE_SIZES}
                onChange={(n) => {
                  setPageSize(n);
                  setPage(1);
                }}
                from={filtered.length ? start + 1 : 0}
                to={Math.min(start + pageSize, filtered.length)}
                total={filtered.length}
              />
            </div>
            <PageArrows canPrev={curPage > 1} canNext={curPage < pages} onPrev={() => setPage(curPage - 1)} onNext={() => setPage(curPage + 1)} onFirst={() => setPage(1)} onLast={() => setPage(pages)} />
          </div>
        </section>
      </div>

      {pop && (
        <ExcelFilterPopup
          key={pop.key}
          anchor={pop.anchor}
          title={pop.label}
          values={popValues}
          selected={colFilters[pop.key] ?? null}
          onApply={(sel) => {
            setColFilterSel(pop.key, sel);
            setPop(null);
          }}
          onClose={() => setPop(null)}
        />
      )}

      {(modal?.type === "add" || modal?.type === "edit" || modal?.type === "copy") && (
        <CatalogDesignModal
          config={config}
          records={modal.type === "edit" ? modal.records : null}
          copyFrom={modal.type === "copy" ? modal.records : null}
          onClose={() => setModal(null)}
          onSaved={() => {
            setSelected(new Set());
            refetch();
          }}
        />
      )}
      {modal?.type === "delete" && (
        <DesignConfirmDelete
          count={modal.ids.length}
          label={modal.label}
          basePath={config.basePath}
          ids={modal.ids.map(Number)}
          busy={busy}
          onClose={() => setModal(null)}
          onConfirm={() => confirmDelete(modal.ids)}
        />
      )}
    </div>
  );
}
