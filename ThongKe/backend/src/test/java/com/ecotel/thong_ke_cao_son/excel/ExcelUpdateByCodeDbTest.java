package com.ecotel.thong_ke_cao_son.excel;

import com.ecotel.thong_ke_cao_son.config.FlywayContextInitializer;
import com.ecotel.thong_ke_cao_son.dto.response.ExcelImportResultResponse;
import com.ecotel.thong_ke_cao_son.model.*;
import com.ecotel.thong_ke_cao_son.permission.PermissionDto;
import com.ecotel.thong_ke_cao_son.security.AppUserDetails;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.condition.EnabledIfEnvironmentVariable;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.mock.web.MockMultipartFile;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.test.context.ContextConfiguration;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;

import jakarta.persistence.EntityManager;
import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.util.List;
import java.util.Map;

import static org.junit.jupiter.api.Assertions.assertEquals;

/**
 * Vòng THẬT trên PostgreSQL: nhập file → tải xuống → sửa ô → nhập lại. Chỉ chạy khi có CSDL TẠM (rỗng, bỏ đi được):
 * đặt EXCEL_DB_TEST=1 + SPRING_DATASOURCE_URL/USERNAME/PASSWORD + REDIS_HOST. KHÔNG trỏ vào CSDL đang dùng.
 */
@SpringBootTest
@ContextConfiguration(initializers = FlywayContextInitializer.class)
@EnabledIfEnvironmentVariable(named = "EXCEL_DB_TEST", matches = "1")
class ExcelUpdateByCodeDbTest {

    @Autowired TransportReportExcelImporter importer;
    @Autowired TransportReportExcelExporter exporter;
    @Autowired ExcavationReportExcelImporter ktImporter;
    @Autowired ExcavationReportExcelExporter ktExporter;
    @Autowired EntityManager em;
    @Autowired PlatformTransactionManager tm;
    @Autowired JdbcTemplate db;
    @Autowired com.ecotel.thong_ke_cao_son.service.ReconciliationService reconciliation;

    private void signIn() {
        PermissionDto all = new PermissionDto();
        all.setC(true);
        all.setR(true);
        all.setU(true);
        all.setD(true);
        all.setA(true);
        AppUserDetails me = AppUserDetails.builder().userId("1").username("db-test").fullName("DB test").app("tk")
                .permissions(Map.of("transport-reports", all, "excavation-reports", all)).fullDataScope(true).build();
        SecurityContextHolder.getContext().setAuthentication(new UsernamePasswordAuthenticationToken(me, null, List.of()));
    }

    private void seed() {
        new TransactionTemplate(tm).executeWithoutResult(s -> {
            Shift shift = new Shift();
            shift.setName(2);
            em.persist(shift);
            User driver = new User();
            driver.setUsername("lx");
            driver.setPassword("x");
            driver.setFullName("Lái xe thử");
            driver.setSalaryCode("5769");
            em.persist(driver);
            for (String code : List.of("108", "109", "P28")) {
                Device d = new Device();
                d.setCode(code);
                d.setName(code);
                em.persist(d);
            }
            ExcavationArea area = new ExcavationArea();
            area.setCode("CS");
            area.setName("Cao Sơn");
            em.persist(area);
            ReceivingPoint point = new ReceivingPoint();
            point.setCode("V11");
            point.setName("Vỉa 11");
            em.persist(point);
            UnloadingPoint dump = new UnloadingPoint();
            dump.setCode("BT");
            dump.setName("Bãi thải");
            em.persist(dump);
            CargoGroup group = new CargoGroup();
            group.setName("Đất đá");
            em.persist(group);
            CargoType cargo = new CargoType();
            cargo.setCode("DD");
            cargo.setName("Đất đá");
            cargo.setCargoGroup(group);
            em.persist(cargo);
        });
    }

    private static MockMultipartFile file(byte[] bytes) {
        return new MockMultipartFile("file", "x.xlsx", null, bytes);
    }

    /** Dựng file nhập mới: lấy file mẫu có đúng tiêu đề của bộ tải xuống rồi ghi các dòng theo tên cột. */
    private static byte[] sheet(byte[] template, List<Map<String, String>> rows) throws Exception {
        try (var wb = new org.apache.poi.xssf.usermodel.XSSFWorkbook(new ByteArrayInputStream(template));
             var out = new ByteArrayOutputStream()) {
            var s = wb.getSheetAt(0);
            for (int i = 0; i < rows.size(); i++) {
                var row = s.getRow(i + 1) == null ? s.createRow(i + 1) : s.getRow(i + 1);
                for (var head : s.getRow(0)) {
                    String value = rows.get(i).get(head.getStringCellValue());
                    if (value != null) row.createCell(head.getColumnIndex()).setCellValue(value);
                }
            }
            wb.write(out);
            return out.toByteArray();
        }
    }

