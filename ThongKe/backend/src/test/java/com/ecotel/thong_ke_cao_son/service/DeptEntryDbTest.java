package com.ecotel.thong_ke_cao_son.service;

import com.ecotel.thong_ke_cao_son.config.FlywayContextInitializer;
import com.ecotel.thong_ke_cao_son.dto.request.DeptEntryRequest;
import com.ecotel.thong_ke_cao_son.dto.response.DeptEntryResponse;
import com.ecotel.thong_ke_cao_son.enums.DeptEntryKind;
import com.ecotel.thong_ke_cao_son.exception.BadRequestException;
import com.ecotel.thong_ke_cao_son.exception.ResourceNotFoundException;
import com.ecotel.thong_ke_cao_son.model.Shift;
import com.ecotel.thong_ke_cao_son.permission.PermissionDto;
import com.ecotel.thong_ke_cao_son.security.AppUserDetails;
import com.ecotel.thong_ke_cao_son.service.grid.GridEngine;
import jakarta.persistence.EntityManager;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.condition.EnabledIfEnvironmentVariable;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.test.context.ContextConfiguration;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;

import java.time.LocalDate;
import java.util.*;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

/**
 * Nhập liệu phân xưởng trên PostgreSQL THẬT: migration V23, ghi JSON qua JPA, lọc / tìm / sắp / phân trang / giá trị lọc ⋮ bằng SQL.
 * Chỉ chạy khi có CSDL TẠM (rỗng, bỏ đi được): đặt DEPT_ENTRY_DB_TEST=1 + SPRING_DATASOURCE_URL/USERNAME/PASSWORD + REDIS_HOST +
 * PORTAL_JWKS_URI + AUTH_JWT_SECRET (≥ 32 ký tự). KHÔNG trỏ vào CSDL đang dùng.
 */
@SpringBootTest
@ContextConfiguration(initializers = FlywayContextInitializer.class)
@EnabledIfEnvironmentVariable(named = "DEPT_ENTRY_DB_TEST", matches = "1")
class DeptEntryDbTest {

    @Autowired DeptEntryService service;
    @Autowired EntityManager em;
    @Autowired PlatformTransactionManager tm;
    @Autowired JdbcTemplate db;

    private Long shift1;
    private Long shift2;

    @BeforeEach
    void seed() {
        PermissionDto all = new PermissionDto();
        all.setC(true);
        all.setR(true);
        all.setU(true);
        all.setD(true);
        AppUserDetails me = AppUserDetails.builder().userId("1").username("db-test").fullName("Người thử").app("tk")
                .permissions(Map.of("entry-khoan", all)).fullDataScope(true).build();
        SecurityContextHolder.getContext().setAuthentication(new UsernamePasswordAuthenticationToken(me, null, List.of()));
        db.update("delete from dept_entries");
        new TransactionTemplate(tm).executeWithoutResult(s -> {
            List<Shift> existing = em.createQuery("select s from Shift s order by s.name", Shift.class).getResultList();
            Map<Integer, Shift> byName = new HashMap<>();
            existing.forEach(x -> byName.put(x.getName(), x));
            for (int n : new int[]{1, 2}) {
                if (!byName.containsKey(n)) {
                    Shift sh = new Shift();
                    sh.setName(n);
                    em.persist(sh);
                    byName.put(n, sh);
                }
            }
            shift1 = byName.get(1).getId();
            shift2 = byName.get(2).getId();
        });
    }

    private static DeptEntryRequest req(String date, Long shift, String note, Map<String, Object> data) {
        DeptEntryRequest r = new DeptEntryRequest();
        r.setReportDate(LocalDate.parse(date));
        r.setShiftId(shift);
        r.setNote(note);
        r.setData(data);
        return r;
    }

    private static Map<String, Object> data(Object... kv) {
        Map<String, Object> m = new LinkedHashMap<>();
        for (int i = 0; i < kv.length; i += 2) m.put((String) kv[i], kv[i + 1]);
        return m;
    }

    private static GridEngine.Request grid(String q, Map<String, List<String>> filters, String sortCol, Boolean desc, int page, int size) {
        return new GridEngine.Request(LocalDate.of(2026, 12, 1), LocalDate.of(2026, 12, 31), null, null, null, null,
                q, filters, sortCol, desc, null, page, size, null);
    }

