package com.ecotel.thong_ke_cao_son.controller;

import com.ecotel.thong_ke_cao_son.service.ProductionPivotService;
import com.ecotel.thong_ke_cao_son.service.ReportDocumentService;
import com.ecotel.thong_ke_cao_son.service.ReportVersionService;
import com.ecotel.thong_ke_cao_son.service.PivotBuilderService;
import com.ecotel.thong_ke_cao_son.service.SheetDataService;
import org.junit.jupiter.api.Test;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;

import static org.mockito.Mockito.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/** Chữ và người ký lưu theo khoá báo cáo: "bang-tai" hoặc "head-<id>" (báo cáo khác trong danh sách), khoá lạ thì 404. */
class ReportDocumentControllerTest {

    private final ReportDocumentService service = mock(ReportDocumentService.class);
    private final ReportVersionService versions = mock(ReportVersionService.class);
    private final ProductionPivotService pivot = mock(ProductionPivotService.class);
    private final SheetDataService sheetData = mock(SheetDataService.class);
    private final PivotBuilderService pivotBuilder = mock(PivotBuilderService.class);
    private final MockMvc mvc = MockMvcBuilders.standaloneSetup(new ReportDocumentController(service, versions, pivot, sheetData, pivotBuilder)).build();

    @Test
    void baoCaoDongCoDuongDanTruongVaGiaTri() throws Exception {
        mvc.perform(get("/api/report-documents/pivot/fields")).andExpect(status().isOk());
        verify(pivotBuilder).fields();
        mvc.perform(org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post("/api/report-documents/pivot/values").contentType("application/json")
                .content("{\"from\":\"2026-12-01\",\"to\":\"2026-12-31\",\"dim\":\"cargoType\",\"filters\":{\"excavator\":[\"E12.\"]}}")).andExpect(status().isOk());
        verify(pivotBuilder).values(new PivotBuilderService.ValuesRequest(java.time.LocalDate.of(2026, 12, 1), java.time.LocalDate.of(2026, 12, 31), "cargoType", java.util.Map.of("excavator", java.util.List.of("E12."))));
    }

    @Test
    void nhanKhoaBangTaiVaBaoCaoTrongDanhSach() throws Exception {
        for (String key : new String[]{"bang-tai", "head-51"}) {
            mvc.perform(get("/api/report-documents/" + key).param("period", "2026-12")).andExpect(status().isOk());
            verify(service).get(key, "2026-12");
        }
    }

    @Test
    void baoCaoSanLuongCoKhoaVaDuongDanRieng() throws Exception {
        mvc.perform(get("/api/report-documents/san-luong/rows").param("from", "2026-09-01").param("to", "2026-09-30")).andExpect(status().isOk());
        verify(pivot).rows(java.time.LocalDate.of(2026, 9, 1), java.time.LocalDate.of(2026, 9, 30));
        mvc.perform(get("/api/report-documents/san-luong").param("period", "2026-09")).andExpect(status().isOk());
        verify(service).get("san-luong", "2026-09");
    }

    @Test
    void baoCaoChiTieuCoKhoaVaDuongDanRieng() throws Exception {
        mvc.perform(get("/api/report-documents/chi-tieu/rows").param("from", "2026-10-01").param("to", "2026-10-31")).andExpect(status().isOk());
        verify(pivot).targets(java.time.LocalDate.of(2026, 10, 1), java.time.LocalDate.of(2026, 10, 31), null);
        mvc.perform(get("/api/report-documents/chi-tieu/units")).andExpect(status().isOk());
        verify(pivot).units();
        mvc.perform(get("/api/report-documents/chi-tieu").param("period", "2026-10")).andExpect(status().isOk());
        verify(service).get("chi-tieu", "2026-10");
    }