    private byte[] download() {
        return new TransactionTemplate(tm).execute(s -> exporter.export(em
                .createQuery("select r from TransportReport r order by r.reportDate, r.id", TransportReport.class).getResultList()));
    }

    private byte[] ktDownload() {
        return new TransactionTemplate(tm).execute(s -> ktExporter.export(em
                .createQuery("select r from ExcavationReport r order by r.reportDate, r.id", ExcavationReport.class).getResultList()));
    }

    private ExcelImportResultResponse upload(byte[] bytes) {
        ExcelImportResultResponse r = importer.importFile(file(bytes));
        assertEquals(List.of(), r.getErrors());
        return r;
    }

    private ExcelImportResultResponse ktUpload(byte[] bytes) {
        ExcelImportResultResponse r = ktImporter.importFile(file(bytes));
        assertEquals(List.of(), r.getErrors());
        return r;
    }

    private List<String> vtRows() {
        return db.queryForList("select r.report_date || ' xe=' || d.code || ' chuyen=' || t.trip_count || ' km=' || "
                + "coalesce(t.total_route_distance_km::text,'-') || ' nl=' || coalesce(r.fuel_beginning::text,'-') "
                + "from transport_report_trips t join transport_reports r on r.id=t.transport_report_id "
                + "join devices d on d.id=r.vehicle_id order by r.report_date, d.code, t.trip_count", String.class);
    }

    private List<String> ktRows() {
        return db.queryForList("select r.report_date || ' tang=' || coalesce(r.excavation_floor,'-') || ' xe=' || d.code || "
                + "' chuyen=' || t.trip_count || ' nl=' || coalesce(r.fuel_beginning::text,'-') "
                + "from excavation_report_trips t join excavation_reports r on r.id=t.excavation_report_id "
                + "join devices d on d.id=t.vehicle_device_id order by r.report_date, r.excavation_floor, d.code, t.trip_count",
                String.class);
    }

