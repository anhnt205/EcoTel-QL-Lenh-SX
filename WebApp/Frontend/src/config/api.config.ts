import axios from "axios";
import { showConfirmAlert } from "../components/Alert";

const API_URL = import.meta.env.VITE_BASE_API || "http://localhost:8080/api";

const api = axios.create({
  baseURL: API_URL,
  headers: {
    "Content-Type": "application/json",
  },
});

// Add a request interceptor
api.interceptors.request.use(
  (config) => {
    const token = localStorage.getItem("token");
    if (token) {
      config.headers.Authorization = `Bearer ${token}`;
    }
    return config;
  },
  (error) => {
    return Promise.reject(error);
  },
);

/** Vai trò của người đang đăng nhập (đọc từ bộ nhớ trình duyệt; lỗi/không có = không phải admin). */
const currentRole = (): string => {
  try {
    return String(JSON.parse(localStorage.getItem("user") || "null")?.role || "").toLowerCase();
  } catch {
    return "";
  }
};

// Add a response interceptor
api.interceptors.response.use(
  (response) => response,
  async (error) => {
    if (error.response?.status === 401) {
      localStorage.removeItem("token");
      localStorage.removeItem("user");
      window.location.href = "/login";
    }

    // KHOÁ DỮ LIỆU: lệnh đã hoàn thành quá 48 giờ — sửa lệnh, thêm/sửa/xoá báo chuyến và báo cáo ca đều bị máy chủ trả 409
    // (reason "expired" / "endTime"). CHỈ admin được mở khoá: hỏi xác nhận rồi gửi lại ĐÚNG yêu cầu đó kèm
    // `forceEditFrozen` (máy chủ kiểm lại vai trò và ghi lịch sử). Người khác nhận thông báo lỗi như thường.
    const cfg = error.config;
    const data = error.response?.data;
    if (
      error.response?.status === 409 &&
      (data?.reason === "expired" || data?.reason === "endTime") &&
      cfg &&
      !cfg.__unlockTried &&
      currentRole() === "admin"
    ) {
      cfg.__unlockTried = true;
      const ok = await showConfirmAlert(
        `${data.message || "Dữ liệu đã bị khoá."}\nBạn là quản trị viên: mở khoá để thực hiện thao tác này? Thay đổi sẽ được ghi lịch sử.`,
      );
      if (ok.isConfirmed) {
        let body = cfg.data;
        if (typeof body === "string") {
          try {
            body = JSON.stringify({ ...JSON.parse(body), forceEditFrozen: true });
          } catch {
            /* không phải JSON: chỉ gửi qua tham số */
          }
        }
        return api({ ...cfg, data: body, params: { ...(cfg.params || {}), forceEditFrozen: true } });
      }
    }
    return Promise.reject(error);
  },
);

export default api;
