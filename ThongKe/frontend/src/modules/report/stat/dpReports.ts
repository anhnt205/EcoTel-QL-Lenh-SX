/**
 * Biểu lấy số liệu PHẦN LỆNH (Điều phối) qua API chỉ-đọc /api/contract-reports của Điều phối (commit 68b348f5, phiên Lệnh 2026-12-19):
 * cùng origin, gọi bằng token Điều phối (localStorage "token"); quyền Xem module tk-stat-bc. Mỗi lần gọi tối đa 62 ngày, phân trang
 * (tối đa 2000 dòng). File này: định nghĩa cột + làm phẳng kết quả thành bảng — hàm thuần, có test.
 */
export type DpEndpoint = "start-of-shift" | "orders" | "shift-handover" | "incidents" | "device-hours";

export interface DpTable {
  title?: string;
  columns: string[];
  rows: (string | number | null)[][];
  /** dòng cộng cuối bảng (không đánh số) */
  total?: (string | number | null)[];
  /** ghi chú ngay dưới bảng (vd số dòng nhập bất thường) */
  note?: string;
}

export interface DpSpec {
  id: string;
  endpoint: DpEndpoint;
  title: string;
  /** chỉ một ngày (thiết bị đầu ca) thay vì khoảng ngày */
  singleDay?: boolean;
  /** kết quả API → một hoặc nhiều bảng trên tờ báo cáo */
  tables: (data: DpResponse) => DpTable[];
  notes?: string[];
  signers: string[];
}

/** Hình dạng chung các API trả về (mỗi API dùng một phần). */
export interface DpResponse {
  data?: Record<string, unknown>[];
  rows?: Record<string, unknown>[];
  thongKe?: Record<string, unknown>[];
  tongHop?: Record<string, unknown>[];
  totals?: { huyDong?: number; nghi?: number };
  totalDocs?: number;
  truncated?: boolean;
  notes?: string[];
}

const STATUS: Record<string, string> = {
  pending: "Chờ thực hiện",
  in_progress: "Đang thực hiện",
  inProgress: "Đang thực hiện",
  completed: "Hoàn thành",
  done: "Hoàn thành",
  cancel: "Huỷ",
  cancelled: "Huỷ",
};
const pad = (n: number) => String(n).padStart(2, "0");