    @Test
    void editedDownloadUpdatesTheRealRowsAndNeverDuplicates() throws Exception {
        signIn();
        seed();

        // ── Vận tải ──
        Map<String, String> base = Map.of("Thời gian", "01/12/2026", "Ca", "2", "Số thẻ lương", "5769", "Số xe", "108",
                "Khu vực xúc", "CS", "Máy xúc", "P28", "Nơi nhận tải", "V11", "Nơi dỡ tải", "BT", "Loại hàng", "DD");
        var first = new java.util.HashMap<>(base);
        first.putAll(Map.of("Số chuyến", "5", "Mức tải", "Đủ tải", "Cung độ toàn tuyến (km)", "3.15", "Nhiên liệu tồn đầu", "100"));
        var second = new java.util.HashMap<>(first);
        second.put("Số chuyến", "7");
        byte[] template = exporter.export(List.of());
        assertEquals(2, upload(sheet(template, List.of(first, second))).getAddedTripCount());

        byte[] file = download();
        ExcelImportResultResponse same = upload(file);
        assertEquals(0, same.getUpdatedTripCount() + same.getAddedTripCount());
        assertEquals(2, same.getSkippedTripCount());

        // sửa số chuyến một dòng
        ExcelImportResultResponse edited = upload(sheet(file, List.of(Map.of("Số chuyến", "6"))));
        assertEquals(1, edited.getUpdatedTripCount());
        assertEquals(List.of("2026-12-01 xe=108 chuyen=6 km=3.15 nl=100", "2026-12-01 xe=108 chuyen=7 km=3.15 nl=100"), vtRows());

        // chuyển MỘT chuyến sang xe khác: phiếu mới, phiếu cũ còn chuyến giữ nhiên liệu
        upload(sheet(download(), List.of(Map.of("Số xe", "109"))));
        assertEquals(List.of("2026-12-01 xe=108 chuyen=7 km=3.15 nl=100", "2026-12-01 xe=109 chuyen=6 km=3.15 nl=-"), vtRows());

        // chuyển cả hai sang ngày khác trong một file: không mất, không nhân đôi, nhiên liệu đi theo
        byte[] both = download();
        assertEquals(2, upload(sheet(both, List.of(Map.of("Thời gian", "02/12/2026"), Map.of("Thời gian", "02/12/2026"))))
                .getUpdatedTripCount());
        assertEquals(List.of("2026-12-02 xe=108 chuyen=7 km=3.15 nl=100", "2026-12-02 xe=109 chuyen=6 km=3.15 nl=-"), vtRows());
        assertEquals(2, db.queryForObject("select count(*) from transport_reports", Integer.class));

        // ── Khai thác ──
        byte[] ktTemplate = ktExporter.export(List.of());
        var kt = Map.of("Thời gian", "01/12/2026", "Ca", "2", "Máy xúc", "P28", "Tầng xúc", "-130", "Số xe", "108",
                "Số chuyến", "9", "Loại hàng", "DD", "Mức tải", "Đủ tải", "Nhiên liệu tồn đầu", "50");
        var kt2 = new java.util.HashMap<>(kt);
        kt2.put("Số xe", "109");
        assertEquals(2, ktUpload(sheet(ktTemplate, List.of(kt, kt2))).getAddedTripCount());

        byte[] ktFile = ktDownload();
        assertEquals(2, ktUpload(ktFile).getSkippedTripCount());

        // đổi tầng xúc của MỘT chuyến: tách sang phiếu của tầng mới
        assertEquals(1, ktUpload(sheet(ktFile, List.of(Map.of("Tầng xúc", "-145")))).getUpdatedTripCount());
        assertEquals(2, db.queryForObject("select count(*) from excavation_reports", Integer.class));
        assertEquals(2, db.queryForObject("select count(*) from excavation_report_trips", Integer.class));

        // gộp lại về một tầng: trở về một phiếu hoặc hai phiếu nhưng số chuyến không đổi
        byte[] split = ktDownload();
        ktUpload(sheet(split, List.of(Map.of("Tầng xúc", "-160"), Map.of("Tầng xúc", "-160"))));
        assertEquals(1, db.queryForObject("select count(*) from excavation_reports", Integer.class), String.valueOf(ktRows()));
        assertEquals(2, db.queryForObject("select count(*) from excavation_report_trips", Integer.class), String.valueOf(ktRows()));
        assertEquals(List.of("2026-12-01 tang=-160 xe=108 chuyen=9 nl=50", "2026-12-01 tang=-160 xe=109 chuyen=9 nl=50"), ktRows());

        // ── 2026-12-09: sửa một chuyến của nhóm "khớp TỔNG" (VT 4 + 5 = KT 9) phải mở lại CẢ NHÓM theo khoá CŨ ──
        var part = new java.util.HashMap<>(first);
        part.putAll(Map.of("Thời gian", "03/12/2026", "Số chuyến", "4", "Tầng nhận tải", "-130"));
        var rest = new java.util.HashMap<>(part);
        rest.put("Số chuyến", "5");
        upload(sheet(template, List.of(part, rest)));
        var whole = new java.util.HashMap<>(kt);
        whole.putAll(Map.of("Thời gian", "03/12/2026", "Nơi nhận tải", "V11"));
        ktUpload(sheet(ktTemplate, List.of(whole)));
        new TransactionTemplate(tm).executeWithoutResult(s -> reconciliation.autoApproveMatched());
        assertEquals(List.of("APPROVED", "APPROVED"), statuses("2026-12-03"));

        // 2 dòng ngày 02/12 đứng trước; đổi Số xe của chuyến 4 chuyến ngày 03/12
        upload(sheet(download(), List.of(Map.of(), Map.of(), Map.of("Số xe", "109"))));
        assertEquals(List.of("PENDING", "PENDING"), statuses("2026-12-03"));

        // ── bổ sung chuyến vào phiếu Khai thác đã có thì ghi cả nhiên liệu nhập kèm ──
        var more = new java.util.HashMap<>(whole);
        more.putAll(Map.of("Số chuyến", "2", "Nhiên liệu tồn đầu", "70"));
        ktUpload(sheet(ktTemplate, List.of(more)));
        assertEquals(70.0, db.queryForObject("select fuel_beginning from excavation_reports where report_date = date '2026-12-03'",
                Double.class));
    }

    private List<String> statuses(String date) {
        return db.queryForList("select t.status from transport_report_trips t join transport_reports r "
                + "on r.id=t.transport_report_id where r.report_date = date '" + date + "' order by t.trip_count", String.class);
    }
}
