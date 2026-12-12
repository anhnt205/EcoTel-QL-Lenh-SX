# Chuyển sheet Excel mẫu thành mô hình báo cáo "bảng tính"

Sinh `frontend/src/modules/report/sheet/models/<MÃ ĐẦU BÁO CÁO>.json` từ một sheet của file Excel mẫu. Đầu báo cáo (bảng `report_heads`) có
`code` trùng tên file JSON thì màn Báo cáo tự dùng `SheetReportPage` (xem `docs/` mục báo cáo bảng tính trong `.factory/context.md`).

Cách chạy (máy không có Node — dùng docker, node:20-alpine; `exceljs` lấy từ volume/thư mục `node_modules` của frontend):

```bash
# thư mục /sp chứa conv.js, conv-config.json và các file .xlsx mẫu; /p là thư mục ThongKe
docker run --rm -v "$PWD/ThongKe:/p" -v "$MAU:/sp" -v tkfe_nm:/app/node_modules -w /sp node:20-alpine node conv.js
```

`conv-config.json` (xem `conv-config.example.json`): mỗi phần tử `{file, sheet, code, dataStart, maxRow?, maxCol?, keepAllText?, keepTextCols?}`.

- `dataStart`: hàng đầu tiên của vùng số liệu. Từ hàng này trở xuống số hằng (trừ cột A) bị xóa thành ô nhập tay; công thức giữ nguyên; công thức tham chiếu
  sheet khác hoặc chỉ gồm số (vd `=37+69`) cũng thành ô nhập tay. Hàng ẩn trong vùng số liệu được bỏ ẩn; cột ẩn giữ ẩn (có ô "Hiện cột mẫu đang ẩn").
- `keepAllText`: giữ mọi chữ ở vùng số liệu (danh sách thiết bị, chữ ký…); mặc định chỉ giữ chữ ở `keepTextCols` (mặc định cột A).
