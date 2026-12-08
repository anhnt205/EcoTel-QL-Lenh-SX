import React, { useEffect, useMemo, useRef, useState } from "react";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { SearchSelect, type SearchSelectOption } from "@/components/ui/search-select";
import { refLabel } from "@/modules/catalog/design/refLookup";
import { toast } from "sonner";
import type { ReconciliationItem } from "@/modules/dataentry/types/thong-ke";
import { useMasterData } from "@/modules/dataentry/hooks/useMasterData";
import { resolveCatalog } from "@/modules/dataentry/shared/smartEntryLogic";
import { LOAD_FULL, LOAD_OTHER, LOAD_STATUS_OPTIONS, isRodaStatus, LOAD_RODA, loadStatusToLevel } from "@/modules/dataentry/shared/constants";
import { useSupplementTripMutation } from "../services/reconciliation.service";
import { FlatErrorPanel, jumpToRowEl, useFlatRowErrors } from "@/modules/dataentry/components/FlatRowErrors";
import type { RowErrors } from "@/modules/dataentry/shared/flatRowErrors";

/**
 * BỔ SUNG CHUYẾN TỪ ĐỐI CHIẾU (2026-12-04, chủ dự án: "bạn nên cho thêm phương án để 1 trong 2 bên bổ sung chuyến ấy, bổ sung
 * thẳng vào bảng này rồi ăn ngược ra bảng báo chuyến"). Dòng chỉ có MỘT bên → bên kia bấm "Bổ sung": form điền sẵn theo
 * chuyến của bên đã báo (Loại hàng, Số chuyến, Roda, Nơi nhận tải, Tầng nhận tải, Khu vực xúc, Nơi dỡ tải), sửa nếu cần →
 * Lưu tạo chuyến THẬT ở Nhập liệu bên mình; Ngày, Ca, Số xe, Máy xúc lấy đúng theo dòng.
 */
type Side = "t" | "m"; // bên được TẠO chuyến: t = Vận tải, m = Khai thác

interface Props {
  item: ReconciliationItem | null;
  side: Side | null;
  onClose: () => void;
}

type Named = { id: number | string; name?: string; code?: string; salaryCode?: string; fullName?: string; username?: string };
// 2026-12-05 (chủ dự án: "combo box hiện mã-tên để chọn, sau khi chọn thì hiện mã"): danh sách "mã - tên", ô đã chọn hiện mã
const opt = (list: Named[] | undefined, code: (x: Named) => string | undefined, name: (x: Named) => string | undefined): SearchSelectOption[] =>
  (list ?? []).map((x) => {
    const c = String(code(x) ?? "").trim();
    return { value: String(x.id), label: refLabel(c, name(x)) || String(x.id), ...(c ? { code: c } : null) };
  });
// 2026-12-08: tra theo MÃ, tên chỉ khi duy nhất (trước lấy mục đầu khớp tên hoặc mã — hai mục trùng tên thì chọn nhầm)
const findId = (list: Named[] | undefined, text?: string | null) => {
  const hit = resolveCatalog((list ?? []).map((x) => ({ ...x, name: String(x.name ?? "") })), text);
  return hit ? String(hit.id) : "";
};
const fieldErr = (key: string, label: string, msg: string, missing: boolean): RowErrors => ({
  id: key,
  n: 0,
  where: "",
  label,
  problems: [{ keys: [key], msg, missing }],
});

