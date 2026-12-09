import { IconButton, Tooltip, type SxProps, type Theme } from "@mui/material";
import { SettingsOutlined } from "@mui/icons-material";
import Swal from "sweetalert2";
import { canPromptInstall, downloadUrlShortcut, isStandalone, promptInstall } from "../utils/pwaInstall";

type Props = { size?: "small" | "medium"; color?: string; sx?: SxProps<Theme>; placement?: "bottom" | "right" };

/** Biểu tượng cài đặt cạnh chuông thông báo: bấm để thêm shortcut phần mềm ra màn hình desktop. */
export default function AddShortcutButton({ size = "medium", color, sx, placement }: Props) {
  const onClick = async () => {
    if (isStandalone()) {
      await Swal.fire({ icon: "info", title: "Đã cài đặt", text: "Phần mềm đang chạy dạng ứng dụng — shortcut đã có sẵn trên máy này.", confirmButtonText: "Đóng" });
      return;
    }
    if (canPromptInstall()) {
      const ok = await promptInstall();
      if (ok) {
        await Swal.fire({
          icon: "success",
          title: "Đã thêm phần mềm",
          text: "Shortcut đã được tạo ở màn hình desktop / Start. Nếu chưa thấy trên desktop, mở ứng dụng vừa cài → menu ⋮ → Cài đặt, hoặc kéo biểu tượng từ Start ra desktop.",
          confirmButtonText: "Đóng",
        });
      }
      return;
    }
    // Trình duyệt không cho cài trực tiếp (Safari, Firefox, hoặc địa chỉ không phải https): tải file lối tắt + hướng dẫn
    downloadUrlShortcut();
    await Swal.fire({
      icon: "info",
      title: "Thêm shortcut ra màn hình",
      html:
        "Máy đã tải file <b>.url</b> về — kéo file đó ra màn hình desktop là xong.<br/><br/>" +
        "Cách khác: <b>Chrome/Edge</b> → menu ⋮ → <i>Lưu và chia sẻ</i> → <i>Cài đặt trang dưới dạng ứng dụng</i> (hoặc <i>Tạo lối tắt…</i>).<br/>" +
        "<b>iPhone/iPad (Safari)</b>: nút Chia sẻ → <i>Thêm vào Màn hình chính</i>.",
      confirmButtonText: "Đã hiểu",
    });
  };
  return (
    <Tooltip title="Thêm shortcut ra màn hình" placement={placement}>
      <IconButton size={size} color={color ? undefined : "inherit"} onClick={onClick} sx={{ ...(color ? { color } : {}), ...(sx as object) }}>
        <SettingsOutlined fontSize={size === "small" ? "small" : "medium"} />
      </IconButton>
    </Tooltip>
  );
}
