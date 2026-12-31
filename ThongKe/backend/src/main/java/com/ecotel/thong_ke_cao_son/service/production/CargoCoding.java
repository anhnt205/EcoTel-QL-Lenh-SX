package com.ecotel.thong_ke_cao_son.service.production;

import java.util.List;

/**
 * Ba cột MÃ HOÁ HÀNG của bảng tính — {@code BT}, {@code BU}, {@code BV}.
 *
 * <p>Đây là các nhãn dùng cho biên bản nghiệm thu, suy hoàn toàn từ dữ liệu
 * đã có nên không cần khai báo thêm gì.
 */
public final class CargoCoding {

    private CargoCoding() {}

    /** Nhóm vỉa đặc biệt được đổi mã hàng — {@code BU5}. */
    private static final String SEAM_GROUP_PCMB = "PA.PCMB.S+90";

    /**
     * Ba nơi nhận tải khiến {@code xitNK} thành {@code daloaiNK}.
     *
     * <p>Bảng tính viết thẳng ba tên này vào công thức
     * ({@code OR(G5={"Sàng 3.CS";"Sàng 1.CS";"Sàng 2B.CS"})}). Giữ nguyên
     * cách so theo TÊN để khớp bảng tính; nếu sau này ba nơi này đổi tên thì
     * phải sửa ở đây — đã ghi lại để không phải đi tìm.
     */
    private static final List<String> SCREEN_RECEIVING_POINTS =
            List.of("Sàng 3.CS", "Sàng 1.CS", "Sàng 2B.CS");

    private static final String KPMB = "KPMB";
    /** Mã vỉa / 4a / 5a của đất gia cố đường do sụt lún (2026-12-28). */
    private static final String GCD = "GCĐ";

    /**
     * {@code BT5} — Mã hoá hàng.
     *
     * <pre>
     * BT5 = IF(K5=0, "", INDEX(Mohinh_TheTrong, MATCH(K5,…), MATCH("TTL_CLH",…)))
     * </pre>
     *
     * <p>Tức chính là <b>TTL CLH</b> của chủng loại hàng — trong hệ này đã là
     * một khoá ngoại sau mục S1, nên chỉ việc đọc tên.
     */
    public static String cargoCode(String ttlClhName) {
        return trim(ttlClhName);
    }

    /**
     * {@code BU5} — Mã hàng TTL.
     *
     * <pre>
     * SWITCH(BT5,
     *   "xitNK",    IF(OR(G5={"Sàng 3.CS";"Sàng 1.CS";"Sàng 2B.CS"}), "daloaiNK", "xitCTNB"),
     *   "DAT_thai", IF(CQ5="PA.PCMB.S+90", "thai.PCMB", BT5),
     *   BT5)
     * </pre>
     *
     * <p>Lưu ý bản docx ghi {@code daloai.NK} (có dấu chấm) còn bảng tính ghi
     * {@code daloaiNK} (không dấu chấm). Theo BẢNG TÍNH, đúng quy ước đã thống
     * nhất của dự án.
     *
     * @param cargoCode         BT5 — mã hoá hàng
     * @param receivingPointName G5 — tên nơi nhận tải
     * @param seamGroupCode     CQ5 — mã nhóm vỉa
     */
    public static String cargoTtlCode(String cargoCode, String receivingPointName, String seamGroupCode) {
        String code = trim(cargoCode);
        if (code.isEmpty()) return "";

        if ("xitNK".equalsIgnoreCase(code)) {
            boolean atScreen = SCREEN_RECEIVING_POINTS.stream()
                    .anyMatch(p -> p.equalsIgnoreCase(trim(receivingPointName)));
            return atScreen ? "daloaiNK" : "xitCTNB";
        }
        if ("DAT_thai".equalsIgnoreCase(code)) {
            return SEAM_GROUP_PCMB.equalsIgnoreCase(trim(seamGroupCode)) ? "thai.PCMB" : code;
        }
        return code;
    }

    /**
     * {@code BV5} — Vỉa KPMB: {@code IF(RIGHT(CQ5,4)="KPMB","KPMB","")}.
     *
     * <p>Chỉ xét BỐN KÝ TỰ CUỐI của mã nhóm vỉa, không phải chứa ở giữa.
     */
    public static String seamKpmb(String seamGroupCode) {
        String v = trim(seamGroupCode);
        return v.length() >= 4 && v.regionMatches(true, v.length() - 4, KPMB, 0, 4) ? KPMB : "";
    }

    /**
     * Cột BV mở rộng của bảng tính (chủ dự án chụp 2026-12-27) — dùng để suy ra cột 4a / 5a:
     * <pre>
     * IF(RIGHT(G,6)="PA.BUN","PA.BUN", IF(RIGHT(G,9)="CẠP LĐ+80","CẠP LĐ+80", IF(RIGHT(G,4)="PCMB","PCMB",
     *   IF(RIGHT(G,4)="KPMB","KPMB", IF(RIGHT(G,2)="PA","PA", IF(BT="xitNK","daxit",""))))))
     * </pre>
     * Thêm 2026-12-28 (chủ dự án): nơi nhận tải kết thúc "Gia cố đường" → "GCĐ" (4a và 5a cũng là GCĐ).
     * Thêm 2026-12-30 (chủ dự án): nơi nhận tải kết thúc "GCĐ" → "GCĐ", kết thúc "daxit" → "daxit"; không phân biệt hoa thường.
     * G = nơi nhận tải, BT = mã hoá hàng. Không lưu vào cột {@code seam_kpmb} (cột đó vẫn chỉ KPMB/rỗng).
     */
    public static String seamKind(String receivingPoint, String cargoCode) {
        String g = trim(receivingPoint);
        if (endsWith(g, "PA.BUN")) return "PA.BUN";
        if (endsWith(g, "CẠP LĐ+80")) return "CẠP LĐ+80";
        if (endsWith(g, "PCMB")) return "PCMB";
        if (endsWith(g, KPMB)) return KPMB;
        if (endsWith(g, "PA")) return "PA";
        if (endsWith(g, "Gia cố đường") || endsWith(g, GCD)) return GCD;
        if (endsWith(g, "daxit") || "xitNK".equalsIgnoreCase(trim(cargoCode))) return "daxit";
        return "";
    }

