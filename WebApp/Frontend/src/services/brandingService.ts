import api from "../config/api.config";

// Cấu hình giao diện do máy chủ trả về (KHÔNG chứa nội dung logo, chỉ cờ + phiên bản để cache URL ảnh)
export interface BrandingRaw {
  softwareName: string;
  companyName: string;
  primaryColor: string;
  hasLogo: boolean;
  logoVersion: number | null;
  /** Ảnh nền banner đầu trang (máy chủ cũ hơn không trả hai trường này → coi như chưa có) */
  hasBanner?: boolean;
  bannerVersion?: number | null;
  /** Độ cao banner 0..100 % so với mặc định (0 = ẩn banner); máy chủ cũ không trả → 100 */
  bannerScale?: number;
  /** Nền mặc định trang Tổng quan; máy chủ cũ không trả → dark */
  overviewMode?: "dark" | "light";
}

// Trường nào vắng mặt thì giữ nguyên; chuỗi rỗng / null thì xoá về mặc định
export interface BrandingPayload {
  softwareName?: string;
  companyName?: string;
  primaryColor?: string;
  logo?: string | null; // data URL của ảnh logo
  banner?: string | null; // data URL của ảnh nền banner (null = về ảnh mặc định)
  bannerScale?: number | null; // độ cao banner 0..100 % (0 = ẩn, null = mặc định 100)
  overviewMode?: "dark" | "light" | null; // nền mặc định trang Tổng quan (null = dark)
}

const BrandingService = {
  get: async (): Promise<BrandingRaw> => {
    const res = await api.get("/settings/branding");
    return res.data.data;
  },
  save: async (payload: BrandingPayload): Promise<BrandingRaw> => {
    const res = await api.put("/settings/branding", payload);
    return res.data.data;
  },
  reset: async (): Promise<BrandingRaw> => {
    const res = await api.delete("/settings/branding");
    return res.data.data;
  },
  bannerUrl: (version?: number | null): string =>
    `${api.defaults.baseURL}/settings/branding/banner?v=${version ?? 1}`,
  logoUrl: (version: number | null): string =>
    `${api.defaults.baseURL}/settings/branding/logo?v=${version ?? 1}`,
};

export default BrandingService;