    private static GridEngine.Request values(Map<String, List<String>> filters, String column) {
        return new GridEngine.Request(LocalDate.of(2026, 12, 1), LocalDate.of(2026, 12, 31), null, null, null, null,
                null, filters, null, null, null, 0, 15, column);
    }

    private static List<String> ids(GridEngine.Page p) {
        return p.rows().stream().map(GridEngine.RowOut::id).toList();
    }

    private List<DeptEntryResponse> seedRows() {
        return service.bulkCreate(DeptEntryKind.KHOAN, List.of(
                req("2026-12-03", shift1, "khoan thử 50%", data("may", "K01", "so_gio", 10, "dat", true)),   // 0
                req("2026-12-03", shift2, null, data("may", "K02", "so_gio", 7.50, "dat", false)),             // 1
                req("2026-12-05", shift1, "ghi chú A_B", data("may", "K01", "so_gio", 2, "dat", null)),        // 2
                req("2026-12-09", null, null, data("may", "K10", "so_gio", "12.25", "ghi", "Đã duyệt")),      // 3
                req("2026-11-20", shift1, "ngoài khoảng", data("may", "K01", "so_gio", 99))));                 // 4
    }

    @Test
    void migrationAndIndexesExist() {
        assertThat(db.queryForObject("select count(*) from pg_indexes where tablename = 'dept_entries' and indexname in "
                + "('idx_dept_entry_kind_date','idx_dept_entry_kind_date_shift')", Integer.class)).isEqualTo(2);
        assertThat(db.queryForObject("select data_type from information_schema.columns where table_name='dept_entries' and column_name='data'",
                String.class)).isEqualTo("jsonb");
    }

    @Test
    void createReadBackAndJsonRoundTrip() {
        List<DeptEntryResponse> saved = seedRows();
        assertThat(saved).hasSize(5).allSatisfy(r -> assertThat(r.getId()).isNotNull());
        assertThat(saved.get(0).getCreatedByName()).isEqualTo("Người thử"); // không có tài khoản cục bộ → tên trong token
        assertThat(saved.get(0).getCreatedAt()).isNotNull();
        DeptEntryResponse back = service.get(DeptEntryKind.KHOAN, saved.get(1).getId());
        assertThat(back.getData().get("so_gio").toString()).isEqualTo("7.5");
        assertThat(back.getData().get("dat")).isEqualTo(false);
        assertThat(back.getShiftName()).isEqualTo(2);
        assertThat(db.queryForObject("select jsonb_typeof(data -> 'so_gio') from dept_entries where id = ?", String.class, saved.get(1).getId()))
                .isEqualTo("number");
        // sửa: thay hẳn data
        DeptEntryResponse upd = service.update(DeptEntryKind.KHOAN, saved.get(0).getId(), req("2026-12-04", null, "đã sửa", data("may", "K99")));
        assertThat(upd.getData()).containsOnlyKeys("may");
        assertThat(upd.getUpdatedAt()).isNotNull();
        assertThat(db.queryForObject("select count(*) from dept_entries where jsonb_exists(data, 'so_gio') and id = ?", Integer.class, saved.get(0).getId())).isZero();
    }

    @Test
    void gridDefaultOrderPagingAndCells() {
        List<DeptEntryResponse> s = seedRows();
        GridEngine.Page p = service.grid(DeptEntryKind.KHOAN, grid(null, null, null, null, 0, 15));
        assertThat(p.total()).isEqualTo(4); // dòng tháng 11 nằm ngoài khoảng
        // ngày mới nhất trước, rồi id giảm
        assertThat(ids(p)).containsExactly("e_" + s.get(3).getId(), "e_" + s.get(2).getId(), "e_" + s.get(1).getId(), "e_" + s.get(0).getId());
        Map<String, String> c = p.rows().get(2).cells(); // dòng 1: 3/12 ca 2, số 7.50, false
        assertThat(c).containsEntry("year", "2026").containsEntry("month", "12").containsEntry("day", "3").containsEntry("shift", "2")
                .containsEntry("may", "K02").containsEntry("so_gio", "7.5").containsEntry("dat", "").containsEntry("note", "");
        assertThat(p.rows().get(3).cells()).containsEntry("dat", "Có").containsEntry("so_gio", "10");
        assertThat(p.reports()).hasSize(4);
        // trang
        GridEngine.Page p2 = service.grid(DeptEntryKind.KHOAN, grid(null, null, null, null, 1, 3));
        assertThat(p2.total()).isEqualTo(4);
        assertThat(ids(p2)).containsExactly("e_" + s.get(0).getId());
        assertThat(service.grid(DeptEntryKind.KHOAN, grid(null, null, null, null, 9, 3)).rows()).isEmpty();
        // loại khác không thấy
        assertThat(service.grid(DeptEntryKind.SANG_TUYEN, grid(null, null, null, null, 0, 15)).total()).isZero();
    }

