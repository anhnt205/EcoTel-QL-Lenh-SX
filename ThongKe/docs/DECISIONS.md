# Nhật ký quyết định — THONGKE-CAOSON

Các quyết định nghiệp vụ/thiết kế đã được **chủ dự án chốt trực tiếp**.
Đây là nguồn sự thật cho những chỗ tài liệu gốc mâu thuẫn hoặc bỏ trống —
**không hỏi lại, không tự đổi**. Nếu cần đổi, thêm mục mới ghi rõ ngày và lý
do, đừng sửa mục cũ.

Mỗi mục ghi: bối cảnh → quyết định → hệ quả thiết kế → điểm cần lưu ý (nếu
có). "Điểm cần lưu ý" là những hệ quả tôi thấy được nhưng chưa được xác nhận
riêng — cần kiểm lại khi implement.

**Mục lục**

| Mã | Nội dung |
|---|---|
| QĐ-01 | Mức chi tiết đối soát CÓ Số xe |
| QĐ-02 | Thứ tự phép toán `Trừ vơi` |
| QĐ-03 | Công tắc chế độ tính TKE/trắc địa là chức năng người dùng |
| QĐ-04 | Tỷ trọng là danh mục khai báo theo thời gian |
| QĐ-05 | Thêm Danh mục Kỳ báo cáo |
| QĐ-06 | Khoá ghép "Nhóm vỉa + Máy xúc" trở thành Danh mục để CHỌN |
| QĐ-07 | Dòng chuẩn của bảng tính Excel |
| QĐ-08 | Dùng `BigDecimal` cho mọi số liệu nghiệp vụ |
| QĐ-09 | Hợp nhất `Material` vào `CargoType` |
| QĐ-10 | "Phân loại" trong các bảng tra là DAT/Than |
| QĐ-11 | Khoá cột ĐMNL dùng hậu tố theo quy tắc |
| QĐ-12 | HS điều chỉnh NLĐM: 12 tháng × (KC và CS) |
| QĐ-13 | Khu vực xúc: `CS`/`KC` là NHÓM |
| QĐ-14 | Khoá ghép cặp Đối chiếu BỎ "Loại hàng" — *thay thế QĐ-01* |
| QĐ-15 | Tháng chưa khai Kỳ nào = 1 Kỳ cả tháng — *bổ sung QĐ-05* |
| QĐ-16 | Chỉ dữ liệu đã duyệt đối chiếu mới được tính sản lượng |
| QĐ-17 | Chuyến đã duyệt phải qua "yêu cầu sửa" mới được sửa |
| QĐ-18 | Luồng trạng thái + màu dòng ở màn Đối chiếu |
| QĐ-19 | Chuyển trang KHÔNG được mất việc đang làm dở (tab + giữ trang sống) |
| QĐ-22 | Đối chiếu tự cập nhật realtime qua WebSocket, không cần reload |
| QĐ-20 | Gom nhóm Danh mục + bỏ 6 danh mục không dùng/trùng lặp |
| QĐ-21 | "Báo chuyến" chỉ hiện dòng CẢ HAI bên đã duyệt xong |
| QĐ-25 | Tính sản lượng được phép CHỈ trên phần đã duyệt (nới QĐ-16, lựa chọn mặc định ở màn Báo cáo) |
| **TG-01** | **TẠM GÁC — ngoại lệ `+15` và biến thể công thức Nhóm tầng** |

---

## TG-01 (2026-08-30) — TẠM GÁC: ngoại lệ `+15` và biến thể công thức Nhóm tầng

> **Trạng thái: chủ dự án yêu cầu TẠM BỎ QUA, sẽ trả lời khi có thêm thông
> tin.** Ghi lại đầy đủ ở đây để lúc đó không phải điều tra lại từ đầu.
> **Không tự quyết, không code phần này.**

### Vấn đề 1 — ngoại lệ `+15` cho đúng một tổ hợp

Trong sheet `tinh toan`, ô `AK1` (Nhóm tầng) có thêm một số hạng mà công
thức chuẩn ở dòng 5 **không có**:

```excel
AK1 = …(công thức Nhóm tầng chuẩn)… + IF(AND(D1="CS", E1="u8.", G1="12.", F1=160), 15, 0)
```

Nghĩa là: Khu vực xúc `CS` **và** Máy xúc `u8.` **và** Nơi nhận tải `12.`
**và** Tầng nhận tải `= 160` → cộng thêm **15** vào Nhóm tầng.

Ô `AK2` còn lạ hơn — **chỉ còn mỗi số hạng ngoại lệ**, và trỏ sang dòng 626:

```excel
AK2 = +IF(AND(D626="CS", E626="u8.", G626="12.", F626=160), 15, 0)
```

### Vấn đề 2 — hai định nghĩa Nhóm tầng khác nhau

Ô `AK3` dùng **quy tắc khác hẳn** cho nhánh không phải KC:

```excel
' Bản chuẩn (dòng 5) — nhánh không phải KC:
IF(F<0, -1+TRUNC((F+1)/15,0), TRUNC(F/15,0)) * 15

' Bản ở dòng 3 — nhánh không phải KC:
IF(F<5, TRUNC((F-4)/15,0), TRUNC((F+10)/15,0)) * 15 - 10
```

Khác nhau ở: mốc cắt `5` thay vì `0`, và kết quả **trừ đi 10**. Tức các
nhóm tầng **lệch 10 mét** so với bản chuẩn.

Bản này cũng xuất hiện ở sheet `'Cap nhat Slg ThanV+Dat B1'` ô `AP1`, nên
**không phải gõ nhầm một lần**.

### Vì sao đáng quan tâm

Nhóm tầng sai → khoá `Nhóm vỉa + Máy xúc` sai → tra sai bảng `STD` /
`AP Tdia` → **sai thể trọng → sai sản lượng**.

### Đã xác minh đến đâu

- Cả ba công thức đều **có thật** — đã kiểm lại bằng công cụ đọc XML đã sửa
  lỗi (không phải ảo do lỗi parser như một số kết luận trước đó).
- Cả ba **chỉ nằm ở dòng 1–3**, là vùng tiêu đề/nháp (sheet đóng băng 5 dòng
  đầu; dòng 4 là hàng tiêu đề; dữ liệu thật từ dòng 6).
- **Dòng chuẩn (dòng 5) và toàn bộ 55.161 dòng dữ liệu đều dùng bản chuẩn**,
  không có ngoại lệ `+15`, không có biến thể `-10`.

### Cần trả lời khi có thông tin

1. Ngoại lệ `+15` cho tổ hợp `CS / u8. / 12. / tầng 160` **còn hiệu lực
   không**? Nếu còn: vĩnh viễn hay chỉ đúng một kỳ? Còn ngoại lệ tương tự
   nào khác không?
2. Bản nào đúng cho khu vực **không phải Khe Chàm** — bản chuẩn hay bản
   lệch 10 mét? Hay mỗi bản áp cho một trường hợp riêng?

### Hướng xử lý tạm thời

Code theo **bản chuẩn ở dòng 5** (đã đặc tả tại `REQUIREMENT_SANLUONG.md`
mục 5.1), **không cài ngoại lệ `+15`**. Nếu sau này xác nhận ngoại lệ còn
hiệu lực thì **đưa vào danh mục dạng bảng ngoại lệ có điều kiện**, tuyệt đối
không viết cứng vào công thức — đúng nguyên tắc QĐ-06.

---

## QĐ-07 (2026-08-30) — Dòng chuẩn của bảng tính Excel

**Quyết định:** lấy **dòng 5** của sheet `tinh toan` (workbook `Tháng 5 đổi
tên xe.xlsx`) làm **dòng chuẩn để đọc công thức**.

**Lý do (không phải suy đoán — Excel tự chỉ định):** dòng 5 là **dòng
MASTER của shared formula**. Ô của nó khai báo công thức kèm phạm vi áp
dụng, các dòng khác chỉ trỏ về:

```xml
<c r="AL5"><f t="shared" ref="AL5:AL68" si="2">IF(Y5&gt;0,…)</f><v>207</v></c>
<c r="AL11"><f t="shared" si="2"/><v>207</v></c>
```

**Kèm theo:**
- **Dòng 4 = hàng tiêu đề** — 207 ô chứa tên cột tiếng Việt chính thức
  (`docs/_source/excel-tinhtoan-header-row4.txt`). Đây là nguồn tên cột,
  không phải suy từ công thức.
- Sheet đóng băng 5 dòng đầu (`ySplit="5"`) → **dữ liệu thật từ dòng 6**.
- Quy mô: **55.161 dòng × 206 cột** (A..GY), XML giải nén 783 MB.
- **Dòng 1250** dùng làm **dữ liệu kiểm chứng số học** — đã xác nhận chuỗi
  công thức của dòng 5 cho ra đúng số thật (xem `REQUIREMENT_SANLUONG_EXCEL.md`).

---

## QĐ-01 (2026-08-30) — Mức chi tiết đối soát CÓ Số xe

> ⚠️ **Phần khoá ghép cặp bên dưới ĐÃ ĐƯỢC THAY THẾ bởi QĐ-14
> (2026-09-08): bỏ `Loại hàng` khỏi khoá.** Nội dung gốc giữ nguyên để
> tra cứu. Điểm "đối soát ở mức chi tiết, CÓ Số xe" vẫn còn hiệu lực.

**Bối cảnh:** khoá ghép cặp chủ dự án nêu ban đầu (Ngày + Ca + Máy xúc +
Loại hàng) không có Số xe, trong khi cả hai bên đều nhập Số xe và bước Đối
soát lần 2 yêu cầu "gửi lệnh về bên nhập sai để sửa".

**Quyết định:** đối soát ở **mức chi tiết, có Số xe**.

```
Khoá ghép cặp = Ngày + Ca + Máy xúc + Loại hàng + Số xe
```

**Hệ quả thiết kế:**
- Bảng đối chiếu chỉ ra được đích danh cặp (máy xúc × xe) đang lệch → phiếu
  trả lại trỏ đúng bản ghi, đúng bên sai.
- Vẫn cộng lên được mức tổng theo máy xúc bất cứ lúc nào (roll-up).

Chi tiết: `REQUIREMENT_WORKFLOW.md` mục 6.4.

---

## QĐ-02 (2026-08-30) — Thứ tự phép toán `Trừ vơi`

**Bối cảnh:** đặc tả docx viết `Mô hình × Số chuyến − Trừ vơi / Tỷ trọng
ban đầu` — thiếu ngoặc nên đọc được hai cách cho kết quả khác nhau. Bảng
tính Excel đang chạy thật cho ra một cách, câu trả lời sơ bộ trong chat cho
ra cách kia.

**Quyết định:** theo **bảng tính thật**:

```
Tổng KLVC Thống kê (m3) ban đầu = Mô hình × Số chuyến − ( Trừ vơi ÷ Tỷ trọng )
```

Phép chia **chỉ áp lên Trừ vơi**, không áp lên cả biểu thức.

**Hệ quả thiết kế:** áp dụng cùng nguyên tắc cho công thức song song
`Tổng KLVC Tke (tấn) ban đầu chưa trừ đá` — phép nhân cũng chỉ áp lên Trừ
vơi:

```excel
CG5 = ROUND( ROUND(AJ5,3)*R5 − IF(AD5="DAT", AH5, AH5/CF5), 3)
CK5 = ROUND( CF5*AJ5*R5    − IF(AD5="than", AH5, AH5*CF5), 5)
```

