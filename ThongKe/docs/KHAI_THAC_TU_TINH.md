# Nhập liệu Khai thác theo Phân loại — logic nghiệp vụ các cột tự tính

Bắt đầu áp dụng ngày 2026-11-30. Nguồn công thức: file `Book3.xlsx` do chủ dự án gửi (sheet THAN, sheet ĐẤT, dòng công thức 6),
xem bản trích đầy đủ ở `docs/_source/khai-thac-book3-formulas.md`. Tên trường trên form giữ **đúng như chủ dự án gõ**.

## 1. Luồng nhập

1. **Một form chung cho than và đất** (chủ dự án 2026-11-30: "gom nhập chung 1 form, không tách đất/than"; "dựa theo Chủng
   loại hàng để hiển thị tính các cột sản lượng liên quan"). Không chọn Phân loại nữa: theo **Chủng loại hàng** của từng dòng,
   cụ thể là chữ đầu Sản phẩm nghiệm thu của nó (S hoặc D là Đất, còn lại là Than — cùng quy tắc tính sản lượng), máy tự tính
   các cột của mục 3 (Than) hoặc mục 4 (Đất). Cột của loại kia để trống; ô Hệ số TĐ của loại kia bị khoá. Khi lưu, Phân loại của
   chuyến tự gán THAN/DAT để bảng danh sách hiện cột Phân loại.
2. Mỗi dòng là một số xe với số chuyến của xe đó. Các dòng cùng **Ngày + Ca + Máy xúc + Tầng xúc** được gom thành một phiếu khi lưu.
3. Lưu xong thì dữ liệu vào **Đối chiếu** ngay, ghép với Vận tải theo đầu xe như trước đây.
4. Các cột xám là **tự tính**. Máy chủ tính lại mỗi lần mở xem, dùng số liệu danh mục đang có hiệu lực ở ngày của dòng. Kết
   quả không lưu cứng, nên sửa danh mục thì số liệu cũ tự cập nhật theo ("tạm tính").
5. Dòng thiếu danh mục thì ô tự tính để trống, và ô STT có dấu ⚠. Rê chuột vào dấu ⚠ để xem đang thiếu danh mục nào.

## 2. Các trường nhập

| Trường | Lấy từ |
|---|---|
| Năm, Tháng | Tự điền theo lịch hiện tại, sửa được |
| Ngày, Ca | Nhập |
| Số xe | Danh mục Thông tin xe |
| Chủng loại hàng | Danh mục Chủng loại hàng |
| Roda;2/3T;Khác | Chọn Đủ tải / Roda (2/3) / Khác (x/y). Đủ tải nhân 1, Roda nhân 2/3, Khác nhân x/y |
| Máy xúc | Danh mục Thông tin máy |
| **Khu vực xúc** | Danh mục Khu vực xúc. Trường mới, chủ dự án chốt 2026-11-30, dùng để tra Mô hình, Tỷ trọng và Hệ số đá thải |
| Tầng xúc | Nhập (vd +310, -15) |
| Nơi nhận tải (Vỉa xúc) | **Danh mục Nơi nhận tải**: cột "Vỉa xúc" + ghi chú của sheet Excel |
| Số chuyến | Nhập |
| Nơi dỡ tải (trước gọi "Nơi chuyển đến") | **Danh mục Nơi dỡ tải** (vd STTT1, STTT2) |
| Hệ số TĐ (Than); Hệ số TĐ đất, Hệ số TĐ bùn (Đất) | Nhập, mặc định 1 |

Form mới **không còn** Nơi chất tải, Số thẻ lương và Nhiên liệu, vì danh sách trường chủ dự án đưa không có các trường này.
Phiếu cũ vẫn giữ nguyên các giá trị đó, kể cả khi sửa qua form mới.

## 3. Công thức — form THAN

| Trường | Công thức |
|---|---|
| Mô hình (tạm tính) | Tra **danh mục Mô hình** theo Chủng loại hàng + Khu vực xúc + Chủng loại xe của Số xe, có hiệu lực ở ngày nhập. Làm tròn 1 chữ số, rồi × hệ số Roda |
| Tỷ trọng (tạm tính) | Tra **danh mục Tỷ trọng** (tỷ trọng quy ẩm) theo Chủng loại hàng + Khu vực xúc |
| Đơn vị QLTB | Đơn vị quản lý của Số xe |
| Nhóm tầng | `IF(Tầng<0; −1+TRUNC((Tầng+1)/15); TRUNC(Tầng/15)) × 15`, vd +310 → 300, −1 → −15, −16 → −30 |
| Than xít | Số chuyến × Mô hình × Tỷ trọng |
| Than xít ST1 / ST2 | Bằng Than xít nếu Nơi chuyển đến của dòng có trong **danh mục Hệ số xít** của tháng (cột ST1 hoặc ST2); nếu không có thì bằng 0 |
| Xít (tấn ST1) / Xít (tấn ST2) | Than xít ST1 / ST2 × Hệ số xít. Hệ số xít = Xít (tấn) ÷ Than xít (tấn) |
| Xít (tấn) | Xít (tấn ST1) + Xít (tấn ST2) |
| Xít (m3) | Xít (tấn) ÷ **Hệ số đá thải** của Khu vực xúc trong tháng |
| Than | Than xít − Xít (tấn ST1) − Xít (tấn ST2) |
| Than TĐ | Than × Hệ số TĐ |

## 4. Công thức — form ĐẤT

| Trường | Công thức |
|---|---|
| Mô hình (tạm tính) | Tra **danh mục Mô hình** như form Than, × hệ số Roda, rồi làm tròn 2 chữ số |
| Tổng m3 | Mô hình × Số chuyến |
| Bùn nguyên khối (m3) | Bùn nguyên khối (m3/chuyến) ở **danh mục Hệ số tách bùn theo xe** (Số xe + Chủng loại hàng, tháng) × Số chuyến × hệ số Roda. Không có dòng hệ số thì bằng 0. Đúng công thức cột P sheet ĐẤT Book3 (2026-12-04 chủ dự án xác nhận "tính giống như book 3") |
| Bùn khối rời | Tương tự, dùng giá trị Bùn khối rời (m3/chuyến) — cột Q sheet ĐẤT |
| Đất nguyên khối (m3) | Tổng m3 − Bùn nguyên khối |
| Đơn vị QLTB, Chủng loại xe | Lấy theo Số xe |
| Nhóm tầng | Như form Than |
| Định mức ca | Tra **danh mục Định mức ca theo máy xúc** (Máy xúc, tháng) |
| Hệ số TĐ đất, Hệ số TĐ bùn | Nhập. Excel chưa có cột nào dùng hai hệ số này, phần mềm chỉ lưu lại |

## 5. Ba danh mục mới (menu Danh mục → Danh mục khác)

Cả ba danh mục khai **theo tháng**: cột "Thời gian" ghi từ tháng/năm đến tháng/năm. Cùng một khoá thì các dòng không được chồng
lấn thời gian.

### 5.1 Hệ số xít

- Mỗi dòng gồm: Thời gian, Nơi chuyển đến (danh mục Nơi dỡ tải), Cột (ST1/ST2), Xít (tấn), Than xít (tấn).
- Hệ số xít = Xít (tấn) ÷ Than xít (tấn), phần mềm tự tính và hiện ở cột "Hệ số xít".
- Khoá chống trùng: Nơi chuyển đến.
- Hằng số trong Excel nằm ở sheet THAN:
  - ô **U1** = `1245,06/15624,06` → khai một dòng cột ST1, Xít (tấn) 1245,06, Than xít (tấn) 15624,06;
  - ô **V1** = `645/6730` → khai một dòng cột ST2, Xít (tấn) 645, Than xít (tấn) 6730.
- Nơi chuyển đến STTT1 và STTT2 **chưa có trong danh mục Nơi dỡ tải**. Cần thêm hai nơi này trước khi khai hệ số.
- Ô **S4** = 2,617 (chia ra Xít (m3)) **không nằm ở danh mục này**. Giá trị đó chính là **Hệ số đá thải** của khu vực Cao Sơn,
  đã có danh mục riêng (Danh mục khác → Hệ số đá thải). Từ 2026-12-04 đã nạp **2,617** (ô S4 sheet THAN) cho CS và KC, tháng 01–12/2026. Hệ số xít: chỉ Nơi chuyển đến **STTT1** (cột ST1) và **STTT2** (cột ST2) bị trừ xít — "STTT" không tính xít, giống Excel.

### 5.2 Hệ số tách bùn theo xe

- Mỗi dòng gồm: Thời gian, Số xe, Chủng loại hàng (loại bùn), Bùn nguyên khối (m3/chuyến), Bùn khối rời (m3/chuyến).
- Khoá chống trùng: Số xe + Chủng loại hàng.
- Bảng này thay bảng theo số xe ở sheet ĐẤT (cột AD..AZ). Cột Excel nhập vào ô nào như sau:

| Chủng loại hàng | Bùn nguyên khối (m3/chuyến) = cột Excel | Bùn khối rời (m3/chuyến) = cột Excel |
|---|---|---|
| BùnƯ (bùn ướt) | AU "BùnƯ" | AV "ĐấtC" ⚠ |
| BùnC (bùn chặn) | AW "BùnC" ⚠ | AZ "Bùn khối rời tách từ bùn chặn" |
| BùnT… (bùn trộn) | AL "Bùn NK tách từ bùn trộn" | AM "Bùn KR tách từ bùn trộn" |
| BCĐ | AW "BùnC" | AW "BùnC" ⚠ |

⚠ **Ba chỗ trong công thức Excel trông như bị lệch cột — chủ dự án kiểm lại giúp.** Vì phần mềm cho khai trực tiếp từng giá trị,
khai đúng số là được, không cần sửa code:

- BùnC lấy Bùn nguyên khối từ cột "BùnC" (AW). Trong khi đó có sẵn cột "Bùn NK tách từ Bùn chặn" (AY), đối xứng với cách bùn trộn
  dùng AL/AM.
- BùnƯ lấy Bùn khối rời từ cột "ĐấtC" (AV).
- BCĐ lấy **cùng** cột BùnC cho cả Bùn nguyên khối lẫn Bùn khối rời. Như vậy cộng hai cột bùn lại sẽ ra gấp đôi.

### 5.3 Định mức ca theo máy xúc

- Mỗi dòng gồm: Thời gian, Máy xúc, Định mức ca.
- Khoá chống trùng: Máy xúc.
- Bảng này thay bảng tra `BA25:BB190` của sheet ĐẤT. Định mức ca hiện chỉ để hiển thị, chưa có công thức nào dùng tới.

## 6. Khác biệt có chủ ý so với Excel

- **Than xít KHÔNG nhân hệ số Roda thêm lần nữa.** Excel viết `P = N × D × F × H`, trong đó D (Mô hình) đã nhân 2/3 khi Roda. Ở
  các dòng Roda, H là chữ "roda", nên Excel ra lỗi #VALUE!. Phần mềm chỉ nhân Roda một lần, trong Mô hình.
- Excel tra Mô hình và Tỷ trọng ở bảng riêng trong file, theo 2 hoặc 4 ký tự đầu của tên hàng. Phần mềm tra ở danh mục Mô hình và
  Tỷ trọng đang dùng cho Thống kê sản lượng (chủ dự án chốt), theo đúng Chủng loại hàng + Khu vực xúc + Chủng loại xe.
- Các cột khối lượng hiển thị 3 chữ số thập phân. Excel không làm tròn.

## 7. Cập nhật 2026-11-30 (chốt cuối của chủ dự án)

- **Form:** chọn **Phân loại** ở đầu form như cách ban đầu. Phân loại Than hiện các trường của sheet THAN; mọi phân loại khác
  hiện các trường của sheet ĐẤT. Ô Chủng loại hàng chỉ liệt kê hàng **cùng loại** (theo Sản phẩm nghiệm thu), nên Phân loại và
  Chủng loại hàng luôn khớp. Khi lưu, máy chặn dòng có hàng khác loại (trường hợp dán hoặc nhập thông minh).
- **Trường theo Book3** (chủ dự án: "dựa theo book3 để lấy các trường"). Form ĐẤT thêm:
  - Nơi nhận tải (Vỉa xúc): cột "Vỉa xúc + ghi chú" của sheet ĐẤT.
  - **Gộp vỉa**: Nhóm vỉa của Nơi nhận tải (Excel tra bảng vỉa → gộp vỉa).
  - **Tấn DDLT** = Tổng m3 × Hệ số Tấn DDLT; **TD.Tấn ĐLT** = Td.Tổng m3 × Hệ số TD.Tấn ĐLT. Hai hệ số lấy từ danh mục mới
    **Hệ số tấn DDLT**, khai theo tháng và theo Chủng loại hàng. Excel dùng hằng T1 = 2,282, U1 = 2,284 cho hàng "KC.SPNT" và
    "SPNT". Hệ thống chưa có hai chủng loại hàng mang đúng tên này, nên danh mục đang để trống; hàng chưa khai thì hai cột = 0.
  - **TD.Đất nguyên khối (m3)** = Hệ số TĐ đất × Đất nguyên khối.
  - **TD.Bùn nguyên khối (m3)** = Bùn nguyên khối × Hệ số TĐ bùn.
  - **TD.Bùn khối rời (m3)** = Bùn khối rời × Hệ số TĐ bùn.
  - **Td.Tổng m3** = TD.Đất nguyên khối + TD.Bùn nguyên khối.
- **Bảng xem** có đủ các cột trên, thêm cột Phân loại ở đầu.
- **Thanh lọc** Nhập liệu Khai thác giống Vận tải: Thời gian bắt đầu/kết thúc, Ca, Số xe, Tìm kiếm.
- **Đối chiếu** có thêm chế độ "Tổng theo xe – máy xúc": so tổng số chuyến theo Ngày + Ca + Số xe + Máy xúc.