    @Test
    void filtersByTextOfCellMatchSqlAndJavaDisplay() {
        List<DeptEntryResponse> s = seedRows();
        // số 7.50 hiển thị "7.5"; chuỗi "12.25"; true → "Có"; false/null → ""
        assertThat(ids(service.grid(DeptEntryKind.KHOAN, grid(null, Map.of("so_gio", List.of("7.5")), null, null, 0, 15)))).containsExactly("e_" + s.get(1).getId());
        assertThat(ids(service.grid(DeptEntryKind.KHOAN, grid(null, Map.of("so_gio", List.of("12.25")), null, null, 0, 15)))).containsExactly("e_" + s.get(3).getId());
        assertThat(ids(service.grid(DeptEntryKind.KHOAN, grid(null, Map.of("dat", List.of("Có")), null, null, 0, 15)))).containsExactly("e_" + s.get(0).getId());
        assertThat(service.grid(DeptEntryKind.KHOAN, grid(null, Map.of("dat", List.of("")), null, null, 0, 15)).total()).isEqualTo(3); // false + null + thiếu
        assertThat(service.grid(DeptEntryKind.KHOAN, grid(null, Map.of("may", List.of("K01", "K02")), null, null, 0, 15)).total()).isEqualTo(3);
        // cột hệ thống
        assertThat(service.grid(DeptEntryKind.KHOAN, grid(null, Map.of("day", List.of("3")), null, null, 0, 15)).total()).isEqualTo(2);
        assertThat(service.grid(DeptEntryKind.KHOAN, grid(null, Map.of("shift", List.of("1")), null, null, 0, 15)).total()).isEqualTo(2);
        assertThat(service.grid(DeptEntryKind.KHOAN, grid(null, Map.of("shift", List.of("")), null, null, 0, 15)).total()).isEqualTo(1);
        assertThat(service.grid(DeptEntryKind.KHOAN, grid(null, Map.of("year", List.of("2026"), "month", List.of("12")), null, null, 0, 15)).total()).isEqualTo(4);
        assertThat(service.grid(DeptEntryKind.KHOAN, grid(null, Map.of("note", List.of("")), null, null, 0, 15)).total()).isEqualTo(2);
        // nhiều cột = AND; đang lọc thì ngày tăng dần
        GridEngine.Page both = service.grid(DeptEntryKind.KHOAN, grid(null, Map.of("may", List.of("K01"), "shift", List.of("1")), null, null, 0, 15));
        assertThat(ids(both)).containsExactly("e_" + s.get(0).getId(), "e_" + s.get(2).getId());
        // cột đã lọc có giá trị không tồn tại → rỗng; danh sách rỗng → rỗng
        assertThat(service.grid(DeptEntryKind.KHOAN, grid(null, Map.of("may", List.of("KXX")), null, null, 0, 15)).total()).isZero();
        assertThat(service.grid(DeptEntryKind.KHOAN, grid(null, Map.of("may", List.of()), null, null, 0, 15)).total()).isZero();
        // cột không có trong data → coi như rỗng
        assertThat(service.grid(DeptEntryKind.KHOAN, grid(null, Map.of("khong_co", List.of("")), null, null, 0, 15)).total()).isEqualTo(4);
    }

