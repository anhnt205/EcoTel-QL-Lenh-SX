import axios from "axios";
import { tokenService } from "../auth/tokenService";
import { isEmbedded, requestParentToken } from "./embed";

const API_URL = import.meta.env.VITE_API_KONG_URL;

const api = axios.create({
  baseURL: API_URL,
  headers: { "Content-Type": "application/json" },
});

api.interceptors.request.use((config) => {
  const token = tokenService.getAppToken();
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

let refreshPromise: Promise<string> | null = null;

async function doRefresh(): Promise<string> {
  // Nhúng trong Điều phối: xin token mới từ khung cha thay vì gọi /auth/refresh.
  if (isEmbedded()) {
    const appToken = await requestParentToken();
    tokenService.saveTokens(appToken, appToken);
    return appToken;
  }
  const stored = tokenService.get();
  if (!stored?.refreshToken) {
    throw new Error("No refresh token");
  }
  const { data } = await axios.post(`${API_URL}/auth/refresh`, {
    refreshToken: stored.refreshToken,
  });
  tokenService.saveTokens(data.appToken, data.refreshToken);
  return data.appToken;
}

/**
 * Lỗi không có câu tiếng Việt từ máy chủ (mất mạng, hết giờ, nginx 502/504 trả HTML, 401/403 từ bộ lọc quyền...) — axios chỉ có
 * câu tiếng Anh kiểu "Request failed with status code 502" / "Network Error". Đổi sang tiếng Việt (2026-12-08, chủ dự án:
 * "hiển thị tất cả các lỗi tiếng việt"). Câu tiếng Việt máy chủ gửi về (response.data.message) vẫn được giữ, không đụng tới.
 */
export function vietnameseErrorMessage(status: number | undefined, code: string | undefined): string {
  if (code === "ECONNABORTED" || code === "ETIMEDOUT") return "Máy chủ phản hồi quá lâu (hết thời gian chờ) — vui lòng thử lại.";
  if (code === "ERR_CANCELED") return "Yêu cầu đã bị huỷ.";
  if (!status) return "Không kết nối được máy chủ — kiểm tra mạng rồi thử lại.";
  if (status === 400) return "Dữ liệu gửi lên chưa hợp lệ — vui lòng kiểm tra lại.";
  if (status === 401) return "Phiên đăng nhập đã hết hạn — vui lòng đăng nhập lại.";
  if (status === 403) return "Bạn không có quyền thực hiện thao tác này.";
  if (status === 404) return "Không tìm thấy dữ liệu (có thể đã bị xoá) — tải lại trang rồi thử lại.";
  if (status === 409) return "Dữ liệu bị trùng hoặc đang được dùng ở nơi khác — vui lòng kiểm tra lại.";
  if (status === 413) return "File/dữ liệu gửi lên quá lớn.";
  if (status === 502 || status === 503 || status === 504) return "Máy chủ đang khởi động lại hoặc tạm thời không phản hồi — thử lại sau ít phút.";
  if (status >= 500) return "Lỗi máy chủ — vui lòng thử lại; nếu vẫn lỗi, báo quản trị hệ thống.";
  return `Lỗi (mã ${status}) — vui lòng thử lại.`;
}

function localizeError(error: any) {
  if (!error || typeof error !== "object") return error;
  const data = error.response?.data;
  const serverMsg = data && typeof data === "object" ? data.message : undefined;
  const vi = vietnameseErrorMessage(error.response?.status, error.code);
  if (data && typeof data === "object" && !serverMsg) data.message = vi; // 403/401 từ bộ lọc quyền không kèm câu nào
  try {
    error.message = serverMsg || vi;
  } catch {
    /* message chỉ đọc — bỏ qua */
  }
  return error;
}

api.interceptors.response.use(
  (response) => response,
  async (error) => {
    try {
      return await handleAuthError(error);
    } catch (e) {
      throw localizeError(e);
    }
  },
);

async function handleAuthError(error: any) {
  {
    const original = error.config;
    if (error.response?.status === 401 && !original._retry) {
      original._retry = true;
      try {
        if (!refreshPromise) {
          refreshPromise = doRefresh().finally(() => {
            refreshPromise = null;
          });
        }
        const newToken = await refreshPromise;
        original.headers.Authorization = `Bearer ${newToken}`;
        return api(original);
      } catch {
        // Refresh thất bại — xóa token và clear authStore để React cập nhật UI
        const { useAuthStore } = await import("@/stores/authStore");
        useAuthStore.getState().clearAuth();
        console.error("[Auth] Token refresh failed");
        return Promise.reject(error);
      }
    }
    return Promise.reject(error);
  }
}

export default api;