    @Test
    void bienBanNghiemThuGoTayCoKhoaRieng() throws Exception {
        for (String k : new String[] {"nt-ctkt", "nt-vt", "nt-sttt", "nt-ckcd", "nt-chitieu"}) {
            mvc.perform(get("/api/report-documents/" + k).param("period", "2026-11")).andExpect(status().isOk());
            verify(service).get(k, "2026-11");
        }
    }

    @Test
    void soLieuTuDongChoBangTinhNhanThanJson() throws Exception {
        mvc.perform(post("/api/report-documents/sheet-data").contentType(MediaType.APPLICATION_JSON)
                .content("{\"from\":\"2026-09-01\",\"to\":\"2026-09-30\",\"sources\":[{\"id\":\"a\",\"measure\":\"totalM3\",\"filters\":{\"units\":[\"VT1\"]}}]}")).andExpect(status().isOk());
        verify(sheetData).compute(any());
    }

    @Test
    void khoaLaThiKhongCo() throws Exception {
        mvc.perform(get("/api/report-documents/linh-tinh").param("period", "2026-12")).andExpect(status().isNotFound());
        verifyNoInteractions(service);
    }

    @Test
    void phienBanBaoCao_danhSach_tao_xoa() throws Exception {
        mvc.perform(get("/api/report-documents/bang-tai/versions")).andExpect(status().isOk());
        verify(versions).list("bang-tai");
        mvc.perform(post("/api/report-documents/head-7/versions").contentType(MediaType.APPLICATION_JSON)
                .content("{\"period\":\"2026-12\",\"data\":{\"a\":1},\"snapshot\":{\"rows\":[]}}")).andExpect(status().isOk());
        verify(versions).create(eq("head-7"), eq("2026-12"), anyMap(), anyMap(), any());
        mvc.perform(delete("/api/report-documents/bang-tai/versions/5")).andExpect(status().isOk());
        verify(versions).delete("bang-tai", 5L);
        mvc.perform(get("/api/report-documents/linh-tinh/versions")).andExpect(status().isNotFound());
    }

    @Test
    void baoCaoXucRaKhoiBunkeCoKhoaVaDuongDanRieng() throws Exception {
        mvc.perform(get("/api/report-documents/xuc-ra-bunke").param("period", "2026-12")).andExpect(status().isOk());
        verify(service).get("xuc-ra-bunke", "2026-12");
        mvc.perform(get("/api/report-documents/xuc-ra-bunke/rows").param("year", "2026").param("month", "12").param("areaIds", "2,3"))
                .andExpect(status().isOk());
        verify(service).outBunker(2026, 12, null, null, null, java.util.List.of(2L, 3L));
    }

    @Test
    void baoCaoThongKeBangTaiCoKhoaVaDuongDanRieng() throws Exception {
        mvc.perform(get("/api/report-documents/tk-bang-tai").param("period", "2026-09")).andExpect(status().isOk());
        verify(service).get("tk-bang-tai", "2026-09");
        mvc.perform(get("/api/report-documents/tk-bang-tai/rows").param("year", "2026").param("month", "9").param("cargoIds", "5"))
                .andExpect(status().isOk());
        verify(service).matrix(2026, 9, java.util.List.of(5L), null, null, null);
    }

    @Test
    void chonChungLoaiHangVaNoiDoTai() throws Exception {
        mvc.perform(get("/api/report-documents/bang-tai/rows").param("year", "2026").param("month", "12")
                .param("cargoIds", "3,4").param("loadingIds", "7").param("unloadingIds", "9").param("areaIds", "2")).andExpect(status().isOk());
        verify(service).conveyor(2026, 12, java.util.List.of(3L, 4L), java.util.List.of(7L), java.util.List.of(9L), java.util.List.of(2L));
        mvc.perform(get("/api/report-documents/bang-tai/rows").param("year", "2026").param("month", "12")).andExpect(status().isOk());
        verify(service).conveyor(2026, 12, null, null, null, null);
        mvc.perform(get("/api/report-documents/bang-tai/source-options")).andExpect(status().isOk());
        verify(service).sourceOptions();
    }
}