    @Test
    void searchCoversNoteDataValuesShiftAndEscapesWildcards() {
        List<DeptEntryResponse> s = seedRows();
        assertThat(ids(service.grid(DeptEntryKind.KHOAN, grid("khoan thử", null, null, null, 0, 15)))).containsExactly("e_" + s.get(0).getId());
        assertThat(ids(service.grid(DeptEntryKind.KHOAN, grid("k10", null, null, null, 0, 15)))).containsExactly("e_" + s.get(3).getId());        // giá trị data, không phân biệt hoa thường
        assertThat(ids(service.grid(DeptEntryKind.KHOAN, grid("duyệt", null, null, null, 0, 15)))).containsExactly("e_" + s.get(3).getId());
        assertThat(service.grid(DeptEntryKind.KHOAN, grid("Có", null, null, null, 0, 15)).total()).isEqualTo(1);                                    // boolean true
        assertThat(service.grid(DeptEntryKind.KHOAN, grid("so_gio", null, null, null, 0, 15)).total()).isZero();                                    // khoá không bị tìm
        assertThat(ids(service.grid(DeptEntryKind.KHOAN, grid("2", null, null, null, 0, 15)))).contains("e_" + s.get(1).getId());                   // tên ca "2"
        // % và _ là ký tự thường, không phải ký tự đại diện
        assertThat(ids(service.grid(DeptEntryKind.KHOAN, grid("50%", null, null, null, 0, 15)))).containsExactly("e_" + s.get(0).getId());
        assertThat(service.grid(DeptEntryKind.KHOAN, grid("%", null, null, null, 0, 15)).total()).isEqualTo(1);
        assertThat(ids(service.grid(DeptEntryKind.KHOAN, grid("A_B", null, null, null, 0, 15)))).containsExactly("e_" + s.get(2).getId());
        assertThat(service.grid(DeptEntryKind.KHOAN, grid("A_", null, null, null, 0, 15)).total()).isEqualTo(1);
        assertThat(service.grid(DeptEntryKind.KHOAN, grid("zzz", null, null, null, 0, 15)).total()).isZero();
    }

    @Test
    void sortByDataColumnNumbersBeforeTextAndSystemColumns() {
        List<DeptEntryResponse> s = seedRows();
        // so_gio: 10, 7.5, 2, "12.25" (chuỗi toàn số cũng xếp theo số) → tăng: 2, 7.5, 10, 12.25
        assertThat(ids(service.grid(DeptEntryKind.KHOAN, grid(null, null, "so_gio", false, 0, 15))))
                .containsExactly("e_" + s.get(2).getId(), "e_" + s.get(1).getId(), "e_" + s.get(0).getId(), "e_" + s.get(3).getId());
        assertThat(ids(service.grid(DeptEntryKind.KHOAN, grid(null, null, "so_gio", true, 0, 15))))
                .containsExactly("e_" + s.get(3).getId(), "e_" + s.get(0).getId(), "e_" + s.get(1).getId(), "e_" + s.get(2).getId());
        // chữ: may K01 K01 K02 K10 → hoà theo thứ tự mặc định (ngày mới nhất trước)
        assertThat(ids(service.grid(DeptEntryKind.KHOAN, grid(null, null, "may", false, 0, 15))))
                .containsExactly("e_" + s.get(2).getId(), "e_" + s.get(0).getId(), "e_" + s.get(1).getId(), "e_" + s.get(3).getId());
        assertThat(ids(service.grid(DeptEntryKind.KHOAN, grid(null, null, "day", true, 0, 15))).get(0)).isEqualTo("e_" + s.get(3).getId());
        // ca: có ca trước, không ca (NULL) sau
        List<String> byShift = ids(service.grid(DeptEntryKind.KHOAN, grid(null, null, "shift", false, 0, 15)));
        assertThat(byShift.get(3)).isEqualTo("e_" + s.get(3).getId());
        assertThat(ids(service.grid(DeptEntryKind.KHOAN, grid(null, null, "note", false, 0, 15))).get(3)).isNotNull();
        // cột có cả số lẫn chữ không làm hỏng sắp xếp (chuỗi không phải số không bị ép kiểu)
        service.bulkCreate(DeptEntryKind.KHOAN, List.of(req("2026-12-10", null, null, data("may", "K03", "so_gio", "abc"))));
        assertThat(service.grid(DeptEntryKind.KHOAN, grid(null, null, "so_gio", false, 0, 15)).total()).isEqualTo(5);
    }