export const SupplementTripModal: React.FC<Props> = ({ item, side, onClose }) => {
  const md = useMasterData() as unknown as Record<string, Named[] | undefined>;
  const mutation = useSupplementTripMutation();
  const open = Boolean(item && side);

  const [cargoId, setCargoId] = useState("");
  const [trips, setTrips] = useState("");
  const [load, setLoad] = useState<string>(LOAD_FULL);
  const [loadNote, setLoadNote] = useState("");
  const [pointId, setPointId] = useState("");
  const [floor, setFloor] = useState("");
  const [areaId, setAreaId] = useState("");
  const [unloadId, setUnloadId] = useState("");
  const [unloadFloor, setUnloadFloor] = useState("");
  const [employeeId, setEmployeeId] = useState("");
  const formRef = useRef<HTMLDivElement>(null);
  const rowErrors = useFlatRowErrors();

  // 2026-12-05 (chủ dự án: "làm tất cả các UI tạo mới luôn nếu có vấn đề"): lỗi theo TRƯỜNG báo theo mẫu chung của bảng nhập
  // liệu — ô lỗi nền hồng nhạt + viền mảnh (không nháy), danh sách nhỏ "Số chuyến: lỗi". Quy tắc giữ nguyên (số nguyên ≥ 1):
  // để trống chỉ báo khi bấm Lưu; có nhập mà sai (0, âm, số lẻ) báo ngay khi đang gõ.
  const validate = (): RowErrors[] => {
    const errs: RowErrors[] = [];
    const n = Number(trips);
    if (!trips.trim()) errs.push(fieldErr("trips", "Số chuyến", "chưa nhập", true));
    else if (!Number.isInteger(n) || n < 1) errs.push(fieldErr("trips", "Số chuyến", "phải là số nguyên ≥ 1", false));
    return errs;
  };
  useEffect(() => {
    if (item && side) rowErrors.live(validate());
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [trips]);

  useEffect(() => {
    if (!item || !side) return;
    const b = (item.backendRow ?? {}) as Record<string, unknown>;
    // nguồn = bên ĐÃ báo
    const src = side === "m" ? item.transportRecord : item.miningRecord;
    const cargo = side === "m" ? item.transportRecord?.cargoType : item.miningRecord?.material;
    setCargoId(findId(md.rawCargoTypes, cargo));
    setTrips(src?.tripCount != null ? String(src.tripCount) : "");
    const ls = String(src?.loadStatus ?? "");
    setLoad(!ls || ls === LOAD_FULL ? LOAD_FULL : isRodaStatus(ls) ? LOAD_RODA : LOAD_OTHER);
    setLoadNote(/Khác\s*\((.*)\)/.exec(ls)?.[1] ?? "");
    setPointId(findId(md.rawReceivingPoints, src?.receivingPointName));
    setFloor(String(src?.receivingFloor ?? ""));
    setAreaId(findId(md.rawExcavationAreas, (b.excavationAreaCode || b.excavationAreaName) as string));
    setUnloadId(findId(md.rawUnloadingPoints, (b.unloadingPointCode || b.unloadingPointName) as string));
    setUnloadFloor(String(b.unloadingFloor ?? ""));
    setEmployeeId("");
  }, [item, side, md.rawCargoTypes, md.rawReceivingPoints, md.rawExcavationAreas, md.rawUnloadingPoints]);
  // mở cho dòng khác → xoá lỗi cũ (tách riêng: không chạy lại khi danh mục nạp xong)
  useEffect(() => {
    rowErrors.clear();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [item, side]);

  const options = useMemo(
    () => ({
      cargo: opt(md.rawCargoTypes, (x) => x.code, (x) => x.name),
      point: opt(md.rawReceivingPoints, (x) => x.code, (x) => x.name),
      area: opt(md.rawExcavationAreas, (x) => x.code, (x) => x.name),
      unload: opt(md.rawUnloadingPoints, (x) => x.code, (x) => x.name),
      users: opt(md.rawUsers, (x) => x.salaryCode || x.username, (x) => x.fullName),
    }),
    [md.rawCargoTypes, md.rawReceivingPoints, md.rawExcavationAreas, md.rawUnloadingPoints, md.rawUsers],
  );

  if (!item || !side) return null;
  const b = (item.backendRow ?? {}) as Record<string, unknown>;
  const sideLabel = side === "t" ? "Vận tải" : "Khai thác";
  const num = (s: string) => (s.trim() ? Number(s) : undefined);

  const submit = async () => {
    const errs = validate();
    rowErrors.submit(errs);
    if (errs.length) return;
    const n = Number(trips);
    const lv = loadStatusToLevel(load, loadNote);
    try {
      await mutation.mutateAsync({
        sourceTransportTripId: side === "m" ? (b.transportReportTripId as number) : undefined,
        sourceExcavationTripId: side === "t" ? (b.excavationReportTripId as number) : undefined,
        cargoTypeId: num(cargoId),
        tripCount: n,
        loadLevelType: lv.loadLevelType,
        loadLevelCustomValue: lv.loadLevelCustomValue ?? undefined,
        receivingPointId: num(pointId),
        receivingFloor: floor.trim() || undefined,
        excavationAreaId: num(areaId),
        unloadingPointId: num(unloadId),
        unloadingFloor: side === "t" ? unloadFloor.trim() || undefined : undefined,
        employeeId: side === "t" ? num(employeeId) : undefined,
      });
      toast.success(`Đã bổ sung chuyến vào Nhập liệu ${sideLabel}`);
      onClose();
    } catch (err) {
      const e = err as { response?: { data?: { message?: string } }; message?: string };
      toast.error(`Bổ sung thất bại: ${e.response?.data?.message || e.message || "lỗi không rõ"}`);
    }
  };

  const label = "text-xs font-semibold text-gray-600 dark:text-gray-300";
  const field = (title: string, node: React.ReactNode, hint?: string) => (
    <label className="flex flex-col gap-1">
      <span className={label}>{title}</span>
      {node}
      {hint && <span className="text-[11px] text-gray-500">{hint}</span>}
    </label>
  );
  const ck = item.commonKey;
  // khung bọc ô nhập: "flex" để không hở dòng dưới ô; ô chọn dùng "w-fit" cho viền ôm sát ô
  const errBox = (key: string, layout = "flex") => {
    const ep = rowErrors.cellProps(key, key);
    return { ...ep, "data-row-id": key, className: `${layout} rounded-md ${ep.className}`.trim() };
  };

  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent ref={formRef} className="sm:max-w-[640px]">
        <DialogTitle>Bổ sung chuyến {sideLabel}</DialogTitle>
        <DialogDescription>
          Ngày {String(ck.day ?? "").padStart(2, "0")}/{String(ck.month ?? "").padStart(2, "0")}/{ck.year} · {ck.shift} · Xe{" "}
          <b>{ck.vehicleNo}</b> · Máy xúc <b>{String(b.excavatorName ?? "")}</b>. Điền sẵn theo số liệu bên{" "}
          {side === "t" ? "Khai thác" : "Vận tải"} đã báo — lưu sẽ thêm chuyến vào Nhập liệu {sideLabel}.
        </DialogDescription>
        <div className="grid grid-cols-2 gap-3 py-2">
          {field("Loại hàng", <SearchSelect value={cargoId} onChange={setCargoId} options={options.cargo} placeholder="Chọn loại hàng" />)}
          {field(
            "Số chuyến",
            <div {...errBox("trips")}>
              <Input type="number" min={1} value={trips} onChange={(e) => setTrips(e.target.value)} />
            </div>,
          )}
          {field(
            "Roda(2/3T); Khác",
            <div className="flex gap-2">
              <select
                className="h-9 flex-1 rounded-md border border-gray-300 bg-white px-2 text-sm dark:bg-gray-900 dark:border-gray-700"
                value={load}
                onChange={(e) => setLoad(e.target.value)}
              >
                {LOAD_STATUS_OPTIONS.map((o) => (
                  <option key={o.value} value={o.value}>{o.label}</option>
                ))}
              </select>
              {load === LOAD_OTHER && <Input className="w-24" placeholder="x/y" value={loadNote} onChange={(e) => setLoadNote(e.target.value)} />}
            </div>,
          )}
          {field("Nơi nhận tải", <SearchSelect value={pointId} onChange={setPointId} options={options.point} placeholder="Chọn nơi nhận tải" />)}
          {field(side === "m" ? "Tầng nhận tải (Tầng xúc)" : "Tầng nhận tải", <Input value={floor} onChange={(e) => setFloor(e.target.value)} />)}
          {field("Khu vực xúc", <SearchSelect value={areaId} onChange={setAreaId} options={options.area} placeholder="Theo chuyến nguồn" />)}
          {field("Nơi dỡ tải", <SearchSelect value={unloadId} onChange={setUnloadId} options={options.unload} placeholder="Theo chuyến nguồn" />)}
          {side === "t" && field("Tầng dỡ tải", <Input value={unloadFloor} onChange={(e) => setUnloadFloor(e.target.value)} />)}
          {side === "t" &&
            field(
              "Thẻ lương lái xe",
              <SearchSelect value={employeeId} onChange={setEmployeeId} options={options.users} placeholder="Theo phiếu đã có của xe" />,
              "Để trống nếu xe đã có phiếu Vận tải trong ca này (chuyến được thêm vào phiếu đó).",
            )}
        </div>
        <FlatErrorPanel errors={rowErrors} onJump={(id) => jumpToRowEl(formRef.current, id)} />
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>Hủy</Button>
          <Button onClick={() => void submit()} disabled={mutation.isPending} className="bg-blue-600 hover:bg-blue-700 text-white">
            {mutation.isPending ? "Đang lưu…" : `Lưu vào Nhập liệu ${sideLabel}`}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
};
