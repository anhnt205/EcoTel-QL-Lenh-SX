import { ReactNode, useEffect, useState } from "react";
import api from "../config/api.config";
import { canUseWeb } from "../permissions/access";
import { AUTO_PARAM, parseOrigins, waitForCredentials, wantsAutoLogin } from "../utils/autoLogin";

const ALLOWED = parseOrigins((import.meta as any).env?.VITE_AUTOLOGIN_FROM);
// đọc NGAY khi tải trang, trước khi bộ định tuyến đổi địa chỉ
const AUTO = ALLOWED.length > 0 && wantsAutoLogin(window.location.search);

const storedUsername = (): string => {
  try {
    return String(JSON.parse(localStorage.getItem("user") || "null")?.username || "");
  } catch {
    return "";
  }
};

/** Trả về câu báo lỗi, hoặc "" nếu vào được (hay không có gì để làm). */
async function autoLogin(): Promise<string> {
  const cred = await waitForCredentials(ALLOWED);
  if (!cred) return "";
  // đang đăng nhập đúng người này mà tự đăng nhập không được (đã đổi mật khẩu...) thì giữ nguyên phiên đang có
  const sameUser = Boolean(localStorage.getItem("token")) && storedUsername().toLowerCase() === cred.username.toLowerCase();
  try {
    const data = (await api.post("/auth/login", cred)).data.data;
    if (!canUseWeb(data.user)) throw new Error('Tài khoản nhân viên chưa được bật "Phần mềm Thống kê" — liên hệ quản trị để bật.');
    localStorage.setItem("token", data.token);
    localStorage.setItem("user", JSON.stringify(data.user));
    return "";
  } catch (e: any) {
    if (sameUser) return "";
    // máy dùng chung: không để lại phiên của người khác
    localStorage.removeItem("token");
    localStorage.removeItem("user");
    return e?.response?.data?.message || e?.message || "Đăng nhập thất bại";
  }
}

let running: Promise<string> | null = null; // StrictMode chạy effect 2 lần ở dev — chỉ làm một lượt

/**
 * Tab mở từ menu của phần mềm Điều phối (`?tudong=1`): đăng nhập xong mới dựng ứng dụng, nên không loé màn đăng nhập
 * và không đụng phiên cũ đã hết hạn. Truy cập bình thường thì dựng ứng dụng ngay, không đổi gì.
 */
export default function AutoLoginGate({ children }: { children: ReactNode }) {
  const [ready, setReady] = useState(!AUTO);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!AUTO) return;
    running ??= autoLogin();
    running.then((message) => {
      const url = new URL(window.location.href);
      url.searchParams.delete(AUTO_PARAM);
      window.history.replaceState({}, "", url.pathname + url.search + url.hash);
      if (message) setError(message);
      else setReady(true);
    });
  }, []);

  if (ready) return <>{children}</>;
  return (
    <div style={{ minHeight: "100vh", display: "flex", flexDirection: "column", gap: 12, alignItems: "center", justifyContent: "center", fontFamily: "sans-serif", padding: 16, textAlign: "center" }}>
      {error ? (
        <>
          <div style={{ color: "#b91c1c" }}>Không tự đăng nhập được: {error}</div>
          <button type="button" onClick={() => setReady(true)} style={{ padding: "8px 20px", cursor: "pointer" }}>
            Đăng nhập bằng tay
          </button>
        </>
      ) : (
        <div style={{ color: "#475569" }}>Đang đăng nhập…</div>
      )}
    </div>
  );
}
