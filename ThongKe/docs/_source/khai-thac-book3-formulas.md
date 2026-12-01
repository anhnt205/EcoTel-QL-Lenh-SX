# Công thức Nhập liệu Khai thác — trích từ Book3.xlsx (chủ dự án gửi 2026-11-30)

Nguồn: file `Book3.xlsx` (upload 2026-11-30), 2 sheet `THAN` (sheet1.xml) và `ĐẤT` (sheet2.xml). Dòng tiêu đề = dòng 5,
dòng công thức master = dòng 6 (các dòng sau dùng shared formula / giá trị dán). Đọc bằng `tools/xl2.ps1 -Mode row`.
Tên trường trên form dùng NGUYÊN VĂN như chủ dự án gõ (xem `.factory/context.md` #303); cột Excel chỉ để lấy công thức.

## Sheet THAN

| Trường (chủ dự án) | Cột Excel | Công thức dòng 6 |
|---|---|---|
| Ngày / Ca | A / B | nhập |
| Số xe | C "Số hiệu xe" | nhập |
| Mô hình (tạm tính) | D "Mô hình" | `IF(C<>0, ROUND(INDEX($AB$13:$AC$883, MATCH(C,$Z$13:$Z$883,0), MATCH(LEFT(E,2),$AB$5:$AC$5,0)),1),0) * IF(H="roda",2/3,1)` — bảng mô hình THEO TỪNG SỐ XE (Z=số hiệu, AA="L", AB="NK") theo 2 ký tự đầu tên hàng |
| Chủng loại hàng | E "Tên hàng" | nhập (vd NK2) |
| Tỷ trọng (tạm tính) | F "tỷ trọng hàng" | `VLOOKUP(E, $AJ$9:$AK$51, 2, 0)` — bảng tỷ trọng theo tên hàng |
| Đơn vị QLTB | G "Đvi quản lý xe" | `VLOOKUP(C, $Z$6:$AC$853, 2, 0)` — theo số xe |
| Roda;2/3T;Khác | H "Hệ số tải" | nhập (1 hoặc "roda") |
| Nhóm tầng | I | `IF(K<0, -1+TRUNC((K+1)/15,0), TRUNC(K/15,0)) * 15` |
| Máy xúc | J "Số hiệu máy xúc" | nhập |
| Tầng xúc | K "tầng" | nhập |
| Nơi nhận tải (Vỉa/Kho) | L "Vỉa xúc" | nhập |
| (Diện KT — ĐÃ BỎ) | M | — |
| Số chuyến | N | nhập |
| Nơi chuyển đến | O | nhập (vd STTT, STTT1, STTT2) |
| Than xít | P "THAN XÍT" | `N * D * F * H` |
| Than xít ST1 | Q | `IF(O="STTT1", P, 0)` |
| Than xít ST2 | R | `IF(O="STTT2", P, 0)` |
| Xít (m3) | S "xít.m3" | `(U + V) / $S$4` — S4 = 2.617 |
| Xít (tấn) | T "XÍT tấn" | `U + V` |
| Xít (tấn ST1) | U | `$U$1 * Q` — U1 = 1245.06/15624.06 |
| Xít (tấn ST2) | V | `R * $V$1` — V1 = 645/6730 |
| Than | W "THAN" | `P - V - U` |
| Hệ số TĐ | X | nhập (1) |
| Than TĐ | Y "THAN TRẮC ĐỊA" | `W * X` |

Hằng số trên sheet: S4 = 2.617 (chia ra m3 xít), U1 = 1245.06/15624.06, V1 = 645/6730, AK4 "Thể trọng than" = 1.65 (không
công thức nào dùng).

## Sheet ĐẤT

| Trường (chủ dự án) | Cột Excel | Công thức dòng 6 |
|---|---|---|
| Ngày / Ca / Số xe | A / B / C | nhập |
| Roda; 2/3T; Khác | D "Roda, 2/3t" | nhập ("rd" / "2/3t" → ×2/3) |
| Máy xúc | E | nhập |
| Tầng xúc | F | nhập |
| Chủng loại hàng | J | nhập (vd BùnTrộn, BùnƯ, BùnC, BCĐ, KC.SPNT, SPNT, Đất…) |
| Nhóm tầng | K | cùng công thức nhóm tầng như THAN |
| Số chuyến | L | nhập |
| Mô hình (tạm tính) | M "Mô hình (m3/ch)" | `ROUND(INDEX($AG$6:$AZ$26258, MATCH(C,$AD$6:$AD$26258,0), MATCH(LEFT(J,4),$AG$5:$AZ$5,0)) * IF(OR(D="rd",D="2/3t"),2/3,1), 2)` — bảng mô hình THEO TỪNG SỐ XE, cột theo 4 ký tự đầu chủng loại hàng |
| Tổng m3 | N | `M * L` |
| Đất nguyên khối (m3) | O | `N - P` |
| Bùn nguyên khối (m3) | P | theo chủng loại hàng: BùnƯ → cột "BùnƯ" của xe; BùnC → cột "BùnC"; BùnT(rộn) → "Bùn NK tách từ bùn trộn"; BCĐ → cột "BùnC"; × số chuyến × (2/3 nếu roda) |
| Bùn khối rời | Q | BùnƯ → cột thứ 19 (ĐấtC?); BùnC → "Bùn khối rời tách từ bùn chặn"; BùnT → "Bùn KR tách từ bùn trộn"; BCĐ → cột "BùnC"; × số chuyến × (2/3 nếu roda) |
| Hệ số TĐ đất | R "Hệ số trắc địa đất" | nhập (1) |
| Hệ số TĐ bùn | S "Hệ số trắc địa bùn" | nhập (1) |
| Đơn vị QLTB | Z "DVQL" | `VLOOKUP(C, $AD$6:$AE$10200, 2, 0)` — theo số xe |
| Chủng loại xe | AA | `VLOOKUP(C, $AD$6:$AF$4112, 3, 0)` — theo số xe |
| Định mức ca | AB | `VLOOKUP(E, $BA$25:$BB$190, 2, 0)` — theo MÁY XÚC |

Bảng mô hình theo xe (AD..AZ, tiêu đề dòng 5): So xe, D.vi Qly, Loai xe, Đ, Đất., Thải, Bùnđ, BùnT, Bùn NK tách từ bùn
trộn, Bùn KR tách từ bùn trộn, ĐấtƯ, BùnL, Trôi, KC.S, SPNT, Đábk, b, BùnƯ, ĐấtC, BùnC, Bùn., Bùn NK tách từ Bùn chặn, Bùn
khối rời tách từ bùn chặn. Hằng số: T1/T2 = 2.282, U1/U2 = 2.284 (Tấn DDLT — không thuộc danh sách trường chủ dự án).
