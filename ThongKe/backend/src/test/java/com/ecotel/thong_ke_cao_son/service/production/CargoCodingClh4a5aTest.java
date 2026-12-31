package com.ecotel.thong_ke_cao_son.service.production;

import org.junit.jupiter.api.Test;

import static org.assertj.core.api.Assertions.assertThat;

/** 2026-12-27: cột BV mở rộng + 4a + 5a theo công thức bảng tính chủ dự án chụp. */
class CargoCodingClh4a5aTest {

    private static String[] tinh(String noiNhan, String maHoaHang, String mau5, String mau4) {
        String c4 = CargoCoding.clh4a(CargoCoding.seamKind(noiNhan, maHoaHang), mau4);
        return new String[] {CargoCoding.clh5a(c4, mau5), c4};
    }

    @Test
    void bvTheoDuoiNoiNhanTai() {
        assertThat(CargoCoding.seamKind("11.ĐCS.PA.BUN", "")).isEqualTo("PA.BUN");
        assertThat(CargoCoding.seamKind("11.ĐCS-CẠP LĐ+80", "")).isEqualTo("CẠP LĐ+80");
        assertThat(CargoCoding.seamKind("11.ĐCS.sàng +90.PCMB", "")).isEqualTo("PCMB");
        assertThat(CargoCoding.seamKind("11.ĐCS.KPMB", "")).isEqualTo("KPMB");
        assertThat(CargoCoding.seamKind("11.ĐCS.PA", "")).isEqualTo("PA");
        assertThat(CargoCoding.seamKind("Sang2.CS", "xitNK")).isEqualTo("daxit");
        assertThat(CargoCoding.seamKind("Sang2.CS", "DAT_NK")).isEmpty();
        assertThat(CargoCoding.seamKind(null, null)).isEmpty();
    }

    @Test
    void duoiPcmbThang_CapLdKhongDoiMau() {
        // "…CẠP LĐ+80.PCMB" kết thúc PCMB → PCMB; còn đuôi "CẠP LĐ+80" chặn các nhánh sau → giữ mẫu
        assertThat(tinh("10.ĐCS-CẠP LĐ+80.PCMB", "", "DatCN", "Dat.CN")).containsExactly("PCMB", "PCMB");
        assertThat(tinh("10.ĐCS-CẠP LĐ+80", "", "DatCN", "Dat.CN")).containsExactly("DatCN", "Dat.CN");
    }

    @Test
    void paBunVoiDatCnThanhDbtb_5aGiuMau() {
        assertThat(tinh("11.ĐCS.PA.BUN", "", "DatCN", "Dat.CN")).containsExactly("DatCN", "Dat.dbtb");
        assertThat(tinh("11.ĐCS.PA.BUN", "", "DatSX", "Dat HSB")).containsExactly("DatSX", "Dat HSB");
    }

    @Test
    void noiNhanPaVaKpmbLayMau() {
        // công thức CA 2026-12-31: Mã vỉa PA / KPMB không đổi 4a → 4a, 5a giữ mẫu danh mục
        assertThat(tinh("11.ĐCS.PA", "", "DatSX", "D.uot")).containsExactly("DatSX", "D.uot");
        assertThat(tinh("11.ĐCS.PA", "", "DatSX", "Dat HSB")).containsExactly("DatSX", "Dat HSB");
        assertThat(CargoCoding.seamKind("11.ĐCS.KPMB", "")).isEqualTo("KPMB");
        assertThat(tinh("11.ĐCS.KPMB", "", "DatSX", "Dat HSB")).containsExactly("DatSX", "Dat HSB");
    }

    @Test
    void giaCoDuongThiLaGcdCa5aLan4a() {
        assertThat(CargoCoding.seamKind("11.ĐCS.Gia cố đường", "")).isEqualTo("GCĐ");
        assertThat(CargoCoding.seamKind("11.ĐCS.GIA CỐ ĐƯỜNG ", "xitNK")).isEqualTo("GCĐ");
        assertThat(CargoCoding.seamKind("Gia cố đường.11.ĐCS", "")).isEmpty();
        assertThat(tinh("11.ĐCS.Gia cố đường", "", "DatCN", "Dat.CN")).containsExactly("GCĐ", "GCĐ");
    }

    @Test
    void paBunVoiBunCnVaDuotCnThanhDbtb() {
        assertThat(tinh("11.ĐCS.PA.BUN", "", "DatCN", "Bun CN")).containsExactly("DatCN", "Bun.dbtb");
        assertThat(tinh("11.ĐCS.PA.BUN", "", "DatCN", "D.uot CN")).containsExactly("DatCN", "DU.dbtb");
        // chỉ đúng ba mẫu CN mới đổi
        assertThat(tinh("11.ĐCS.PA.BUN", "", "DatSX", "Bun SX")).containsExactly("DatSX", "Bun SX");
        assertThat(tinh("11.ĐCS.PA.BUN", "", "DatSX", "D.uot")).containsExactly("DatSX", "D.uot");
        // không đổ tại PA.BUN thì giữ mẫu
        assertThat(tinh("11.ĐCS", "", "DatCN", "Bun CN")).containsExactly("DatCN", "Bun CN");
    }