    @Test
    void columnValuesIgnoreOwnFilterRespectOthersAndSortNaturally() {
        seedRows();
        assertThat(service.values(DeptEntryKind.KHOAN, values(null, "may")).values()).containsExactly("K01", "K02", "K10");
        assertThat(service.values(DeptEntryKind.KHOAN, values(null, "so_gio")).values()).containsExactly("2", "7.5", "10", "12.25");
        assertThat(service.values(DeptEntryKind.KHOAN, values(null, "dat")).values()).containsExactly("", "Có");
        assertThat(service.values(DeptEntryKind.KHOAN, values(null, "shift")).values()).containsExactly("", "1", "2");
        // bộ lọc của chính cột bị bỏ qua, của cột khác vẫn áp
        GridEngine.Values v = service.values(DeptEntryKind.KHOAN, values(Map.of("may", List.of("K02"), "day", List.of("3")), "may"));
        assertThat(v.values()).containsExactly("K01", "K02");
        assertThat(v.truncated()).isFalse();
        assertThatThrownBy(() -> service.values(DeptEntryKind.KHOAN, values(null, "bad col"))).isInstanceOf(BadRequestException.class);
    }

    @Test
    void valuesTruncatedBeyond500DistinctValues() {
        List<DeptEntryRequest> many = new ArrayList<>();
        for (int i = 0; i < 520; i++) many.add(req("2026-12-02", null, null, data("ma", "M" + i)));
        service.bulkCreate(DeptEntryKind.KHOAN, many);
        GridEngine.Values v = service.values(DeptEntryKind.KHOAN, values(null, "ma"));
        assertThat(v.values()).hasSize(500);
        assertThat(v.truncated()).isTrue();
    }

    @Test
    void wideRangeRejectedAndDeleteScopedToKind() {
        List<DeptEntryResponse> s = seedRows();
        assertThatThrownBy(() -> service.grid(DeptEntryKind.KHOAN, new GridEngine.Request(LocalDate.of(2026, 1, 1), LocalDate.of(2026, 12, 31),
                null, null, null, null, null, null, null, null, null, 0, 15, null))).isInstanceOf(BadRequestException.class);
        List<DeptEntryResponse> other = service.bulkCreate(DeptEntryKind.SANG_TUYEN, List.of(req("2026-12-02", null, null, data("x", 1))));
        // GET / PUT / DELETE qua slug khác → không thấy
        assertThatThrownBy(() -> service.get(DeptEntryKind.KHOAN, other.get(0).getId())).isInstanceOf(ResourceNotFoundException.class);
        assertThatThrownBy(() -> service.update(DeptEntryKind.KHOAN, other.get(0).getId(), req("2026-12-02", null, null, null))).isInstanceOf(ResourceNotFoundException.class);
        var del = service.bulkDelete(DeptEntryKind.KHOAN, List.of(s.get(0).getId(), s.get(1).getId(), other.get(0).getId(), 987654321L));
        assertThat(del.getRequestedCount()).isEqualTo(4);
        assertThat(del.getDeletedCount()).isEqualTo(2);
        assertThat(service.grid(DeptEntryKind.SANG_TUYEN, grid(null, null, null, null, 0, 15)).total()).isEqualTo(1);
        assertThat(service.grid(DeptEntryKind.KHOAN, grid(null, null, null, null, 0, 15)).total()).isEqualTo(2);
    }

    @Test
    void queryPlanUsesKindDateIndexOnLargeTable() {
        // 60.000 dòng trải 300 ngày: truy vấn một khoảng 31 ngày phải đi chỉ mục (không quét cả bảng)
        db.update("insert into dept_entries(id, kind, report_date, shift_id, data, created_at) "
                + "select nextval('dept_entry_seq'), 'KHOAN', date '2026-01-01' + (g % 300), null, "
                + "jsonb_build_object('may', 'K' || (g % 50), 'so_gio', g % 17), now() from generate_series(1, 60000) g");
        db.execute("analyze dept_entries");
        List<String> plan = db.queryForList("explain select e.id from dept_entries e where e.kind = 'KHOAN' and e.report_date between "
                + "date '2026-03-01' and date '2026-03-31' order by e.report_date desc, e.id desc limit 15", String.class);
        assertThat(String.join("\n", plan)).contains("idx_dept_entry_kind_date");
        long t0 = System.nanoTime();
        GridEngine.Page p = service.grid(DeptEntryKind.KHOAN, new GridEngine.Request(LocalDate.of(2026, 3, 1), LocalDate.of(2026, 3, 31),
                null, null, null, null, "K9", Map.of("may", List.of("K9", "K19")), "so_gio", true, null, 0, 15, null));
        assertThat(p.total()).isPositive();
        assertThat((System.nanoTime() - t0) / 1_000_000).as("ms của một lượt lọc + tìm + sắp trên 60k dòng").isLessThan(3000);
    }
}