    /**
     * Cột CA (4a), công thức chủ dự án 2026-12-31 (so chữ không phân biệt hoa thường):
     * <pre>
     * IF(BV="GCĐ","GCĐ", IF(BV="PCMB","PCMB", IF(AND(BV="PA.BUN",BZ="Dat.CN"),"Dat.dbtb",
     *   IF(AND(BV="PA.BUN",BZ="Bun CN"),"Bun.dbtb", IF(AND(BV="PA.BUN",BZ="D.uot CN"),"DU.dbtb",
     *   IF(BZ="PA","PA", IF(BZ="daxit","daxit",BZ)))))))
     * </pre>
     * BZ = CLH-Mẫu 4a (danh mục Chủng loại hàng). Mã vỉa KPMB / PA / daxit KHÔNG đổi 4a: lấy BZ (PA, daxit chỉ ra khi chính BZ là vậy).
     */
    public static String clh4a(String seamKind, String mau4a) {
        if (GCD.equalsIgnoreCase(seamKind)) return GCD;
        if ("PCMB".equalsIgnoreCase(seamKind)) return "PCMB";
        if ("PA.BUN".equalsIgnoreCase(seamKind)) {
            String mau = trim(mau4a);
            if ("Dat.CN".equalsIgnoreCase(mau)) return "Dat.dbtb";
            if ("Bun CN".equalsIgnoreCase(mau)) return "Bun.dbtb";
            if ("D.uot CN".equalsIgnoreCase(mau)) return "DU.dbtb";
        }
        return mau4a;
    }

    /** Cột 5a: {@code IF(CA="KPMB","KPMB",IF(CA="PCMB","PCMB",IF(CA="PA","PA",BX)))} — CA = 4a, BX = CLH-Mẫu 5a. */
    public static String clh5a(String clh4a, String mau5a) {
        if (KPMB.equalsIgnoreCase(clh4a)) return KPMB;
        if ("PCMB".equalsIgnoreCase(clh4a)) return "PCMB";
        if (GCD.equalsIgnoreCase(clh4a)) return GCD;
        if ("PA".equalsIgnoreCase(clh4a)) return "PA";
        return mau5a;
    }

    /**
     * Cột "Bùn CN 5a" (cột EK), công thức chủ dự án 2026-12-31 (so chữ không phân biệt hoa thường):
     * <pre>
     * IFS(OR(CA="bun.dbtb",CA="DU.dbtb"), "dat.dbtb",
     *     AND(RIGHT(G,6)="PA.BUN", OR(K="B.TRON.CN",K="B.chan.CN"), OR(CA="Bun CN",CA="PCMB",CA="PA",CA="KPMB")), "dat.dbtb",
     *     K="B.TRON.CN", SWITCH(CA, "Bun CN","B.TRON.CN", "PCMB","BTRON.CN", "PA","BTRONCN", "KPMB","BTRCN", 0),
     *     K="B.chan.CN", SWITCH(CA, "Bun CN","B.chan.CN", "PA","Bchan.CN", "PCMB","BchanCN", "KPMB","BchCN", 0),
     *     TRUE, CA)
     * </pre>
     * CA = 4a, G = nơi nhận tải, K = mã chủng loại hàng. Riêng dòng B.chan.CN + "Bun CN" lấy theo cột EK sheet "tinh toan"
     * (công thức nhắn tay ghi "Bun.dbtb", nhánh đó không bao giờ tới vì điều kiện đầu đã bắt). Kết quả đổi bùn ghi "Dat.dbtb"
     * cùng kiểu chữ với cột 4a.
     */
    public static String bunCn5a(String receivingPoint, String cargoTypeCode, String clh4a) {
        String a = trim(clh4a).toLowerCase(java.util.Locale.ROOT);
        if (a.equals("bun.dbtb") || a.equals("du.dbtb")) return "Dat.dbtb";
        String k = trim(cargoTypeCode);
        boolean tron = "B.TRON.CN".equalsIgnoreCase(k);
        if (!tron && !"B.chan.CN".equalsIgnoreCase(k)) return clh4a;
        boolean bunHoacDat = a.equals("bun cn") || a.equals("pcmb") || a.equals("pa") || a.equals("kpmb");
        if (bunHoacDat && endsWith(trim(receivingPoint), "PA.BUN")) return "Dat.dbtb";
        if (tron) {
            return switch (a) {
                case "bun cn" -> "B.TRON.CN";
                case "pcmb" -> "BTRON.CN";
                case "pa" -> "BTRONCN";
                case "kpmb" -> "BTRCN";
                default -> "0";
            };
        }
        return switch (a) {
            case "bun cn" -> "B.chan.CN";
            case "pa" -> "Bchan.CN";
            case "pcmb" -> "BchanCN";
            case "kpmb" -> "BchCN";
            default -> "0";
        };
    }

    private static boolean endsWith(String s, String suffix) {
        String a = java.text.Normalizer.normalize(s, java.text.Normalizer.Form.NFC);
        String b = java.text.Normalizer.normalize(suffix, java.text.Normalizer.Form.NFC);
        return a.length() >= b.length() && a.regionMatches(true, a.length() - b.length(), b, 0, b.length());
    }

    private static String trim(String v) {
        return v == null ? "" : v.trim();
    }
}