**Điểm cần lưu ý:** cả hai công thức còn **phân nhánh theo Phân loại**
(`DAT` → trừ thẳng Trừ vơi; khác → trừ sau khi quy đổi) mà bản docx không
nêu. Đã lấy theo Excel.

Chi tiết: `REQUIREMENT_SANLUONG_EXCEL.md` mục 3.1.

---

## QĐ-03 (2026-08-30) — Công tắc chế độ tính (TKE / trắc địa) là chức năng người dùng

**Bối cảnh:** trong Excel, ô `'Cap nhat Slg ThanV+Dat B1'!$A$1` khi bằng
`"TKE"` thì **mọi hệ số trắc địa bị ép về 1**:

```excel
=IF('Cap nhat Slg ThanV+Dat B1'!$A$1="TKE", 1, INDEX('AP Tdia(m3-tan-tkm)'!…))
```

Tức hệ thống có hai chế độ tính. Tài liệu docx không nhắc tới.

**Quyết định:** đưa lên giao diện thành **một nút chuyển chế độ**. **Nhân
viên Thống kê** là người bật/tắt.

**Hệ quả thiết kế:**
- Chế độ là **thuộc tính của kỳ tính toán**, không phải cấu hình toàn hệ
  thống — hai kỳ khác nhau có thể ở hai chế độ khác nhau.
- Phải **lưu vết**: kỳ nào tính ở chế độ nào, ai bật, lúc nào. Số sản lượng
  không thể diễn giải được nếu không biết nó tính ở chế độ nào.
- Mọi báo cáo/kết xuất phải **hiển thị rõ chế độ** đang áp dụng.
- Chỉ vai trò Thống kê được thao tác; Nhân viên Kinh tế không.

**✅ Bổ sung (2026-08-30) — đổi chế độ trên kỳ ĐÃ CHỐT:** **cho đổi, nhưng
bắt mở khoá và ghi vết.**

Hệ quả thiết kế:
- Kỳ đã chốt ở trạng thái **khoá**. Muốn đổi chế độ phải **mở khoá trước** —
  đây là một hành động riêng, có quyền riêng (Thống kê), ghi lại **ai mở, lúc
  nào, lý do**.
- Sau khi đổi chế độ phải **tính lại** rồi **chốt lại** — không để kỳ ở trạng
  thái "đã mở khoá" lơ lửng.
- Vết phải lưu **giá trị sản lượng trước và sau**, không chỉ ghi "đã đổi chế
  độ". Không có số cũ thì không đối chiếu được với báo cáo đã phát hành.
- **Báo cáo đã xuất trước đó trở thành lỗi thời.** Cần đánh dấu/cảnh báo được
  điều này — nếu không, hai bản báo cáo cùng một kỳ với hai con số khác nhau
  sẽ cùng lưu hành mà không ai biết bản nào mới.

---

## QĐ-04 (2026-08-30) — Tỷ trọng là danh mục khai báo theo thời gian

**Bối cảnh:** Excel tra tỷ trọng thẳng từ sheet `Mohinh_TheTrong` theo
`Chủng loại hàng × Khu vực xúc`, **không có chiều thời gian**. Trong khi
docx mô tả một danh mục Tỷ trọng có khoảng hiệu lực `dd/mm/yy – dd/mm/yy`.

**Quyết định:** làm theo **docx** — đưa vào **Danh mục**, cho phép khai báo
giá trị **theo thời gian**. Khi tính toán thì căn cứ thời gian để lấy đúng
giá trị có hiệu lực.

**Hệ quả thiết kế:**
- Danh mục Tỷ trọng có khoá: `Chủng loại hàng × Khu vực xúc × khoảng hiệu
  lực`, giá trị: `Tỷ trọng (quy ẩm)`, `Tỷ trọng (không quy ẩm)`.
- Phải chặn **chồng lấn khoảng hiệu lực** trên cùng một khoá — nếu không,
  hai bản ghi cùng thoả sẽ cho kết quả tuỳ tiện.
- Phải xử lý **khoảng trống**: nếu không bản ghi nào có hiệu lực vào ngày
  cần tra → báo lỗi nghiệp vụ rõ ràng, tuyệt đối không âm thầm lấy 0.
- Nguyên tắc này nên áp cho **mọi tham số định mức khác** (hệ số mùa, hệ số
  hạng xe, định mức nhiên liệu, tỷ lệ đá thải…) — xem
  `REQUIREMENT_SANLUONG.md` mục 7.

**✅ Bổ sung (2026-08-30) — mốc thời gian tra cứu:** chủ dự án xác nhận lấy
theo **ngày/ca sản xuất của bản ghi**, KHÔNG phải ngày chạy báo cáo.

Hệ quả thiết kế:
- Việc tính lại **tái lập được**: chạy lại báo cáo tháng trước vào bất cứ lúc
  nào cũng ra đúng con số cũ, miễn danh mục không bị sửa hồi tố.
- Sửa hồi tố một dòng danh mục (đổi tỷ trọng của khoảng đã qua) **sẽ làm đổi
  số của kỳ đã chốt**. Nên khi chốt kỳ, lưu lại **giá trị tham số đã dùng**
  (hoặc id dòng danh mục + phiên bản), để sau này còn truy được vì sao ra con
  số đó.

---

## QĐ-05 (2026-08-30) — Thêm Danh mục Kỳ báo cáo

> ℹ️ **Đã được NỚI bởi QĐ-15 (2026-09-08):** tháng **chưa khai kỳ nào** thì
> tự động hiểu là 1 Kỳ = cả tháng, không báo lỗi. Quy tắc báo lỗi bên dưới
> vẫn giữ nguyên cho tháng ĐÃ khai kỳ nhưng khai thiếu/hở ngày.

**Bối cảnh:** cột `DL` trong sheet `tinh toan` chia tháng thành 5 kỳ:

```excel
=IF(B5<8,  "Kỳ 01, 1/5 den 7/5",
 IF(B5<15, "Kỳ 02, 8/5 den 14/5",
 IF(B5<22, "Kỳ 03, 15/5 den 21/5",
 IF(B5<29, "Kỳ 04, 22/5 den 28/5",
 IF(B5<32, "Kỳ 05, 29/5 den 31/5", 0)))))
```

Docx không nhắc tới kỳ báo cáo.

**Quyết định:** **thêm kỳ báo cáo**, và đưa vào **Danh mục kỳ báo cáo**
(không hard-code trong công thức như Excel đang làm).

**✅ Bổ sung (2026-08-30) — cách chia kỳ:** kỳ được **tạo trong danh mục với
khoảng thời gian**; việc gán một bản ghi vào kỳ nào là **căn cứ ngày của bản
ghi rơi vào khoảng nào**.

Tức số kỳ trong tháng KHÔNG cố định 5 — bao nhiêu kỳ là do người dùng khai
báo. Câu hỏi "tháng 2 có 4 hay 5 kỳ" vì thế **không còn đặt ra**: tháng 2 khai
mấy dòng thì có mấy kỳ.

**Hệ quả thiết kế:**
- Danh mục Kỳ báo cáo: `Năm`, `Tháng`, `Số kỳ`, **`Từ ngày`, `Đến ngày`**,
  `Tên hiển thị`, `Ghi chú`.
- **KHÔNG hard-code quy tắc 1-7 / 8-14 / …** trong công thức như Excel đang
  làm. Dãy đó chỉ là **giá trị mặc định gợi ý** khi tạo mới.