    @Test
    void khongPhanBietHoaThuong() {
        assertThat(tinh("11.đcs.pa.bun", "", "DatCN", "DAT.cn")).containsExactly("DatCN", "Dat.dbtb");
        assertThat(tinh("11.ĐCS.Pa.Bun", "", "DatCN", "bun cn")).containsExactly("DatCN", "Bun.dbtb");
        assertThat(tinh("11.ĐCS.pa.BUN", "", "DatCN", "d.UOT cn")).containsExactly("DatCN", "DU.dbtb");
        assertThat(tinh("11.đcs.pcmb", "", "DatCN", "Dat.CN")).containsExactly("PCMB", "PCMB");
        assertThat(tinh("11.đcs.pa", "", "DatSX", "D.uot")).containsExactly("DatSX", "D.uot");
        assertThat(tinh("11.đcs.gcđ", "", "DatCN", "Dat.CN")).containsExactly("GCĐ", "GCĐ");
        assertThat(tinh("11.ĐCS", "DAT_NK", "DatSX", "pcmb")).containsExactly("PCMB", "pcmb");
    }

    @Test
    void noiNhanTaiGcd_mau4aPaVaDaxit() {
        assertThat(CargoCoding.seamKind("11.ĐCS.GCĐ", "")).isEqualTo("GCĐ");
        assertThat(tinh("11.ĐCS.GCĐ", "", "DatCN", "Dat.CN")).containsExactly("GCĐ", "GCĐ");
        // PA, daxit đi theo CLH-Mẫu 4a, không theo Mã vỉa
        assertThat(tinh("11.ĐCS", "", "DatSX", "PA")).containsExactly("PA", "PA");
        assertThat(tinh("Bãi DaXit", "", "xitNK", "daxit")).containsExactly("xitNK", "daxit");
        assertThat(tinh("Bãi DaXit", "", "xitNK", "ThanSX")).containsExactly("xitNK", "ThanSX");
    }

    @Test
    void maViaDaxitKhongDoi4a() {
        assertThat(tinh("Sang2.CS", "xitNK", "xitNK", "ThanSX")).containsExactly("xitNK", "ThanSX");
    }

    @Test
    void bunCn5a_4aDbtbThiLaDatDbtb() {
        assertThat(CargoCoding.bunCn5a("11.ĐCS.PA.BUN", "B.TRON.CN", "Bun.dbtb")).isEqualTo("Dat.dbtb");
        assertThat(CargoCoding.bunCn5a("11.ĐCS", "B.chan.CN", "du.DBTB")).isEqualTo("Dat.dbtb");
        assertThat(CargoCoding.bunCn5a(null, null, "DU.dbtb")).isEqualTo("Dat.dbtb");
    }

    @Test
    void bunCn5a_quyDoiTheoChungLoaiVa4a() {
        String[][] bang = {
                {"B.TRON.CN", "Bun CN", "B.TRON.CN"}, {"B.TRON.CN", "PCMB", "BTRON.CN"}, {"B.TRON.CN", "PA", "BTRONCN"},
                {"B.TRON.CN", "KPMB", "BTRCN"}, {"B.TRON.CN", "Dat.CN", "0"},
                {"B.chan.CN", "PA", "Bchan.CN"}, {"B.chan.CN", "PCMB", "BchanCN"}, {"B.chan.CN", "KPMB", "BchCN"},
                {"B.chan.CN", "Bun CN", "B.chan.CN"}, {"B.chan.CN", "GCĐ", "0"}};
        for (String[] r : bang) {
            assertThat(CargoCoding.bunCn5a("11.ĐCS", r[0], r[1])).as("%s + %s", r[0], r[1]).isEqualTo(r[2]);
        }
        assertThat(CargoCoding.bunCn5a("11.ĐCS", "b.tron.cn", "bun cn")).isEqualTo("B.TRON.CN");
        assertThat(CargoCoding.bunCn5a("11.ĐCS", "B.Chan.CN", "pcmb")).isEqualTo("BchanCN");
    }

    @Test
    void bunCn5a_chungLoaiKhacThiLay4a() {
        assertThat(CargoCoding.bunCn5a("11.ĐCS.PA.BUN", "DBTron.CN", "Dat.dbtb")).isEqualTo("Dat.dbtb");
        assertThat(CargoCoding.bunCn5a("11.ĐCS.PA.BUN", "DAT_NK", "PCMB")).isEqualTo("PCMB");
        assertThat(CargoCoding.bunCn5a("11.ĐCS", "B.DUot.CN", "Bun CN")).isEqualTo("Bun CN");
        assertThat(CargoCoding.bunCn5a("11.ĐCS", "DAT_NK", null)).isNull();
    }

    @Test
    void bunCn5a_doTaiPaBunThiLaDatDbtb() {
        assertThat(CargoCoding.bunCn5a("11.ĐCS.PA.BUN", "B.TRON.CN", "PCMB")).isEqualTo("Dat.dbtb");
        assertThat(CargoCoding.bunCn5a("11.đcs.pa.bun", "b.chan.cn", "Bun CN")).isEqualTo("Dat.dbtb");
        assertThat(CargoCoding.bunCn5a("11.ĐCS.PA.BUN", "B.chan.CN", "Dat.CN")).isEqualTo("0");
    }

    @Test
    void khongKhopThiGiuMau() {
        assertThat(tinh("11.ĐCS", "DAT_NK", "DatSX", "Dat HSB")).containsExactly("DatSX", "Dat HSB");
        assertThat(tinh("11.ĐCS", "DAT_NK", null, null)).containsExactly(null, null);
    }
}