/** Giá trị ô: mảng nối bằng dấu phẩy, thời điểm ISO → "dd/mm/yyyy hh:mm", ngày → "dd/mm/yyyy". */
export function cell(v: unknown): string | number | null {
  if (v === null || v === undefined || v === "") return null;
  if (Array.isArray(v)) return v.filter((x) => x !== null && x !== undefined && x !== "").join(", ") || null;
  if (typeof v === "number") return v;
  const s = String(v);
  const dm = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s);
  if (dm) return `${dm[3]}/${dm[2]}/${dm[1]}`;
  if (/^\d{4}-\d{2}-\d{2}T/.test(s)) {
    const d = new Date(s);
    if (!Number.isNaN(d.getTime())) return `${pad(d.getDate())}/${pad(d.getMonth() + 1)}/${d.getFullYear()} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
  }
  return s;
}
const status = (v: unknown) => (typeof v === "string" ? STATUS[v] ?? v : cell(v));
const pick = (r: Record<string, unknown>, keys: string[]) => keys.map((k) => cell(r[k]));
const sum = (list: Record<string, unknown>[], k: string) => list.reduce((s, r) => s + (Number(r[k]) || 0), 0);
const round = (n: number) => Math.round(n * 100) / 100;
/** Giờ sửa chữa / dừng: Điều phối trả null + nhapBatThuong khi số nhập ngoài 0–24 giờ — ghi rõ thay vì để trống. */
const ODD = "Nhập bất thường";
const hours = (r: Record<string, unknown>, k: string) => (r.nhapBatThuong ? ODD : cell(r[k]));
export function oddNote(rows: Record<string, unknown>[] | undefined): string | undefined {
  const n = (rows ?? []).filter((r) => r.nhapBatThuong).length;
  return n ? `${n} dòng giờ sửa chữa nhập ngoài khoảng 0–24 giờ (ghi "${ODD}"), không cộng vào tổng.` : undefined;
}

type Unit = { donVi?: string; huyDong?: { ma?: string; loai?: string; bienSo?: string }[]; nghi?: { ma?: string; bienSo?: string; lyDo?: string }[] };

export const DP_SPECS: Record<string, DpSpec> = {
  "1.1": {
    id: "1.1",
    endpoint: "start-of-shift",
    title: "BÁO CÁO THIẾT BỊ HOẠT ĐỘNG ĐẦU CA",
    singleDay: true,
    tables: (d) => {
      const rows: DpTable["rows"] = [];
      for (const u of (d.rows ?? []) as Unit[]) {
        for (const x of u.huyDong ?? []) rows.push([u.donVi ?? null, cell(x.ma), cell(x.loai), cell(x.bienSo), "Huy động", null]);
        for (const x of u.nghi ?? []) rows.push([u.donVi ?? null, cell(x.ma), null, cell(x.bienSo), "Nghỉ / sửa chữa", cell(x.lyDo)]);
      }
      return [{
        columns: ["Đơn vị", "Mã thiết bị", "Loại", "Biển số", "Trạng thái đầu ca", "Lý do"],
        rows,
        total: [`Huy động: ${d.totals?.huyDong ?? 0} — Nghỉ: ${d.totals?.nghi ?? 0}`, null, null, null, null, null],
      }];
    },
    signers: ["Trực ca P.ĐKSX"],
  },
  "1.2": {
    id: "1.2",
    endpoint: "orders",
    title: "LỆNH SẢN XUẤT VÀ ĐIỀU PHỐI THIẾT BỊ THEO CA",
    tables: (d) => [{
      columns: ["Ngày", "Ca", "Đơn vị", "Nhiệm vụ", "Nội dung", "Thiết bị", "Xe điều phối", "Máy xúc", "Điểm đổ / bãi", "Vật liệu", "Người nhận", "Người lập", "Thời điểm giao", "Trạng thái"],
      rows: (d.data ?? []).map((r) => [...pick(r, ["ngay", "ca", "donVi", "nhiemVu", "noiDung", "thietBi", "xeDieuPhoi", "mayXuc", "diemDo", "vatLieu", "nguoiNhan", "nguoiLap", "thoiDiemGiao"]), status(r.trangThai)]),
    }],
    notes: ["Khối lượng giao và tuyến không phải trường riêng của lệnh — xem cột Nội dung, Điểm đổ, Vật liệu."],
    signers: ["Trực ca P.ĐKSX", "Trưởng phòng ĐKSX"],
  },
  "1.8": {
    id: "1.8",
    endpoint: "incidents",
    title: "BÁO CÁO SỰ CỐ, DỪNG MÁY",
    tables: (d) => {
      const tk = d.thongKe ?? [];
      return [
        {
          title: "Tổng hợp theo thiết bị",
          columns: ["Thiết bị", "Đơn vị", "Số lần sự cố", "Tổng thời gian dừng máy (giờ)"],
          rows: tk.map((r) => pick(r, ["thietBi", "donVi", "soLan", "tongGioDung"])),
          total: ["Cộng", null, sum(tk, "soLan"), round(sum(tk, "tongGioDung"))],
        },
        {
          title: "Chi tiết",
          columns: ["Ngày", "Ca", "Đơn vị", "Thiết bị", "Loại", "Mô tả", "Giờ dừng", "Nguồn"],
          note: oddNote(d.rows),
          rows: (d.rows ?? []).map((r) => [...pick(r, ["ngay", "ca", "donVi", "thietBi", "loai", "moTa"]), hours(r, "gioDung"), cell(r.nguon)]),
        },
      ];
    },
    notes: ["Điều phối chưa có thực thể \"sự cố\" riêng: số liệu = xe báo Hỏng, giờ sửa chữa và báo sửa chữa trong báo cáo ca / lệnh."],
    signers: ["Người lập biểu", "Trưởng phòng ĐKSX"],
  },
  "2.1": {
    id: "2.1",
    endpoint: "shift-handover",
    title: "PHIẾU GIAO CA, NHẬN LỆNH",
    tables: (d) => [{
      columns: ["Ngày", "Ca", "Đơn vị", "Lệnh nhận", "Người nhận", "Thời điểm nhận", "Kết thúc", "Số lần check-in", "Tình trạng thiết bị nhận ca", "Giờ giao ca", "Ghi chú giao ca", "Trạng thái"],
      rows: (d.data ?? []).map((r) => {
        const tb = ((r.tinhTrangThietBi as { thietBi?: string; tinhTrang?: string; ghiChu?: string }[] | undefined) ?? [])
          .map((x) => `${x.thietBi ?? "?"}: ${x.tinhTrang ?? ""}${x.ghiChu ? ` (${x.ghiChu})` : ""}`)
          .join("; ");
        return [...pick(r, ["ngay", "ca", "donVi", "lenh", "nguoiNhan", "thoiDiemNhan", "thoiDiemKetThuc", "soLanCheckIn"]), tb || null, ...pick(r, ["gioGiaoCa", "ghiChuGiaoCa"]), status(r.trangThai)];
      }),
    }],
    notes: ["Định vị khi nhận lệnh chưa có (ứng dụng lái xe chưa gửi toạ độ)."],
    signers: ["Người giao ca", "Người nhận ca"],
  },
  "2.3": {
    id: "2.3",
    endpoint: "device-hours",
    title: "BÁO CÁO GIỜ HOẠT ĐỘNG CỦA THIẾT BỊ",
    tables: (d) => {
      const th = d.tongHop ?? [];
      return [
        {
          title: "Tổng hợp theo thiết bị",
          columns: ["Thiết bị", "Đơn vị", "Số ca", "Tổng giờ hoạt động", "Tổng giờ sửa chữa", "Giờ lũy kế (đồng hồ) cuối kỳ"],
          rows: th.map((r) => pick(r, ["thietBi", "donVi", "soCa", "tongGioHoatDong", "tongGioSuaChua", "gioLuyKeCuoi"])),
          total: ["Cộng", null, sum(th, "soCa"), round(sum(th, "tongGioHoatDong")), round(sum(th, "tongGioSuaChua")), null],
        },
        {
          title: "Chi tiết theo ca",
          columns: ["Ngày", "Ca", "Giờ đầu ca", "Giờ cuối ca", "Đơn vị", "Thiết bị", "Giờ lũy kế (đồng hồ)", "Giờ hoạt động", "Giờ sửa chữa", "Km chạy"],
          note: oddNote(d.rows),
          rows: (d.rows ?? []).map((r) => [...pick(r, ["ngay", "ca", "gioBatDauCa", "gioKetThucCa", "donVi", "thietBi", "gioLuyKe", "gioHoatDong"]), hours(r, "gioSuaChua"), cell(r.kmChay)]),
        },
      ];
    },
    notes: [
      "Giờ lũy kế = số đồng hồ giờ máy ghi trong báo cáo ca. Giờ hoạt động = hiệu hai lần ghi liên tiếp của cùng thiết bị trong khoảng đang xem (chỉ nhận 0–24 giờ; lần ghi đầu tiên để trống).",
      "Giờ đầu / cuối ca theo danh mục Ca.",
    ],
    signers: ["Người lập biểu", "Quản đốc"],
  },
  "2.5": {
    id: "2.5",
    endpoint: "incidents",
    title: "BÁO CÁO SỰ CỐ, HỎNG HÓC",
    tables: (d) => [{
      columns: ["Ngày", "Ca", "Đơn vị", "Thiết bị", "Loại sự cố", "Mô tả / nguyên nhân", "Giờ dừng", "Xử lý", "Người báo", "Nguồn"],
      rows: (d.rows ?? []).map((r) => [...pick(r, ["ngay", "ca", "donVi", "thietBi", "loai", "moTa"]), hours(r, "gioDung"), ...pick(r, ["xuLy", "nguoiBao", "nguon"])]),
      note: oddNote(d.rows),
    }],
    notes: ["Chưa có thời điểm xảy ra riêng và \"biện pháp khắc phục\" ngoài ghi chú báo cáo ca."],
    signers: ["Người báo", "Quản đốc"],
  },
};

/** Tham số gửi API: khoảng ngày (tối đa 62 ngày — chặn trước ở trình duyệt), ca, phân trang. */
export function dpParams(spec: DpSpec, from: string, to: string, shift: string): { params: Record<string, string>; error?: string } {
  if (!from) return { params: {}, error: "Chọn ngày" };
  if (spec.singleDay) return { params: { date: from, from, to: from, ...(shift ? { shift } : {}) } };
  const end = to || from;
  const days = Math.round((Date.parse(end) - Date.parse(from)) / 86_400_000) + 1;
  if (days < 1) return { params: {}, error: "Ngày kết thúc trước ngày bắt đầu" };
  if (days > 62) return { params: {}, error: "Khoảng ngày tối đa 62 ngày" };
  return { params: { from, to: end, limit: "2000", ...(shift ? { shift } : {}) } };
}
