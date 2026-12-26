/**
 * Khoá lưu số liệu / phiên bản của một đầu báo cáo (report_heads): các báo cáo dựng sẵn có khoá cố định theo MÃ, còn lại theo id.
 * Dùng chung cho màn Đầu báo cáo và tab "biểu đã dựng" của các biểu Phòng Kế toán — cùng khoá thì cùng số đã lưu.
 */
export const reportKeyOf = (h: { id?: number; code?: string }): string => {
  const code = (h.code ?? "").trim().toUpperCase();
  return code === "BANG-TAI" ? "bang-tai" : code === "XUC-RA-BUNKE" ? "xuc-ra-bunke" : code === "TK-BANG-TAI" ? "tk-bang-tai" : code === "NLTH-SAN-LUONG" ? "san-luong" : code === "BBNT-CTPX-CHI-TIEU" ? "chi-tieu" : code === "BAO-CAO-DONG-TUY-CHINH" ? "bao-cao-dong" : code === "SOAT-CD" ? "soat-cd" : code === "NLTH-HS-NGAY-MUA" ? "hs-ngay-mua" : code === "NLTH-CHENH-LECH-TDIA" ? "chenh-lech-tdia" : code === "NLTH-CA-XE-SX" ? "ca-xe-sx" : code === "NTNL-VUOT-MAY-XUC-966" ? "vuot-may-xuc" : `head-${h.id}`;
};
