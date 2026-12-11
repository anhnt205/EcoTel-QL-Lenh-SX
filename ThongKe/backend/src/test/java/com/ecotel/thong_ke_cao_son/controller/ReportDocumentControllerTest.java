package com.ecotel.thong_ke_cao_son.controller;

import com.ecotel.thong_ke_cao_son.service.ReportDocumentService;
import org.junit.jupiter.api.Test;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;

import static org.mockito.Mockito.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/** Chữ và người ký lưu theo khoá báo cáo: "bang-tai" hoặc "head-<id>" (báo cáo khác trong danh sách), khoá lạ thì 404. */
class ReportDocumentControllerTest {

    private final ReportDocumentService service = mock(ReportDocumentService.class);
    private final MockMvc mvc = MockMvcBuilders.standaloneSetup(new ReportDocumentController(service)).build();

    @Test
    void nhanKhoaBangTaiVaBaoCaoTrongDanhSach() throws Exception {
        for (String key : new String[]{"bang-tai", "head-51"}) {
            mvc.perform(get("/api/report-documents/" + key).param("period", "2026-12")).andExpect(status().isOk());
            verify(service).get(key, "2026-12");
        }
    }

    @Test
    void khoaLaThiKhongCo() throws Exception {
        mvc.perform(get("/api/report-documents/linh-tinh").param("period", "2026-12")).andExpect(status().isNotFound());
        verifyNoInteractions(service);
    }
}
