import { useEffect, useRef, type RefObject } from "react";

/**
 * Dán (Ctrl+V) vào cửa sổ "Nhập liệu thông minh" — dùng chung cho 3 cửa sổ (danh mục thường, Lưới, STD).
 *
 * Hai lỗi cũ mà hook này chữa:
 *  1. Nghe sự kiện dán ở khung cửa sổ: chỉ nhận khi con trỏ đang nằm TRONG cửa sổ. Mở cửa sổ xong bấm Ctrl+V luôn (con trỏ còn ở
 *     nút mở phía sau) thì không có gì xảy ra. Giờ nghe ở cả trang trong lúc cửa sổ đang mở.
 *  2. Copy vùng ô trong Excel đặt lên clipboard CẢ chữ LẪN ảnh chụp vùng đó; code cũ thấy có ảnh là bỏ chữ để đi đọc ảnh (OCR) —
 *     chậm, đọc sai, hoặc không ra gì. Giờ ƯU TIÊN CHỮ (chính xác tuyệt đối); chỉ khi clipboard không có chữ mới đọc ảnh.
 *
 * Con trỏ đang ở một ô nhập KHÁC (vd ô sửa trong bảng xem trước) thì không can thiệp — để ô đó dán như thường.
 */
export function useQuickImportPaste({
  onText,
  onImage,
  textareaRef,
  busy = false,
}: {
  onText: (text: string) => void;
  onImage: (img: Blob) => void;
  /** Ô chữ chính của cửa sổ — dán vào đây vẫn được xử lý (thay vì chèn chữ thô vào ô). */
  textareaRef: RefObject<HTMLTextAreaElement | null>;
  /** Đang đọc file/ảnh: bỏ qua lần dán mới. */
  busy?: boolean;
}) {
  const cb = useRef({ onText, onImage, busy });
  cb.current = { onText, onImage, busy };

  useEffect(() => {
    const onPaste = (e: ClipboardEvent) => {
      if (e.defaultPrevented || cb.current.busy) return;
      const t = e.target as HTMLElement | null;
      const editable = !!t && t !== document.body && (/^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName) || t.isContentEditable);
      if (editable && t !== textareaRef.current) return;

      const cd = e.clipboardData;
      if (!cd) return;
      const text = cd.getData("text/plain");
      if (text.trim() !== "") {
        e.preventDefault();
        e.stopPropagation();
        cb.current.onText(text);
        return;
      }
      const img = Array.from(cd.files).find((f) => f.type.startsWith("image/"));
      if (img) {
        e.preventDefault();
        e.stopPropagation();
        cb.current.onImage(img);
      }
    };
    document.addEventListener("paste", onPaste);
    return () => document.removeEventListener("paste", onPaste);
  }, [textareaRef]);
}
