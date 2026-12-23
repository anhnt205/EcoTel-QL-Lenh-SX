import api from "../config/api.config";

// Hệ thống > Đồng bộ Tài sản (CHỈ admin) — xem backend services/taiSanDongBo.js
export type HanhDong = "moi" | "capNhat" | "khongDoi" | "canXem";

export interface KhacBiet {
  truong: string;
  nhan: string;
  cu: string;
  moi: string;
}
export interface ThietBiTom {
  id: string;
  code?: string;
  name?: string;
  vehicleNumber?: string;
}
export interface DongRaSoat {
  idTaiSan: string;
  ma: string;
  bienSo: string;
  ten: string;
  nhom: string;
  loai: string;
  xeMay: string;
  donVi: string;
  dangSuDung: boolean;
  hanhDong: HanhDong;
  lyDo?: string;
  thietBi: ThietBiTom | null;
  thietBiLienQuan?: ThietBiTom[];
  khacBiet: KhacBiet[];
  canhBao: string[];
  macDinhChon: boolean;
}
export interface BangRaSoat {
  tong: number;
  thongKe: {
    moi: number;
    capNhat: number;
    khongDoi: number;
    canXem: number;
    chiCoOLocal: number;
    matLienKet: number;
    tongThietBiDieuPhoi: number;
  };
  dong: DongRaSoat[];
  chiCoOLocal: ThietBiTom[];
  matLienKet: ThietBiTom[];
  daKeoLuc: string;
  /** true khi CATALOG_MASTER=thongke: danh mục thiết bị do Thống kê quản lý, chỉ được xem */
  khoaGhi: boolean;
}
export interface KetQuaApDung {
  tao: number;
  capNhat: number;
  boQua: number;
  loi: { idTaiSan: string; thongBao: string }[];
}

const TaiSanSyncService = {
  xemTruoc: async (): Promise<BangRaSoat> => {
    const res = await api.get("/devices/taisan-dong-bo/xem-truoc", { timeout: 60000 });
    return res.data.data;
  },
  apDung: async (ids: string[]): Promise<KetQuaApDung> => {
    const res = await api.post("/devices/taisan-dong-bo/ap-dung", { ids }, { timeout: 120000 });
    return res.data.data;
  },
};

export default TaiSanSyncService;