- Gán kỳ = tìm dòng danh mục có `Từ ngày ≤ ngày bản ghi ≤ Đến ngày`.
- Ba ràng buộc bắt buộc, cùng kỷ luật với QĐ-04:
  1. **Không chồng lấn** — một ngày không được thuộc hai kỳ.
  2. **Không hở** — mọi ngày trong tháng phải thuộc đúng một kỳ; nếu bản ghi
     rơi vào ngày chưa khai báo kỳ thì **báo lỗi nghiệp vụ rõ ràng**, không
     âm thầm bỏ qua hay dồn vào kỳ gần nhất.
  3. Khoảng của kỳ **nằm gọn trong một tháng** (chủ dự án nói "chia kỳ trong
     tháng").
- Nên có chức năng **sinh nhanh kỳ cho một tháng** theo mẫu mặc định rồi cho
  sửa — vì đây là danh mục lặp hàng tháng, bắt nhập tay 5 dòng × 12 tháng là
  vô lý.
- Báo cáo sản lượng phải lọc/nhóm được theo kỳ, bên cạnh ca/ngày/tháng.

**Điểm cần lưu ý:** kỳ cuối tháng ngắn hơn các kỳ khác (2–3 ngày). Khi so
sánh sản lượng giữa các kỳ, so số tuyệt đối sẽ lệch — báo cáo nên hiển thị
kèm **số ngày của kỳ** để người đọc không hiểu nhầm.

---

## QĐ-06 (2026-08-30) — Khoá ghép "Nhóm vỉa + Máy xúc" trở thành Danh mục để CHỌN

**Bối cảnh:** Excel dựng khoá tra cứu bằng **nối chuỗi** rồi `MATCH` khớp
tuyệt đối:

```excel
CR5 = CQ5&"_"&AK5&"_"&E5&BW5&"_"&D5
      & IF(I5="Băng tải.","_BK", IF(J5="SPNT.via","_ SPNT",""))
      & IF(J5="SPNT.via","", IF(AI5=2.25,"_2,25", IF(LEFT(K5,5)="dthai","_dthai","")))
```

= `Nhóm vỉa _ Nhóm tầng _ Máy xúc + Ký hiệu bùn _ Khu vực xúc + hậu tố`.
Sai một dấu chấm/dấu cách là tra trượt, Excel trả `#N/A` mà không cảnh báo
gì về nghiệp vụ. (Đã thấy dấu hiệu lỗi thật: một nơi ghi `"_ SPNT"` **có
dấu cách**, nơi khác ghi `"_SPNT"`.)

**Quyết định:** dựng thành **Danh mục** gồm đúng các thành phần `Nhóm vỉa +
Nhóm tầng + Máy xúc + Ký hiệu bùn + Khu vực xúc + hậu tố`. Người dùng
**chọn từ danh mục**, không nhập tay → chuỗi luôn khớp.

**Hệ quả thiết kế:**
- Danh mục lưu **các thành phần thành cột riêng** (khoá ngoại tới Nhóm vỉa,
  Máy xúc, Khu vực xúc…), chuỗi ghép chỉ là **giá trị hiển thị/xuất Excel
  sinh ra từ các cột đó** — không phải thứ người dùng gõ, cũng không phải
  khoá thật trong DB.
- Ràng buộc **duy nhất** trên tổ hợp thành phần.
- Khi tính toán, hệ thống tự suy tổ hợp từ dữ liệu chuyến. Nếu tổ hợp đó
  **chưa có trong danh mục** → **báo lỗi nghiệp vụ rõ ràng** ("chưa khai báo
  Nhóm vỉa+Máy xúc cho tổ hợp X"), tuyệt đối không trả 0 hay bỏ qua âm thầm.
  Đây chính là chỗ Excel đang im lặng trả `#N/A`.
- Áp dụng cùng cách cho các khoá ghép chuỗi khác trong sheet `tinh toan`:
  `EA` (HS điều chỉnh NLĐM = `ChủngLoạiXe_HạngXe_PhânLoại`), `DE` (cột tra
  bảng định mức nhiên liệu), `CO`, `DP`, `DR`.

Chi tiết: `REQUIREMENT_SANLUONG_EXCEL.md` mục 3.6 và 5.

---

## QĐ-08 (2026-08-30) — Dùng `BigDecimal` cho mọi số liệu nghiệp vụ

**Bối cảnh:** entity hiện dùng `Double`. Chuỗi 25 bước tính có `ROUND(...,3)`
và `ROUND(...,5)` xen kẽ → `Double` tích luỹ sai số. Chính bộ Excel đang cho
thấy điều đó: `96.828999999999994`, `382.47460000000001`.

**Quyết định:** dùng **`BigDecimal`**.

### Hệ quả phải chấp nhận

Số của hệ mới sẽ **lệch Excel ở khoảng 1e-13 trước khi làm tròn**. Sau khi
làm tròn theo đúng scale thì trùng khớp. Khi nghiệm thu, **so sau khi làm
tròn** — đừng so bit-for-bit với ô Excel.

### Quy tắc bắt buộc khi code

1. **Mọi phép chia PHẢI khai báo scale + `RoundingMode`.**
   `BigDecimal.divide(x)` không có scale sẽ **ném `ArithmeticException`** khi
   kết quả là số thập phân vô hạn tuần hoàn. Đây không phải rủi ro lý
   thuyết — công thức Mô hình có `IF(Z="roda", 2/3, …)`, và **2/3 chính là
   số vô hạn tuần hoàn**. Viết `divide(BD.valueOf(3), 10, HALF_UP)`.
   Chỗ thứ hai: `Tổng m3 = Khối lượng qua cân / Tỷ trọng`.
2. **So sánh bằng `compareTo(...) == 0`, KHÔNG dùng `equals`.**
   `new BigDecimal("2.50").equals(new BigDecimal("2.5"))` là `false` vì khác
   scale. Sai chỗ này là sai âm thầm, không có exception.
3. **Chính sách scale:** giữ scale trung gian **10** cho các bước không có
   `ROUND` trong Excel; **áp đúng scale của Excel tại đúng bước Excel làm
   tròn** (3 hoặc 5 chữ số, xem `REQUIREMENT_SANLUONG_EXCEL.md` mục 3).
   `RoundingMode.HALF_UP`.
4. **Cột DB đổi `double precision` → `numeric(p,s)`**, cần migration. Chọn
   `p`/`s` đủ rộng: khối lượng tới `numeric(18,5)`, hệ số `numeric(12,6)`.
5. **`LoadLevel.customValue` đang là `String`** (nhập dạng phân số `1/2`,
   `1/3`). Phải parse ra `BigDecimal` có kiểm tra, **không** `Double.parseDouble`.

### Phạm vi thay đổi (đã rà thật)

19 trường `Double` trong `model/`. Nhóm nghiệp vụ bắt buộc đổi: khối nhiên
liệu của `ExcavationReport`/`TransportReport` (8 trường), các chỉ tiêu tuyến
đường của `TransportReportTrip` (4 trường), `MaterialValueHistory.density`
/`dryDensity` (2 trường).

**18 file backend** tham chiếu trực tiếp các trường này (DTO request/response,
mapper, 2 Excel importer, `ReconciliationService`) và **10 file frontend**.
Đây là thay đổi chạm vào nhiều caller → **bắt buộc áp kỷ luật chống hồi quy**
(`CLAUDE.md` root, mục "Regression discipline"): khai báo phạm vi trước, tìm
hết caller trước khi sửa, đối chiếu diff với phạm vi đã khai sau khi sửa.

Lưu ý phía frontend: Jackson serialize `BigDecimal` thành **số JSON** nên
kiểu dữ liệu không vỡ, nhưng **số chữ số thập phân hiển thị sẽ đổi**
(`2.5` → `2.50000`). Cần rà lại chỗ format hiển thị.

### Không đổi (chưa cần)

`Coordinates.longitude/latitude`, `Device.capacity/power`, `Location.distance`
— không tham gia chuỗi tính sản lượng. Để nguyên, tránh mở rộng phạm vi vô ích.

---

## QĐ-09 (2026-08-30) — Hợp nhất `Material` vào `CargoType`

**Bối cảnh:** hệ thống có hai thực thể cùng mô tả "chủng loại hàng" —
`CargoType` (có `cargoGroup`) và `Material` (có `acceptedProduct` +
`MaterialValueHistory` chứa `density`/`dryDensity` theo khoảng thời gian).
Xem `DESIGN_SANLUONG.md` mục 2.4.

**Quyết định: HỢP NHẤT.** Chuyển `acceptedProduct` và lịch sử tỷ trọng về
`CargoType`.

**Hệ quả thiết kế:**
- `CargoType` nhận thêm: `acceptanceProduct` (khoá ngoại tới danh mục Sản
  phẩm nghiệm thu), `ttlClh`, và quan hệ tới `DensityParameter`.
- `DensityParameter` (mục 3.3) chính là bản viết lại của
  `MaterialValueHistory`, khắc phục 4 vấn đề đã nêu ở mục 2.4: có id riêng,
  `LocalDate` thay `LocalDateTime`, **bỏ giá trị mặc định `now()` cho
  `effectiveTo`**, và **thêm chiều Khu vực xúc**.
- Cần **di trú dữ liệu** từ `material_value_history` sang bảng mới. Phải
  kiểm tra dữ liệu thật trước: bao nhiêu bản ghi, có bản ghi nào `endTime`
  đang dính bẫy `now()` không.
- `Material`/`MaterialValueHistory` và các CRUD của nó **không xoá ngay** —
  giữ tới khi di trú xong và xác nhận không còn nơi nào dùng (quy tắc dự án:
  không tự ý xoá code nghiệp vụ).

**Điểm cần lưu ý:** `Material` còn có `mongoId` — dấu vết của cơ chế đồng bộ
MongoDB đã gỡ. Khi di trú thì bỏ trường này, không mang sang.

---

## QĐ-10 (2026-09-07) — "Phân loại" trong các bảng tra là DAT/Than, KHÔNG phải danh mục

**Bối cảnh:** ba bảng tra (ĐMNL, Năng suất xe, HS điều chỉnh NLĐM) đều có
một thành phần khoá gọi là "Phân loại". Ngày 06/09 chủ dự án từng chọn
"Chủng loại hàng + Phân loại" theo chữ trên mockup, dẫn tới việc dựng modal
sai. Rà soát lại Excel thật cho thấy khác.

**Quyết định: "Phân loại" = giá trị `DAT` / `Than`, tự suy ra**, đúng công
thức `AD5 = IF(OR(LEFT(AG5,1)="S", LEFT(AG5,1)="D"), "DAT", "Than")` — xét
CHỮ CÁI ĐẦU của Sản phẩm nghiệm thu, không phải tiền tố `Dat_`/`Than_`.

**Hệ quả:**
- Không cho người dùng chọn tay "Phân loại" ở 3 bảng tra này.
- Danh mục `Classification` ("Phân loại", thêm 06/09) **không dùng** cho 3
  bảng này. Giữ nguyên, chưa xoá (quy tắc dự án).
- Lưu ý khi so chuỗi: `AD` trả `"DAT"` viết HOA nhưng `"Than"` viết thường.
  Excel `MATCH` không phân biệt hoa thường, Java `equals` thì có → phải so
  `equalsIgnoreCase`.

## QĐ-11 (2026-09-07) — Khoá cột ĐMNL dùng hậu tố THEO QUY TẮC, không phải khu vực

**Bối cảnh:** `fuelNormKeys.ts` và `.factory/context.md` (lượt 6) từng kết
luận hậu tố thật chỉ có `.CS`/`.KC`. **Kết luận đó SAI.** Nguồn gốc:
`RA_SOAT_CHUAN_HOA_DANH_MUC.md:375` đặt tiêu đề "Khoá cột lưới Mô hình /
DMNL có HẬU TỐ KHU VỰC" nhưng bên dưới chỉ trích công thức của Mô hình.

**Quyết định: ĐMNL tra theo cột `DE` (`LoaiXe_DMNL`)**, dựng theo `DE5`:

```
gốc = Chủng loại xe (NL)                       [Device.fuelClass.code]
DC  = <Chủng loại xe> _ <chữ đầu Hạng xe>      vd "HM400-2R_C"

1. DC = "HM400-2R_C" và Chủng loại hàng ∈ {B.Loang*, B.Duot, DBuot,
   B.Duot.CN, Dbuot.CN}                                   → gốc + ".Bun"
2. DC ∈ {VolvoA40-GCoi_A, VolvoA40-F_C, HM400-2R_C} và (Chủng loại hàng
   bắt đầu "bundac" | Nơi dỡ tải ∈ {"Cạp đường.","Cạp công nghệ."} |
   Nơi dỡ tải bắt đầu "Cạp" | SPNT = "Dat_CN")             → gốc + ".Dat"
3. Nơi dỡ tải = "Băng tải." | Chủng loại hàng ∈ {SPNT.via,
   SPNT_uot.via}                                          → gốc + ".BK"
4. còn lại                                        → gốc + "." + Phân loại
```
Khoá cột đầy đủ = `<kết quả trên>_<cung độ>`, vd `CAT777E.BK_0,05`.

**Bằng chứng sống** (dòng 1250 Excel): `DQ=CAT777E`, `DA=CAT777E.CS`,
`DE=CAT777E.BK`, `CZ=CAT777E.CS.BK` — bốn chuỗi khác nhau, chỉ `DE` dùng
tra ĐMNL.

**Hệ quả:** `.CS`/`.KC` vẫn ĐÚNG nhưng chỉ cho **Mô hình** (cột `DA`) và
làm gốc khoá **Năng suất xe** (`LEFT(DA,len−3) & "." & Phân loại`). Ba họ
khoá phải tách riêng, không dùng chung một hàm.

## QĐ-12 (2026-09-07) — HS điều chỉnh NLĐM: 12 tháng × (KC và CS)

**Bối cảnh:** Excel dòng 5 chỉ tra 1 cặp cột KC/CS (`EC5 = INDEX($FX$5:$FY$50,
MATCH(EA5,…), MATCH(D5,$FX$4:$FY$4,0))`), nhưng vùng `FW..GY` có ~14 cặp
KC/CS — trông như các tháng. Mockup chủ dự án gửi có 12 tháng + 1 cột hệ
số năm.

**Quyết định: bảng có 12 tháng × 2 khu vực = 24 cột, cộng 1 cột hệ số năm**
(= trung bình cộng 12 tháng, theo QĐ trước đó trong lượt 7).

- Khoá DÒNG: `<Chủng loại xe (NL)> _ <chữ đầu Hạng xe> _ <DAT|Than>`
  (= `EA5`), vd `CAT777E_C_DAT`.
- Khoá CỘT: `<tháng>.<nhóm khu vực>`, vd `T6.CS`.
- Engine phải chọn cột theo **tháng của ngày sản xuất** + nhóm khu vực của
  chuyến — hiện `FuelCalculator` mới chỉ tra theo khu vực, phải sửa.

## QĐ-13 (2026-09-07) — Khu vực xúc: nhiều khu vực, `CS`/`KC` là NHÓM

**Bối cảnh:** mọi công thức Excel so `D5="CS"` / `D5="KC"`, nhưng danh mục
Khu vực xúc thực tế có nhiều khu (Khu Bắc, Khu Nam, Bãi thải…).

**Quyết định: giữ danh mục Khu vực xúc nhiều dòng, thêm thuộc tính "Nhóm
khu vực" nhận đúng 2 giá trị `CS` / `KC`.** Mọi công thức so khu vực phải
so theo NHÓM, không so mã/tên khu vực.

**Hệ quả — các chỗ đang so sai, phải sửa hết:**
- `ProductionKeys.vehicleFuelClassKey` — đang so mã khu vực với `"CS"`.
- `ReceivingFloorGroupCalculator` — đang so TÊN với `"Khe Chàm"`.
- `TripBaseCalculator` (nhánh `CS` + `DaXit.NK` → `Dat_SX`).
- `FuelCalculator.coalCnNkFactor` (nhánh `CS` + `SPNT.Baichua` + `HD465`).
- Đá thải: tỷ lệ theo khu vực (`FK5`) và quy đổi m3 (`FJ5`: 2,625 cho KC /
  2,617 cho CS).
- Khoá cột Mô hình (`.CS`/`.KC`) và khoá cột HS điều chỉnh.

---

## QĐ-14 (2026-09-08) — Khoá ghép cặp Đối chiếu BỎ "Loại hàng" — **thay thế QĐ-01**

> **Thay thế phần khoá ghép cặp của QĐ-01.** QĐ-01 vẫn đúng ở điểm "đối
> soát ở mức chi tiết, CÓ Số xe"; chỉ riêng thành phần `Loại hàng` bị loại
> khỏi khoá.

**Bối cảnh:** chủ dự án gửi ảnh chụp thật: Ca 2, xe 468, Máy xúc P17 bị
tách thành **2 dòng riêng** vì Vận tải ghi "Bùn nhão" (6 chuyến) còn Khai
thác ghi "Bùn dượt" (12 chuyến) — mất hẳn mục đích đối chiếu.

**Quyết định:** khoá ghép cặp gồm **đúng 4 trường**:

```
Khoá ghép cặp = Thời gian + Ca + Máy xúc + Số xe
```

**Lý do:** `Loại hàng` là một trong những giá trị mà đối chiếu **PHẢI SO
SÁNH xem hai bên có ghi lệch nhau không** (cùng với Số chuyến, Tải trọng,
Số thẻ lương) — không phải điều kiện để được phép ghép cặp. Đưa vào khoá
khiến đúng loại lệch mà đối chiếu cần bắt lại trở thành thứ khiến không
ghép được.

**Hệ quả:** `ReconciliationService.buildTransportKey`/`buildExcavationKey`
chỉ dùng 4 trường trên. Hai bên lệch bất kỳ trường nào trong 4 trường này
thì KHÔNG ghép — mỗi bên ra 1 dòng riêng (đúng, vì đó là 2 chuyến khác
nhau).

**Điểm cần lưu ý (đã xảy ra thật, 2026-09-09):** vì `Ca` nằm trong khoá,
chỉ cần form nhập liệu điền sai Ca là hai bên vĩnh viễn không ghép được.
Đã từng có lỗi API trả danh mục Ca giảm dần khiến form Vận tải tự điền sẵn
"Ca 4" — xem `.factory/context.md` lượt 18.

---

## QĐ-15 (2026-09-08) — Tháng chưa khai Kỳ nào thì tự động hiểu là 1 Kỳ = cả tháng — **bổ sung QĐ-05**

> **Nới quy tắc của QĐ-05.** QĐ-05 chốt "ngày rơi vào khoảng chưa khai báo
> kỳ thì báo lỗi nghiệp vụ rõ ràng" — vẫn giữ nguyên cho tháng ĐÃ khai kỳ
> (khai thiếu/hở ngày vẫn phải báo lỗi). Mục này chỉ xử lý tháng **chưa khai
> kỳ nào**.

**Bối cảnh:** chủ dự án báo tháng 9/2026 có chuyến đã duyệt nhưng "Báo cáo
thống kê" không ra số liệu. Nguyên nhân: tháng đó chưa từng khai Kỳ báo cáo
nào nên không có gì để tính.

**Quyết định (áp dụng cho MỌI tháng về sau, không phải xử lý riêng tháng
9):** tháng nào **không khai Kỳ nào** thì hệ thống **tự hiểu là 1 Kỳ trùm
cả tháng** (ngày 1 → ngày cuối tháng).

**Hệ quả:** `ReportPeriodService.getByMonth` gọi `ensureMonthHasPeriod` —
tự tạo đúng 1 `ReportPeriod` (`periodIndex=1`, `note` ghi rõ là tự tạo) khi
tháng đó chưa có kỳ nào. Tháng đã có **bất kỳ** kỳ nào thì KHÔNG đụng vào —
đó là lựa chọn chủ động tách kỳ theo tuần, vẫn phải qua đúng kiểm tra
"không hở" của QĐ-05.

---

## QĐ-16 (2026-09-08) — Chỉ dữ liệu ĐÃ DUYỆT đối chiếu mới được dùng tính sản lượng

**Bối cảnh:** engine đang tính sản lượng từ MỌI chuyến Vận tải bất kể trạng
thái duyệt. Chủ dự án xác nhận đây là SAI.

**Quyết định:** `ProductionCalculationService.calculatePeriod` chỉ chấp nhận
chuyến ở trạng thái `APPROVED`. Còn chuyến chưa duyệt thì **báo lỗi tổng
hợp liệt kê rõ**, không âm thầm tính thiếu.

**Áp dụng ngay cho MỌI kỳ, kể cả kỳ cũ** — chủ dự án chấp nhận rủi ro: kỳ
cũ sẽ không tính lại được cho tới khi duyệt bù qua màn Đối chiếu.

**Hệ quả:** gate đặt NGAY SAU khối kiểm tra rỗng và TRƯỚC khi xoá kết quả
cũ, để lỗi chặn sớm chứ không xoá mất dữ liệu đã tính rồi mới báo lỗi.

---

## QĐ-17 (2026-09-09) — Chuyến ĐÃ DUYỆT phải qua "yêu cầu sửa" mới được chỉnh sửa

**Bối cảnh:** trước đó sửa dữ liệu 1 chuyến đã duyệt ở màn nhập liệu khiến
chuyến (và cả quyết định đối chiếu) **âm thầm rớt về `PENDING`** — không
qua bước nào, không cảnh báo cho Thống kê rằng một dòng đã duyệt vừa bị đổi.

**Quyết định:** chuyến ở trạng thái `APPROVED` **không được sửa trực tiếp**.
Muốn sửa thì **Thống kê phải gửi yêu cầu sửa trước** (chuyển sang
`REVISION_REQUESTED`), lúc đó đơn vị mới được sửa + gửi lại.

**Hệ quả:** chặn ở CẢ 3 đường đổi dữ liệu chuyến, để không bypass được:
`TransportReportService.updateTrip`/`bulkUpdateTrips`,
`ExcavationReportService.updateTrip`/`bulkUpdateTrips`, và
`ReconciliationService.applyTripUpdate` (nút "Lưu" ngay trong Đối chiếu).
Đường Thống kê tự chuyển sang `REVISION_REQUESTED` (`saveDecisions`) KHÔNG
bị chặn — phải luôn cho phép bất kể trạng thái hiện tại.

**Chuyến `PENDING` thì vẫn sửa thoải mái** — sửa xong tự về `PENDING` và
hiện ngay ở Đối chiếu, không cần thao tác "gửi lại" riêng.

---

## QĐ-18 (2026-09-09) — Luồng trạng thái + màu dòng ở màn Đối chiếu

**Quyết định:** vòng đời một dòng đối chiếu và màu tương ứng:

| # | Tình huống | Màu | Trạng thái dòng |
|---|---|---|---|
| 1 | Vận tải đã gửi **và** Khai thác đã gửi, chờ đối chiếu | **VÀNG** | `PENDING` (đủ 2 bên) |
| 2 | Thống kê gửi yêu cầu sửa | **ĐỎ** | `REVISION_REQUESTED` |
| 3 | Cả Vận tải và Khai thác **nhận được** yêu cầu sửa | ĐỎ | — |
| 4 | Đã sửa + gửi lại **đủ cả 2 bên** | **VÀNG** | `AWAITING_REAPPROVAL` |
| 5 | Thống kê duyệt xong | **TRẮNG** | `APPROVED` |

**Quy ước gốc, dùng để suy ra mọi trường hợp khác:**
- **VÀNG = đang chờ THỐNG KÊ xử lý** (cả lần gửi đầu lẫn sau khi sửa xong).
- **ĐỎ = đang chờ ĐƠN VỊ sửa** — chỉ cần **1 trong 2 bên** còn
  `REVISION_REQUESTED` là cả dòng vẫn đỏ (gửi lại 1 bên thôi chưa đủ).
- **TRẮNG = đã duyệt xong**, hoặc dòng mới có 1 bên (chưa đủ cặp để đối
  chiếu nên chưa tính là "chờ Thống kê").

**Hệ quả thiết kế:**
- Bên bị yêu cầu sửa thì **ẩn dữ liệu** của bên đó khỏi bảng (không xoá
  CSDL, chỉ trả `null` ở API); sửa/gửi lại xong thì hiện lại. Lịch sử các
  lần yêu cầu sửa xem qua icon "i" ở cột Sai lệch.
- Dòng **đã duyệt** thì cột "Sai lệch" hiện **dấu tích xanh** thay cho tam
  giác cảnh báo lệch — đã chốt xong thì không còn là việc phải xử lý.
- Màu phải tô ở **cấp Ô**, không chỉ ở cấp dòng: mỗi ô tự tô nền theo nhóm
  cột (xanh lá = Vận tải, xanh dương = Khai thác) sẽ **đè mất** nền tô ở
  `<tr>`. Vạch màu đầu dòng cũng phải đặt ở ô đầu tiên — border trên `<tr>`
  không render.
- Đơn vị nhận yêu cầu sửa ở **2 nơi, đồng bộ cả Vận tải lẫn Khai thác**:
  màn Đối chiếu (nút "Gửi lại" + icon xem ghi chú của Thống kê, ở cột
  "Thao tác" ngoài cùng phải) và màn Nhập liệu (badge **"Cần sửa"** + bộ
  lọc đếm số bản ghi cần sửa).

**Điểm cần lưu ý:** nút lưu ở màn nhập liệu ghi **"Lưu và gửi (F5)"** cho
cả thêm mới lẫn chỉnh sửa — vì mọi lần lưu đều đưa chuyến về "Chờ duyệt",
tức là đã gửi đi đối chiếu, không có khái niệm lưu nháp.

---

## QĐ-19 (2026-09-09) — Chuyển trang KHÔNG được mất việc đang làm dở

**Bối cảnh:** đang nhập liệu Vận tải, muốn xem thông tin bên Khai thác thì phải
tắt form đi; lúc quay lại phải nhập lại từ đầu. Mỗi lần đổi trang là toàn bộ
trang cũ bị huỷ sạch.

**Quyết định:**
1. **7 màn làm việc chính có TAB** (Nhập liệu Khai thác, Nhập liệu Vận tải, Đối
   chiếu, Báo chuyến, Báo cáo thống kê, Áp Trắc Địa, Định mức nhiên liệu) — mở
   nhiều màn cùng lúc, bấm qua lại không mất việc đang làm, đóng được từng tab.
2. **Các trang danh mục lẻ tuy KHÔNG lên thanh tab nhưng vẫn giữ dữ liệu đang
   nhập dở** khi rời trang rồi quay lại.

**Hệ quả thiết kế:**
- Một cơ chế chung cho cả hai: `KeepAliveOutlet` thay `<Outlet/>` — giữ lại phần
  tử React của từng trang đã vào, render tất cả và chỉ ẩn/hiện bằng CSS. Thanh
  tab chỉ là phần NHÌN THẤY của cơ chế đó, lọc riêng 7 màn chính.
- **Mỗi đường dẫn chỉ được chụp phần tử ĐÚNG MỘT LẦN** rồi tái sử dụng. Lấy phần
  tử mới từ `useOutlet()` ở mỗi lần render sẽ khiến React dựng lại trang từ đầu
  — mất sạch, đúng thứ đang muốn tránh.
- Màn chính không bao giờ bị dọn; trang phụ chỉ giữ **3 trang gần nhất (LRU)** để
  không phình bộ nhớ và không để truy vấn nền chạy vô tội vạ.
- **Cái bẫy phải nhớ:** modal/dropdown của Radix render thẳng ra `document.body`
  qua portal nên **CSS ẩn trang KHÔNG che được** — trang đang ẩn mà còn mở modal
  thì modal đó nổi đè lên tab đang xem. Xử lý tại ĐÚNG MỘT CHỖ: component
  `Dialog` dùng chung đọc `TabActiveContext` và tự ẩn khi tab của nó không hiện.
  Chỉ ép hiển thị `false`, KHÔNG đụng vào state của trang, nên quay lại tab là
  modal hiện lại đúng chỗ đang dở. Thêm loại overlay nào khác cũng phải theo
  cách này.

**Điểm cần lưu ý:** trang bị ẩn vẫn còn sống nên các truy vấn của nó vẫn có thể
chạy nền. Hiện chấp nhận được vì `refetchOnWindowFocus` đã tắt và số trang giữ
sống bị chặn trần. Nếu sau này thấy tải nặng thì chặn tiếp theo hướng tạm dừng
truy vấn của tab đang ẩn, đừng quay lại kiểu huỷ trang.

---

## QĐ-20 (2026-09-09) — Gom nhóm Danh mục + bỏ 6 danh mục không dùng/trùng lặp

**Bối cảnh:** 34 danh mục nằm phẳng một danh sách dài, phải cuộn mới tìm được;
trong đó có những danh mục không còn dùng vào việc gì.

### Quyết định 1 — gom thành 5 nhóm

| Nhóm | Gồm |
|---|---|
| Vật liệu, hàng hoá | Chủng loại hàng, Nhóm chủng loại hàng, Sản phẩm nghiệm thu |
| Vị trí | Nơi nhận tải, Nơi dỡ tải, Nơi chất tải, Khu vực xúc |
| Thiết bị | Thông tin xe, Thông tin máy, Chủng loại xe, Nhóm hạng xe, Hạng xe |
| Số trắc địa (STD) | STD (Đất CN), STD (Đất SX/Than SX) |
| Danh mục khác | 14 mục còn lại |

**Hệ quả:** cấu trúc menu để ở `frontend/src/layouts/catalog-menu.ts` dưới dạng
DỮ LIỆU, không viết thẳng JSX — menu được render ở HAI chỗ (màn rộng và màn
hẹp), trước đây chép tay riêng nên rất dễ sửa một nơi quên nơi kia. Muốn đổi
nhóm/thứ tự/nhãn thì sửa đúng file đó.

### Quyết định 2 — bỏ 6 danh mục (đã điều tra + kiểm chứng bằng SQL trước khi hỏi)

| Bỏ | Bằng chứng |
|---|---|
| **Phân loại** | `classifications` 0 bản ghi, 0 khoá ngoại trỏ tới, backend không chỗ nào đọc. Engine TỰ SUY Phân loại từ Sản phẩm nghiệm thu — đúng QĐ-10 |
| **Vật liệu** | `materials` 0 bản ghi; đã hợp nhất vào CargoType theo QĐ-09 |
| **Vị trí** (điểm đổ tải) | `locations` 7 bản ghi nhưng 0 khoá ngoại trỏ tới, 0 service đọc — dữ liệu mồ côi, đã bị thay bằng 4 danh mục địa điểm chuyên biệt |
| **Loại hàng** | Cùng bảng với "Chủng loại hàng", bản này chỉ XEM được |
| **Nhóm hàng** | Cùng bảng với "Nhóm chủng loại hàng", bản này chỉ XEM được |
| **Chủng loại xe + Phân loại** | Có ghi dữ liệu vào nhưng 0 nơi đọc ra; `FuelCalculator` tự dựng khoá riêng |

**Phạm vi bỏ — quan trọng:** chỉ gỡ khỏi **menu + bảng định tuyến + hằng số
route**, và xoá 6 component trang đã mất đường vào. **CỐ Ý KHÔNG đụng vào bảng
CSDL, entity hay API backend** — xoá dữ liệu là không thể hoàn tác, mà để lại
cũng không hại gì. Nếu sau này muốn dọn nốt phần CSDL thì làm riêng một lượt có
backup.

**Tạm gác:** **Mô hình** có hai bản song song — trang "Mô hình" mới (bảng
`model_periods` rỗng, engine KHÔNG đọc) và "Mô hình (lưới đầy đủ)" cũ (101 ô dữ
liệu thật, `TripBaseCalculator` đang đọc). Chủ dự án chốt **để nguyên, tính
sau** vì đấu trang mới vào engine là việc lớn đụng thẳng vào tính sản lượng.

---

## QĐ-21 (2026-09-09) — "Báo chuyến" chỉ hiện dòng CẢ HAI bên đã duyệt xong

**Bối cảnh:** chủ dự án báo sửa 1 chuyến Vận tải đã duyệt, "Lưu và gửi" xong
không thấy hiện ở Báo chuyến. Soát toàn luồng (Vận tải/Khai thác → Đối chiếu →
Duyệt → Sửa → Gửi lại → Báo chuyến → Báo cáo) phát hiện 2 tầng:

1. Đúng thiết kế (QĐ-17): sửa chuyến đã duyệt đưa về `PENDING`, cần Thống kê
   duyệt lại mới hiện lại ở Báo chuyến — không tự động.
2. **Lỗ hổng thật, nghiêm trọng hơn:** `ReconciliationService.search()` lọc
   `status=APPROVED` (nơi DUY NHẤT gọi là trang Báo chuyến) dùng **OR theo
   từng bên riêng lẻ** — chỉ cần 1 trong 2 bên APPROVED là đủ hiện dòng, không
   đòi cả cặp. Tái hiện được bằng dữ liệu thật: duyệt LỆCH chỉ 1 bên (qua
   đường "Yêu cầu chỉnh sửa" chỉ nhắm 1 bên) khiến dòng hiện "Đã duyệt" ở Báo
   chuyến dù bên kia **chưa từng được ai duyệt** — sai nguyên tắc QĐ-16.

**Quyết định:** lọc APPROVED ở Báo chuyến đòi **CẢ HAI bên cùng APPROVED**
khi dòng có đủ cả 2 bên. Dòng chỉ có 1 bên (chưa ghép cặp, bên kia null) vẫn
chỉ cần đúng bên đó APPROVED, không đòi ghép cặp giả.

**Hệ quả thiết kế:** sửa đúng 1 chỗ (`ReconciliationService.search()`), vì đây
là nơi DUY NHẤT gọi tham số lọc này — không đụng bộ đếm/thẻ lọc ở màn Đối
chiếu (tự tính client-side từ `reconciliationStatus`, không qua API này). Các
trạng thái lọc khác (`PENDING`, `REVISION_REQUESTED`) giữ nguyên OR — "còn ít
nhất 1 bên ở trạng thái đó" vẫn đúng ý nghĩa, và hiện không ai gọi filter đó
ngoài APPROVED.

**Điểm cần lưu ý:** gốc rễ sâu hơn vẫn còn — `saveDecisions`/`buildDecision`
cho phép `decision.status = APPROVED` dù request chỉ gửi 1 bên, trong khi
decision đã gắn cả 2 bên từ trước (giữ nguyên FK cũ). Nghĩa là **màu trắng
"Đã duyệt" ở chính màn Đối chiếu** (không chỉ Báo chuyến) vẫn có thể sai lệch
theo đúng cơ chế này nếu có đường gọi nào set APPROVED lệch 1 bên. Chưa sửa ở
tầng này — phạm vi lượt này chỉ chốt đúng phần Báo chuyến đã hỏi chủ dự án.
Cần bàn riêng nếu muốn chặn tận gốc ở `saveDecisions`.

---

## QĐ-22 (2026-09-10) — Đối chiếu tự cập nhật realtime qua WebSocket, không cần reload

**Bối cảnh:** chủ dự án: "khi thông tin được sửa ở vận tải hoặc khai thác sẽ
tự động cập nhật luôn ở đối chiếu, màu thay đổi luôn. Hiện tại tôi phải reload
lại trang mới lên." Kèm yêu cầu quan trọng: "làm sao để tôi deploy lên server
sẽ chạy được luôn" — giải pháp phải tự chứa trong repo dự án, không phụ thuộc
hạ tầng riêng của máy dev.

**Quyết định:** dùng WebSocket (Spring STOMP), nhưng CHỈ làm kênh báo hiệu
"có gì đó vừa đổi" — KHÔNG đẩy dữ liệu nghiệp vụ qua socket. Client nhận tín
hiệu rồi tự gọi lại đúng API tìm kiếm đã có sẵn.

**Lý do thiết kế này (quan trọng, đừng đổi sang đẩy dữ liệu qua socket sau
này mà không cân nhắc lại):** màu dòng/trạng thái tính từ đúng MỘT chỗ duy
nhất (`ReconciliationService.search`, đã test kỹ ở QĐ-18/QĐ-21). Nếu đẩy dữ
liệu qua socket sẽ tạo ĐƯỜNG THỨ HAI phải tính lại cùng logic đó — hai đường
dễ lệch nhau theo thời gian khi 1 bên được sửa mà quên sửa bên kia.

**Hệ quả thiết kế:**
- Mount ở `/api/ws` — CỐ Ý trùng tiền tố với REST, đi qua ĐÚNG block
  `location /api/` đã có sẵn ở nginx (chỉ thêm 3 dòng nâng cấp giao thức),
  không mở location mới. Deploy server thật không cần thêm cấu hình ngoài
  2 file `nginx_preview.conf`/`nginx_staging.conf` đã sửa sẵn trong repo.
- Xác thực JWT dời sang lúc client gửi frame STOMP `CONNECT` (không phải lúc
  bắt tay HTTP — trình duyệt không cho gắn header `Authorization` vào
  `WebSocket` constructor). Tái dùng đúng `JwtDecoder` bean có sẵn.
- **Chỉ gửi tín hiệu SAU KHI transaction đã COMMIT** (`@TransactionalEventListener(AFTER_COMMIT)`).
  Gửi sớm hơn sẽ khiến client refetch trước khi dữ liệu mới thật sự nằm trong
  CSDL — đọc lại đúng số cũ, tín hiệu vô nghĩa và rất khó tái hiện khi gỡ lỗi
  sau này.
- Mọi đường có thể đổi dữ liệu ảnh hưởng Đối chiếu đều phải bắn tín hiệu:
  `TransportReportService`/`ExcavationReportService` (mọi method ghi, cấp
  phiếu lẫn cấp chuyến) và `ReconciliationService` (`saveDecisions`,
  `resubmitTrips`, `updateTrips`).

**Điểm cần lưu ý:** máy dev dùng chung 1 gateway nginx ngoài repo dự án
(phục vụ mọi preview khác trên máy) — đã xin phép chủ dự án trước khi thêm
3 dòng nâng cấp giao thức tương tự vào đó để test được ngay. File đó KHÔNG
nằm trong repo này, không commit — khi deploy server thật không liên quan gì
tới nó.

## QĐ-23 (2026-09-10) — Phân quyền chuyển hẳn sang data-driven theo Chức vụ, bỏ Role tĩnh

**Bối cảnh:** chủ dự án yêu cầu thêm màn "Danh mục Hệ thống": Phòng ban (tick
chọn các chức năng được phép dùng), Chức vụ (thuộc 1 phòng ban, phân quyền
C/R/U/D/A chi tiết theo từng chức năng), và Tạo tài khoản (chỉ chọn Chức vụ).
Trước đó quyền tính tĩnh theo `Role` enum (EMPLOYEE/MANAGER/ADMIN, hard-code
trong `LocalAuthService.permissionsFor`) — không có khái niệm "phòng ban này
chỉ được dùng chức năng X, Y" hay "chức vụ này CRUD được gì".

**Quyết định (hỏi trực tiếp chủ dự án, chọn phương án khuyến nghị cả 2 câu):**
1. Bỏ hẳn Role khỏi việc tính quyền — không giữ Role làm lớp override song
   song. Quyền của mọi tài khoản tính 100% từ Chức vụ (bảng
   `position_permissions`). Tài khoản chưa gán Chức vụ → chỉ đọc (`r`) mọi
   resource, không thao tác gì (an toàn hơn khoá hẳn tài khoản).
2. Phòng ban là TRẦN quyền: `allowedResources` (bảng `department_resources`)
   liệt kê chức năng phòng ban được phép đụng tới. Chức vụ thuộc phòng ban
   chỉ được set C/R/U/D/A trong ĐÚNG tập đó — gửi lên resource ngoài tập bị
   `PositionService` từ chối (400, liệt kê rõ resource nào ngoài phạm vi).

**Bootstrap không khoá tài khoản admin:** tài khoản `admin`/`xemthu` seed sẵn
(trước đây role=ADMIN, quyền tính tĩnh full) được gán vào 1 Chức vụ mới
"Quản trị hệ thống" (`SUPERADMIN`, thuộc phòng ban kỹ thuật `ADMIN`) có đủ
C/R/U/D/A trên toàn bộ resource — script `backend/seed-danh-muc-he-thong.sql`,
CHẠY SAU khi backend đã boot ít nhất 1 lần (Hibernate `ddl-auto=update` tạo
bảng/cột mới trước). Đã chạy trên preview, xác nhận đăng nhập lại vẫn đủ
quyền như trước khi đổi cơ chế.

**Đã dựng thử 4 vai trò thật qua chính màn hình mới (không phải chỉ code),
đăng nhập từng tài khoản test xác nhận đúng phạm vi:**
- **Admin** (Chức vụ Quản trị hệ thống): full mọi resource.
- **Nhân viên vận tải**: đọc 12 danh mục phụ trợ (ca, đơn vị, vị trí, thiết
  bị, vật tư, người dùng, loại/nhóm hàng, các điểm nhận/dỡ/chất tải) + CRUD
  đủ `transport-reports`. Gọi `excavation-reports` → 403.
- **Nhân viên khai thác**: y hệt 12 danh mục trên + CRUD đủ
  `excavation-reports`. Gọi `transport-reports` → 403.
- **Nhân viên thống kê**: 12 danh mục + `reconciliation` (r/c/u — không cần
  `d`) + `production` (r/c — bấm "Tính lại kỳ" được) + `report-periods`
  (r/c — KHÔNG có `a`, nên "Mở khoá kỳ" vẫn 403, cố ý chỉ dành cho Admin
  theo đúng chủ ý gốc của QĐ-03). Gọi `transport-reports`/`excavation-reports`
  → 403.

**Lý do phải đọc kỹ 12 resource "danh mục phụ trợ" khi gán quyền cho 1 vai
trò mới (dễ quên, gây lỗi khó hiểu "màn trắng dropdown" chứ không phải lỗi
rõ ràng):** `useMasterData()` (`frontend/src/modules/dataentry/hooks/useMasterData.ts`)
luôn gọi hết 13 API danh mục một lượt (ca, đơn vị, vị trí, thiết bị, vật tư,
người dùng, loại/nhóm hàng, khu vực xúc, các điểm nhận/dỡ/chất tải) bất kể
trang chỉ hiển thị vài trường — thiếu quyền đọc (`r`) 1 trong số đó không sập
cả trang nhưng làm rỗng đúng dropdown liên quan, rất khó nhận ra là do thiếu
quyền chứ không phải do thiếu dữ liệu.

**Còn thiếu, NGOÀI phạm vi lần này:** `RoleGuard` phía frontend
(`modules/auth/components/RoleGuard.tsx`) hiện là no-op có sẵn từ trước
("Tạm thời chỉ kiểm tra authentication, bỏ qua phân quyền — TODO bật lại")
— sidebar vẫn hiện đủ mọi mục menu cho mọi tài khoản, chỉ bị chặn thật ở
tầng API (403). Muốn ẩn menu theo đúng quyền cần nối `RoleGuard`/sidebar với
claim `permissions` trong JWT — chưa làm, cần chốt riêng vì đụng tới UX
điều hướng của toàn app.

## QĐ-24 (2026-09-10) — Duyệt xong ở Đối chiếu thì tự tính lại báo cáo sản lượng

**Bối cảnh:** chủ dự án: "Khi dữ liệu đối chiếu được duyệt lưu sang báo
chuyến đồng thời phần báo cáo thống kê cũng được tính luôn." Trước đó
`ProductionCalculationService.calculatePeriod` chỉ được gọi thủ công qua nút
"Tính lại kỳ" ở màn Báo cáo thống kê (nút này VẪN GIỮ NGUYÊN — dùng khi cần
chủ động tính lại, ví dụ sau khi mở khoá kỳ hoặc đổi chế độ TKE).

**Quyết định:** `ReconciliationService.saveDecisions` gom ngày báo cáo của
các chuyến VỪA được duyệt (APPROVED) trong lần gọi, publish
`ReconciliationApprovedEvent` (tách riêng khỏi `ReconciliationChangedEvent`
dùng cho WebSocket QĐ-22 — event đó còn bắn từ `updateTrips`/`resubmitTrips`,
không liên quan tới duyệt, bắn oan sẽ tính lại kỳ không cần thiết). Listener
mới `ProductionAutoRecalculateListener` (`AFTER_COMMIT`, cùng pattern
`ReconciliationWebSocketNotifier`) tra kỳ chứa ngày đó (`ReportPeriodRepository.findByDate`)
rồi gọi `calculatePeriod` với đúng `tkeMode` kỳ đang dùng (đọc từ dòng
`ProductionResult` bất kỳ đã có của kỳ, mặc định `false` nếu kỳ chưa từng
tính lần nào).

**"Chưa đủ điều kiện" là bình thường, không phải lỗi:** `calculatePeriod`
đòi TOÀN BỘ chuyến trong kỳ phải APPROVED (QĐ-16) và kỳ chưa `locked` (QĐ-03)
— duyệt từng dòng lẻ tẻ (không phải duyệt hết 1 kỳ cùng lúc) sẽ liên tục rơi
vào `BadRequestException` "còn chuyến chưa duyệt". Listener CHỦ Ý chỉ log
mức debug cho trường hợp này (không phải lỗi hệ thống, không có cách nào báo
ngược cho người dùng vì đang chạy nền sau khi response đã trả về) — tính tự
động sẽ thành công đúng ở lần duyệt cuối cùng khiến cả kỳ sạch.

**Đã xác nhận:** backend khởi động sạch không lỗi wiring listener/event mới;
gọi `POST /production/calculate` qua UI với tài khoản Chức vụ Thống kê trả
về đúng 400 (không phải 403/500) ở kịch bản "còn chuyến chưa duyệt" — xác
nhận nhánh bắt lỗi của listener khớp đúng loại exception thật sự được ném.
Chưa test được đường tự động kích hoạt end-to-end (cần 1 kỳ có TẤT CẢ chuyến
đã khớp + duyệt hết, dữ liệu mẫu hiện tại không có kỳ nào đủ điều kiện) —
sẽ tự xác nhận khi có dữ liệu thật đủ điều kiện, logic đã review kỹ theo
đúng pattern QĐ-22 đã test.

## QĐ-25 (2026-11-04) — Tính sản lượng được phép CHỈ trên phần đã duyệt — **nới QĐ-16**

**Bối cảnh:** tháng 9/2026 nhập từ Excel chỉ duyệt được 9.840 cặp khớp (41,2% chuyến
Vận tải); phần còn lại (Vận tải tách nhiều dòng/tuyến còn Khai thác gộp 1 dòng, máy
xúc không có phiếu Khai thác, lệch thật) đúng quy tắc phải để nguyên ở Đối chiếu. QĐ-16
bắt cả kỳ phải sạch mới tính được nên "Thống kê sản lượng" tháng 9 hiện 0 dòng dù đã có
chuyến duyệt. Chủ dự án chốt trực tiếp (2026-11-04): *"Những phần nào khớp và được duyệt
thì tính sản lượng thống kê theo cái đó."*

**Quyết định:** `ProductionCalculationService.calculatePeriod(periodId, tkeMode, onlyApproved)`.
`onlyApproved=true` giữ ĐÚNG những chuyến vượt qua cùng bộ kiểm tra của QĐ-16 (Vận tải
`APPROVED` + có chuyến Khai thác ghép cặp cũng `APPROVED`) và BỎ QUA phần còn lại thay vì từ
chối cả kỳ. Nguyên tắc cốt lõi của QĐ-16 vẫn giữ: chuyến chưa duyệt không bao giờ lọt vào số
liệu; chỉ đổi cách phản ứng (bỏ qua + báo lại thay vì chặn cả kỳ).

**Không được âm thầm tính thiếu** (lo ngại gốc của QĐ-16) → ba lớp báo lại:
1. `CalculationSummary.excludedTripCount` + một dòng cảnh báo trong `warnings` + toast ở UI;
2. `ProductionReportSummaryResponse.unapprovedTripCount` (= tổng chuyến của kỳ − số chuyến đã
   tính) và băng cảnh báo cố định trên màn Báo cáo khi > 0;
3. Nếu KHÔNG chuyến nào đã duyệt → vẫn từ chối (`PeriodNotFullyApprovedException`), không xoá
   kết quả cũ.

**Phạm vi (cố ý hẹp):**
- Mặc định tầng API vẫn `onlyApproved=false` (nghiêm ngặt QĐ-16) → mọi caller khác không đổi.
- Nút "Tính lại kỳ" có ô **"Chỉ tính chuyến đã duyệt"**, MẶC ĐỊNH BẬT; bỏ chọn = nghiêm ngặt.
- **Tính lại tự động sau duyệt (QĐ-24) giữ NGHIÊM NGẶT**, không đổi — nếu cho nó tính từng phần
  thì mỗi lần duyệt lẻ sẽ tính lại cả kỳ (hàng chục nghìn chuyến) và liên tục ghi số liệu dở dang.
  Muốn cập nhật phần mới duyệt thì bấm "Tính lại kỳ".
- Chốt kỳ (QĐ-03) không bị chặn khi còn chuyến chưa duyệt — băng cảnh báo vẫn hiển thị; việc có
  nên chặn chốt kỳ dở là quyết định riêng, CHƯA chốt.

**Test:** `ProductionCalculationServiceOnlyApprovedTest` (5 ca: chỉ chuyến đã duyệt được đưa vào
tính, không chuyến nào đã duyệt → từ chối, chế độ mặc định vẫn nghiêm ngặt, số chưa duyệt ở màn
Báo cáo, kỳ chưa tính → 0); các test cổng duyệt cũ không đổi.

**Bổ sung QĐ-25 (2026-11-04, sau lần tính thật đầu tiên trên 9.840 chuyến đã duyệt của tháng 9):**
1. **Thiếu định mức NHIÊN LIỆU/NĂNG SUẤT không chặn sản lượng — CHỈ ở chế độ `onlyApproved`.**
   Tháng 9 có 1.308 chuyến đã duyệt (xe CAT777 hạng A và VOLVOA40-GCoi) không có cột trong lưới
   Năng suất xe; Excel của khách cũng trả `#N/A` cho các dòng này nên không có số để nạp. Engine ở chế
   độ này để ô nhiên liệu/năng suất của chuyến đó **null (không phải 0)** và báo MỘT cảnh báo gộp theo
   nguyên nhân + số chuyến; m³/tấn/Tkm không dùng các định mức này nên vẫn tính. Chế độ nghiêm ngặt
   giữ QĐ-04/QĐ-06 (thiếu là từ chối). **Đây là giả định chờ chủ dự án xác nhận** (bỏ chọn "Chỉ tính
   chuyến đã duyệt" là quay về chặn).
2. **Sửa lỗi khoá cột ĐMNL:** `FuelCalculator` truyền `CargoType.getCode()` (CLH-014) vào
   `ProductionKeys.fuelNormVehicleKey`, hàm này so với TÊN chủng loại hàng → ba nhánh (bùn HM400, đất
   cạp, SPNT vỉa → `.BK`) không bao giờ khớp. Nay truyền tên (đối soát với Excel: khớp 3.024/3.024
   nhóm xe-hàng-nơi dỡ). Test: `FuelCalculatorCargoKeyTest`.
3. **Hiệu năng:** `calculatePeriod` chuyển `FlushMode.COMMIT` khi tính — trước đó mỗi truy vấn tra cứu
   kích hoạt dirty-check toàn bộ thực thể đã nạp (chậm bậc hai: ~10 nghìn chuyến > 15 phút, nginx cắt
   504 sau 300 s).
4. **Cột P "Chênh cao thanh toán nhiên liệu" (đã sửa 2026-11-04):** nội suy DMNL trước đây dùng `totalRouteLiftM`; nay dùng `FuelCalculator.fuelPaymentLift` (công thức Excel, tái tạo đúng 24.368/24.368 dòng). CÒN lệch nhỏ: 3 dòng `Dthai.` ở ô Roda (Excel chỉ cộng phụ cấp Roda khi ô là chữ "Roda"; engine cộng) — chủ dự án quyết.
   `totalRouteLiftM`, Excel dùng cột P "Chênh cao thanh toán nhiên liệu" (gồm dốc cục bộ): 554/24.368 dòng
   nâng tải nằm ngoài [h1,h2] của Excel, 89 dòng lệch ĐMNL tới 4,1%.

**Chủ dự án chốt các điểm còn mở của QĐ-25 (2026-11-04):**
1. **"KLVC cuối" / "Số trắc địa" của than ở chế độ TKE — phương án A:** TKE quy đổi than_sx bằng
   tỷ trọng × `HS.THAN.TRUDA` (`ProductionCalculationService.tkeBulkDensity`), nên `final_ton`/`final_tkm`
   của than bằng đúng `total_ton`/`total_tkm` đã nhân hệ số than (trước đó chênh +6.564 t, +25.612 T.km).
2. **Phụ cấp Roda theo Excel:** chỉ ô chữ "Roda" mới cộng phụ cấp 0,5% nhiên liệu. Ô SỐ (vd 0,6667) là
   mức tải "Khác": hệ số mức tải = chính số đó, KHÔNG có phụ cấp Roda → dữ liệu nạp phải để
   `loadLevelType=OTHER`, không phải `RODA_2_3` (lỗi ánh xạ D6 lúc nạp tháng 9, đã sửa dữ liệu qua API).
3. **Năng suất xe thiếu cột (CAT777.DAT, VOLVOA40-GCoi.DAT/Than): không có bảng bổ sung** — giữ trống,
   giống `#N/A` của Excel (bảng QĐ 816/2025 có nhưng số khác bảng 3305, không trộn).
4. **`HS.THAN.TRUDA` theo Excel = 0,8938399** (DB lưu numeric(19,6) → 0,893840), thay cho 0,985 ở tài liệu cũ.
5. **Chốt kỳ KHÔNG bị chặn khi còn chuyến chưa duyệt**, nhưng màn Báo cáo luôn hiện băng báo VÀNG
   "Số liệu mới tính trên phần ĐÃ DUYỆT… còn N chuyến chưa duyệt đối chiếu KHÔNG nằm trong bảng này"
   (kể cả khi kỳ đã chốt).

---

## QĐ-26 (2026-11-13) — Đưa lại "Phân loại" và thêm "Loại hàng" thành danh mục độc lập (đảo một phần QĐ-20)

**Chủ dự án yêu cầu trực tiếp:** thêm hai danh mục nhỏ, mỗi danh mục gồm *Mã*, *Tên*, *Ghi chú*.
- **Phân loại** (`/api/classifications`, bảng `classifications` đã có sẵn từ 06/09): QĐ-20 đã gỡ khỏi menu nhưng cố ý giữ backend — nay bật lại menu + route `/danh-muc/phan-loai`.
- **Loại hàng** (danh mục nhỏ mới): đã làm rồi GỠ lại cùng ngày theo yêu cầu chủ dự án — chỉ còn backend `cargo_categories` (rỗng, không dùng), không có menu/route.
- Cả hai nằm trong nhóm menu "Vật liệu, hàng hoá". **Chưa có khoá ngoại/công thức nào đọc** hai danh mục này (engine vẫn tự suy Phân loại DAT/Than theo QĐ-10) — chỉ là danh mục tra cứu độc lập cho tới khi có yêu cầu gắn vào nghiệp vụ.

## QĐ-27 (2026-11-16) — BỎ chế độ TKE và BỎ lượt 3 (Tấn cuối cùng / Tkm cuối cùng)

Chủ dự án chốt trực tiếp: **bỏ chế độ TKE** (QĐ-03 phần "chế độ TKE", QĐ-25 phương án A về thể trọng TKE) và **bỏ Tấn cuối cùng / Tkm cuối cùng** vì chốt Báo chuyến là chốt luôn Thống kê sản lượng.

- Engine chỉ còn: lượt 1 (AL/AM/AN) → rào chắn 1 (AP Tdia: HS = STD ÷ Σ m3/tấn/tkm của khoá) → lượt 2 (m3/tấn/tkm trắc địa). Không còn rào chắn 2 (Ap Tkm) và lượt 3. Kỳ nào cũng tính theo số trắc địa → thiếu STD là lỗi nghiệp vụ (QĐ-04).
- API `/production/calculate` bỏ tham số `tkeMode`; `calculatePeriod(periodId[, onlyApproved])`.
- Các cột `production_results.tke_mode / final_ton / final_tkm` và `survey_coefficients.kind = AP_TKM` GIỮ trong DB (dữ liệu cũ), không ghi mới.
- HSTĐ (m3/tấn/tkm) lưu = HS của AP Tdia, trùng con số màn Áp Trắc địa.
- Tác động dữ liệu hiện có: 9.840 dòng tháng 9/2026 đang là kết quả chế độ TKE; chúng đổi sang chế độ trắc địa khi kỳ được tính lại (tự động sau Đối chiếu duyệt hoặc bấm tính lại) — cần đủ STD cho mọi khoá, kỳ đã chốt phải mở khoá mới tính lại.

### Bổ sung QĐ-27 (2026-11-16) — Áp hệ số trắc địa theo từng chỉ tiêu
Mỗi chuyến tính m3, tấn, tkm → cộng theo khoá (chính là bảng Áp trắc địa) → ba hệ số HSTĐ = STD ÷ tổng tương ứng → áp ngược **đúng hệ số của chỉ tiêu đó** cho từng chuyến:
`m3 trắc địa = m3 × HS m3`, `tấn trắc địa = tấn × HS tấn`, `tkm trắc địa = tkm × HS tkm`. Hai màn (Áp trắc địa, Thống kê sản lượng) là MỘT dữ liệu; tổng mỗi khoá khớp STD cả ba chỉ tiêu. Thể trọng (TĐ) chỉ còn là cột tham chiếu, không còn tham gia phép tính tấn. Chuyến CTNB giữ cách cũ (nhân hệ số chênh lệch riêng).

## QĐ-28 (2026-11-16) — Danh mục "Hệ số Than TKE trừ đá / KCS" (theo tháng)

Chủ dự án chốt (đọc hàm Excel `=(AL*AI-FK-IF(AD="THAN";AH;0))*IF(AG="than_sx";$AM$3;1)` và bảng): Tổng KLVC (tấn) của chuyến có Sản phẩm nghiệm thu `than_sx` nhân với `$AM$3` = **Hệ số KCS ÷ Hệ số Than TKE trừ đá** (190.993,45 ÷ 190.935,02 = 1,00031). Hai hệ số là số liệu THEO THỜI GIAN → danh mục mới `coal_coefficients`: MỘT cột **Thời gian** (chọn tháng/năm – tháng/năm, bao gồm cả hai đầu, lưu `effective_from`/`effective_to` = ngày đầu tháng), Hệ số Than TKE trừ đá, Hệ số KCS, Ghi chú; API `/api/coal-coefficients`, quyền `coal-coefficients`. Các dòng không được chồng lấn thời gian.
- Tháng không thuộc dòng nào → hệ số nhân = 1 (giữ nguyên số tấn); Hệ số Than TKE trừ đá = 0 → lỗi nghiệp vụ.
- Nhập liệu do chủ dự án tự làm (2026-11-16) — danh mục để TRỐNG, không có số seed.
- Thay hệ số `HS.THAN.TRUDA` = 0,893840 của danh mục "Hệ số" cũ — đó chỉ là GIẢ ĐỊNH của điều phối suy từ dữ liệu, không phải số của bảng tính; không còn được engine đọc.
- Chỉ `than_sx` nhân hệ số (đúng công thức Excel); `Than_CN` không nhân.

## QĐ-29 (2026-11-16) — Đá thải, Tổng km vận chuyển, danh mục Hệ số đá thải

Chủ dự án chốt trực tiếp:
- **Ô nhập Báo chuyến "Đá thải (tấn)"** (trường `waste_rock_ton` của chuyến vận tải, người dùng tự nhập) — trước đây có cột DB/API nhưng không có ô nhập trên giao diện.
- **Đá thải (tấn)** (cột bảng thống kê): Nhóm chủng loại hàng ≠ `THANV` → 0; = `THANV` → **giá trị tự nhập × Tổng KLVC TKE ban đầu chưa trừ đá (CK)**. Ba nhánh theo khu vực xúc / 2 ký tự cuối Nơi dỡ tải đều lấy chính giá trị tự nhập nên không phân nhánh. Tổng KLVC (tấn) trừ đúng Đá thải (tấn) này (`FK5`).
- **CK** = `ROUND(Tỷ trọng ban đầu × Mô hình × Số chuyến − IF(Phân loại = THAN, Trừ vơi, Trừ vơi × Tỷ trọng ban đầu), 5)` (công thức `CK5` của bảng tính, khớp QĐ-02); hiện ở cột "Tổng KLVC TE (tấn- ban đầu, chưa trừ đá)". Chuyến THANV có nhập đá thải mà chủng loại hàng chưa có Tỷ trọng (quy ẩm) trong danh mục → lỗi nghiệp vụ.
- **Đá thải (m3)** = Đá thải (tấn) ÷ **Hệ số đá thải** của KHU VỰC XÚC của chuyến trong tháng sản xuất. Hệ số lấy từ danh mục mới `waste_rock_coefficients` (Thời gian tháng/năm – tháng/năm, Khu vực xúc, Hệ số đá thải; API `/api/waste-rock-coefficients`, quyền `waste-rock-coefficients`) — 2,625 / 2,617 của bảng tính KHÔNG còn nằm cứng trong code, chủ dự án tự khai. Chưa có dòng cho khu vực + tháng → Đá thải (m3) để TRỐNG (không phải 0); cùng khu vực không được chồng lấn thời gian; khu vực xúc đã có hệ số thì không xoá được.
- **Tổng km vận chuyển** = Cung độ toàn tuyến × Số chuyến.

## QĐ-30 (2026-11-16) — Hệ số ĐMNL và BSNL "tạo động" (năm danh mục)

Chủ dự án chốt: các hằng số của chuỗi ĐMNL và BSNL không nằm cứng trong code nữa mà khai ở **năm danh mục** (cùng bảng `fuel_norm_factors`, API `/api/fuel-{season,rank,renovation,coal,bsnl}-factors`, quyền cùng tên, mục "Danh mục khác"):
1. **Hệ số ĐMNL theo mùa** (Thời gian, hệ số) — trước: tháng 6–9 → 1,03.
2. **Hệ số ĐMNL theo hạng xe** (Thời gian, Hạng xe/máy, hệ số) — trước: A 0,97 · B 1 · C1 1,04 · khác 1,06.
3. **Hệ số ĐMNL theo cải tạo ben** (Thời gian, hệ số) — nhân khi xe đánh dấu Cải tạo toa; trước: 1,03.
4. **Hệ số Than (CN-NK)** (Thời gian, Chủng loại xe, Chủng loại hàng, Khu vực xúc nhóm CS/KC, Cung độ nhỏ hơn, Thứ tự xét, hệ số) — chỉ chuyến SPNT/CN = Than_CN; dòng thoả đầu tiên theo thứ tự xét thắng; trước: VolvoA40F/G 1,02 · CS+SPNT.Baichua+HD465* 0,9 · cung độ < 1,5 + HD465-7R 1,15.
5. **Hệ số BSNL** (Thời gian, Loại BSNL = Roda / Ngày mưa / Bổ túc / SC, BD / Khác / SPNT / Bùn, Chủng loại xe, Số xe, Chủng loại hàng, Thứ tự xét, Làm tròn, Tỷ lệ) — mỗi khoản = tỷ lệ × Nhiên liệu tiêu hao theo ĐM; Roda/Ngày mưa/Bổ túc chỉ khi chuyến có cờ.

Quy tắc chung: **chưa khai = mặc định** — hệ số ĐMNL = 1, BSNL = 0 (kết quả tính kỳ kèm lời nhắc nhóm nào chưa có dòng). Điều kiện dạng chữ nhận nhiều giá trị cách nhau `,`/`;`, dấu `*` ở cuối = "bắt đầu bằng", không phân biệt hoa thường; Chủng loại xe khớp với mã Chủng loại xe (NL) HOẶC Chủng loại xe của xe. Nhóm theo mùa / hạng xe / cải tạo ben không được chồng lấn thời gian. Thay thế: `HS.BUN` (danh mục Hệ số cũ) — chỉ còn ghi chú "không còn dùng". Danh mục để TRỐNG, chủ dự án tự nhập.

**Bổ sung QĐ-30 (2026-11-19) — trường theo từng loại/dạng điều kiện.** Màn Hệ số BSNL tách tab theo 7 loại, màn Hệ số Than (CN-NK) tách tab theo 3 dạng điều kiện; mỗi tab chỉ có các trường phù hợp, backend xoá trắng trường không thuộc loại/dạng đó (không để điều kiện ẩn ảnh hưởng tính toán). BSNL: Roda / Ngày mưa / Bổ túc chỉ có Thời gian + Tỷ lệ (đã có cờ riêng của chuyến); SC, BD = + Chủng loại xe, Thứ tự xét; Khác = + Số xe, Thứ tự xét; SPNT = + Chủng loại xe, Chủng loại hàng, Thứ tự xét; Bùn = như SPNT + Làm tròn. HS Than: (1) Chủng loại xe; (2) Khu vực xúc CS/KC + Chủng loại hàng + Chủng loại xe; (3) Cung độ nhỏ hơn + Chủng loại xe; thứ tự xét chính là thứ tự 1 → 2 → 3 (thoả dạng nào thì không xét tiếp), không còn ô Thứ tự xét. Cột mới `fuel_norm_factors.coal_condition`.

## QĐ-31 (2026-12-08) — Thiếu STD KHÔNG chặn tính sản lượng (nới QĐ-04/QĐ-06 cho riêng STD)

Chủ dự án: *"ở Sản lượng thống kê trong Thống kê sản lượng, đâu cần STD, bạn cứ lên những số liệu nào có trước, khi có STD thì
update sau"*. Khoá (nhóm vỉa–máy xúc–khu vực / sản phẩm) chưa có STD: vẫn tính và LƯU tháng; các cột theo STD — m3/tấn/tkm trắc
địa, HSTĐ (m3/tấn/tkm), Thể trọng TĐ — để TRỐNG (null, không ghi 0); chuyến CTNB vẫn tính trắc địa bằng hệ số riêng. Thông báo
liệt kê các khoá thiếu STD. Khai STD xong → ProductionAutoCalcService thấy danh mục đổi → tự tính lại tháng. Các tham số bắt
buộc KHÁC (tỷ trọng, mô hình…) thiếu vẫn chặn như QĐ-04/QĐ-06. Code: ProductionCalculationService (`stdMissing`).

## QĐ-32 (2026-12-11) — Công trường Khoan: NL định mức cộng NL di chuyển

NL ĐM = SL thực hiện × hệ số điều chỉnh định mức của Chủng loại máy **+ NL di chuyển** (đúng file Excel của Công trường Khoan). CL = NL TH − NL ĐM. Chủng loại chưa có hệ số (khoan điện) thì để trống.

## QĐ-33 (2026-12-12) — Luồng sản lượng: báo xong có số nhanh; khớp số mới ra bảng thống kê

Chủ dự án: "Vận tải báo → sản lượng nhanh; Khai thác báo → sản lượng nhanh; hai bên khớp số liệu (chỉnh lại bản gốc từ menu Đối chiếu hoặc Báo chuyến, hai bên tự cập nhật ngược nhau) → bản khớp số → ra bảng sản lượng thống kê, áp thêm trắc địa và các số liệu khác". "Nhiệm vụ của PM là check đúng sai, điều chỉnh số" — không có "logic duyệt" của người dùng; Đối chiếu chỉ soi đúng/sai và chỉnh số.

- **Sản lượng nhanh** (không cần khớp): Vận tải = `QuickProductionService`; Khai thác = các cột tự tính ở Nhập liệu Khai thác. **Báo cáo Băng tải – Bản kê: tạm thời lấy theo số liệu Vận tải** (chủ dự án 2026-12-12; tính nhanh từng chuyến Vận tải đã báo bằng `TripBaseCalculator`, không cần khớp). Đã thử lấy theo Khai thác rồi đổi lại theo lời chủ dự án.
- **Bảng Thống kê sản lượng** (kèm trắc địa) ra từ bản đã khớp số (cặp khớp tự duyệt như QĐ trước) — giữ nguyên.
- Thử tính bảng thống kê trên MỌI chuyến đã báo (2026-12-12) rồi gỡ ngay: một chuyến chưa khớp thiếu Tỷ trọng làm cả tháng không tính được.
- **Chưa làm (yêu cầu 2026-12-12):** bảng Thống kê sản lượng cho nhân viên thống kê chỉnh sửa trực tiếp, sửa ở đó ghi ngược về chuyến Vận tải và Khai thác (và Báo chuyến, Đối chiếu).

## QĐ-34 (2026-12-19) — Số liệu báo cáo lấy theo nhập liệu Vận tải: tính cả chuyến đã báo chưa duyệt (tạm tính) — nới QĐ-25 / QĐ-33

Chủ dự án (sau khi thấy 11 chủng loại hàng còn chờ ở Đối chiếu nên thiếu trong báo cáo Chỉ tiêu): **"Để giải quyết chỗ này thì dữ liệu báo cáo hãy lấy theo thông tin của nhập liệu vận tải"**.

- Tính sản lượng theo THÁNG (`calculateMonth`) gồm chuyến đã duyệt **và** mọi chuyến Vận tải đã báo (không phải nháp) chưa duyệt. Dòng kết quả của chuyến chưa duyệt có `production_results.provisional = true` (V47).
- Chuyến tạm tính **tham gia Áp trắc địa** như chuyến đã duyệt: tổng m3/tấn/tkm trắc địa của mỗi khoá vẫn bằng STD, chỉ chia cho đủ các chuyến đã nhập (chia cho riêng phần đã duyệt sẽ dồn cả STD vào phần đó). Vì vậy số trắc địa của chuyến đã duyệt đổi khi có thêm chuyến báo — như khi duyệt thêm trước đây.
- Lỗi lần 2026-12-12 (QĐ-33: một chuyến chưa khớp thiếu Tỷ trọng làm cả tháng không tính được) không lặp lại: chuyến **chưa duyệt** thiếu dữ liệu chỉ bị bỏ riêng chuyến đó, đếm + liệt kê lý do ở thông báo. Chuyến đã duyệt thiếu dữ liệu vẫn chặn như QĐ-04/QĐ-06.
- Tự tính lại: nhập liệu Vận tải đổi (báo, sửa, xoá, gửi lại) → sau 60 giây gom tín hiệu, luồng nền tính lại các tháng còn chuyến chưa duyệt có dữ liệu Vận tải đã đổi (`ProductionPendingRefresher`, so dấu vân tay từng tháng). Lúc khởi động tính một lượt. Nút làm mới / sửa danh mục cũng tính các tháng chỉ có chuyến chưa duyệt.
- Báo cáo tự thiết kế có chiều **"Trạng thái duyệt"** (Đã duyệt / Chưa duyệt (tạm tính)) để tách phần tạm tính.
- Bảng Thống kê sản lượng, Quyết toán nhiên liệu và các báo cáo đọc cùng `production_results` nên đều gồm phần tạm tính — một nguồn số, không lệch nhau.
- Tính theo KỲ (đường cũ) vẫn giữ QĐ-16 / QĐ-25. Muốn trở lại "chỉ chuyến đã duyệt": đặt `thongke.production.include-pending=false` (biến môi trường `THONGKE_PRODUCTION_INCLUDEPENDING=false`) rồi khởi động lại.
