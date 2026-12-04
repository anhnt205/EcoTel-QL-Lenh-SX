import { useEffect, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { FlatErrorPanel, jumpToRowEl, useFlatRowErrors } from "@/modules/dataentry/components/FlatRowErrors";
import type { RowErrors } from "@/modules/dataentry/shared/flatRowErrors";
import DIcon from "../design/DIcon";
import "@/styles/catalog-design.css";
import api from "@/config/api.config";
import { FUEL_NORM_SUFFIXES, type FuelNormSuffix, vehicleSuffixKeyOf } from "./fuelNormKeys";
import { refLabel } from "../design/refLookup";

interface VehicleFuelClassOption {
  id: number;
  code: string;
  name: string;
}

// 2026-12-05 (chủ dự án: "làm tất cả các UI tạo mới luôn nếu có vấn đề"): lỗi theo TRƯỜNG báo theo mẫu chung của bảng nhập
// liệu — ô lỗi nền hồng nhạt + viền mảnh (không nháy), danh sách nhỏ "Tên trường: lỗi"; trường bắt buộc để trống chỉ báo khi bấm Thêm.
const fieldErr = (key: string, label: string, msg: string, missing: boolean): RowErrors => ({
  id: key,
  n: 0,
  where: "",
  label,
  problems: [{ keys: [key], msg, missing }],
});

/** Chọn Chủng loại xe + Hậu tố để mở một bộ dữ liệu mới trong lưới DMNL đang sửa. */
export function FuelNormAddDatasetModal({
  existingKeys,
  onClose,
  onConfirm,
}: {
  /** Các vehicleSuffixKey đã có trong lưới — chặn thêm trùng. */
  existingKeys: Set<string>;
  onClose: () => void;
  onConfirm: (vehicleSuffixKey: string) => void;
}) {
  const [vehicleCode, setVehicleCode] = useState("");
  const [suffix, setSuffix] = useState<FuelNormSuffix | "">("");
  const [error, setError] = useState<string | null>(null);

  const { data: vehicles = [], isLoading } = useQuery({
    queryKey: ["vehicle-fuel-classes-options"],
    queryFn: async () => {
      const res = await api.get("/vehicle-fuel-classes", { params: { size: 1000 } });
      return (res.data?.data?.content ?? res.data?.data ?? []) as VehicleFuelClassOption[];
    },
  });

  const formRef = useRef<HTMLDivElement>(null);
  const rowErrors = useFlatRowErrors();
  // Quy tắc giữ nguyên như cũ: phải chọn đủ Chủng loại xe + Hậu tố.
  const validate = (): RowErrors[] => {
    const errs: RowErrors[] = [];
    if (!vehicleCode) errs.push(fieldErr("vehicleCode", "Chủng loại xe", "chưa chọn", true));
    if (!suffix) errs.push(fieldErr("suffix", "Hậu tố", "chưa chọn", true));
    return errs;
  };
  // sau lần bấm Thêm đầu: chọn xong trường nào hết đỏ trường đó
  useEffect(() => {
    rowErrors.live(validate());
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [vehicleCode, suffix]);
  const errBox = (key: string) => {
    const ep = rowErrors.cellProps(key, key);
    // "flex" để không hở dòng dưới ô (select/textarea mặc định inline-block)
    return { ...ep, "data-row-id": key, style: { display: "flex", ...(ep.style ? { ...ep.style, borderRadius: 7 } : null) } };
  };
  // .field có nền trắng riêng — ô lỗi tô nền hồng nhạt ngay trên ô chọn
  const errFieldStyle = (key: string) => rowErrors.cellProps(key, key).style;

  const submit = () => {
    const errs = validate();
    rowErrors.submit(errs);
    if (errs.length) {
      setError(null);
      return;
    }
    if (!vehicleCode || !suffix) return;
    const key = vehicleSuffixKeyOf(vehicleCode, suffix);
    if (existingKeys.has(key)) {
      setError(`Bộ định mức "${vehicleCode}.${suffix}" đã có trong lưới.`);
      return;
    }
    onConfirm(key);
  };

  return (
    <div
      className="tkc-modal-overlay"
      style={{ zIndex: 110 }}
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div ref={formRef} className="modal" style={{ width: "min(520px, 100%)" }} role="dialog" aria-modal="true" aria-label="Thêm bộ định mức">
        <div className="modal-header">
          <div>
            <h2>Thêm bộ định mức</h2>
            <p>Chọn Chủng loại xe và Hậu tố để mở một bộ dữ liệu mới.</p>
          </div>
          <button className="close-modal" style={{ marginLeft: "auto" }} aria-label="Đóng" onClick={onClose}>
            <DIcon name="x" />
          </button>
        </div>

        <div className="modal-body">
          <div className="fn-form">
            <div className="form-group">
              <label>Chủng loại xe</label>
              <div {...errBox("vehicleCode")}>
                <select
                  className="field"
                  style={errFieldStyle("vehicleCode")}
                  value={vehicleCode}
                  onChange={(e) => setVehicleCode(e.target.value)}
                >
                  <option value="">{isLoading ? "Đang tải…" : "Chọn chủng loại xe"}</option>
                  {vehicles.map((v) => (
                    <option key={v.id} value={v.code}>
                      {refLabel(v.code, v.name)}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="form-group">
              <label>Hậu tố</label>
              <div {...errBox("suffix")}>
                <select
                  className="field"
                  style={errFieldStyle("suffix")}
                  value={suffix}
                  onChange={(e) => setSuffix(e.target.value as FuelNormSuffix | "")}
                >
                  <option value="">Chọn hậu tố</option>
                  {FUEL_NORM_SUFFIXES.map((s) => (
                    <option key={s.value} value={s.value}>
                      {s.label}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          </div>

          {rowErrors.list.length > 0 && (
            <div style={{ marginTop: 10 }}>
              <FlatErrorPanel errors={rowErrors} onJump={(id) => jumpToRowEl(formRef.current, id)} />
            </div>
          )}
          {/* lỗi chung (bộ đã có trong lưới) giữ dòng báo cũ */}
          {error && <div className="form-error">{error}</div>}
        </div>

        <div className="modal-footer">
          <button className="btn" onClick={onClose}>
            Huỷ
          </button>
          <button className="btn btn-primary" onClick={submit}>
            Thêm
          </button>
        </div>
      </div>
    </div>
  );
}
