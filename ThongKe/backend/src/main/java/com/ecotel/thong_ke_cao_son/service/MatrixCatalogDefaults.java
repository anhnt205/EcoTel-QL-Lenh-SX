package com.ecotel.thong_ke_cao_son.service;

import com.ecotel.thong_ke_cao_son.model.MatrixDefinition;

import java.util.Optional;

/**
 * Khai báo MẶC ĐỊNH của 4 danh mục dạng LƯỚI (mã cố định theo nghiệp vụ, code tham chiếu trực tiếp).
 *
 * <p>Dùng khi bảng {@code matrix_definitions} chưa có phiên bản nào của một mã (CSDL mới/đã dọn): tạo phiên bản
 * ĐẦU TIÊN từ đây thay vì báo "Không tìm thấy lưới danh mục". Không phụ thuộc file seed SQL (file đó dùng
 * {@code ON CONFLICT (code)} nên không chạy được từ khi lưới có nhiều phiên bản). Nội dung khớp {@code seed-matrix-catalogs.sql}.
 */
final class MatrixCatalogDefaults {

    private MatrixCatalogDefaults() {
    }

    /** Bản khai báo CHƯA lưu (id = null) của lưới {@code code}; không có thì rỗng. */
    static Optional<MatrixDefinition> forCode(String code) {
        if (code == null) {
            return Optional.empty();
        }
        return switch (code) {
            case "MO_HINH" -> Optional.of(of(code, "Mô hình (m3/chuyến)", "Chủng loại hàng", "Chủng loại xe + DMNL", "m3/chuyến",
                    "/cargo-types", "/vehicle-fuel-classes", false, false, 3,
                    "Tra theo Chủng loại hàng × Chủng loại xe + DMNL."));
            case "DMNL" -> Optional.of(of(code, "Định mức nhiên liệu", "Độ dốc (dải)", "Chủng loại xe + cung độ", "lít",
                    null, null, true, false, 4,
                    "DÒNG là dải ĐỘ DỐC (trục số); CỘT ghép chủng loại xe, phân loại và giá trị thành một khoá, vd CAT777E.BK_3."));
            // 2026-12-10: bản sao "Năng suất xe (966)" — nhóm cột Chủng loại xe + Hạng xe (chủ dự án 2026-12-21); engine KHÔNG đọc lưới này
            case "NANG_SUAT_XE_966" -> Optional.of(of(code, "Năng suất xe (966)", "Cung độ (dải)", "Chủng loại xe + hạng xe", "năng suất",
                    null, null, true, false, 4, "Trục DÒNG là dải cung độ; khoá cột = mã Chủng loại xe . mã Hạng xe."));
            case "NANG_SUAT_XE" -> Optional.of(of(code, "Năng suất xe (996)", "Cung độ (dải)", "Chủng loại xe + phân loại", "năng suất",
                    null, null, true, false, 4, // cột = "Chủng loại xe" (danh mục /vehicle-types) + phân loại — KHÔNG phải Chủng loại xe (NL); khoá ghép nên không có một danh mục nguồn duy nhất
                    "Trục DÒNG là dải cung độ (trục số); khoá cột là mã CHỦNG LOẠI XE (danh mục Chủng loại xe, không phải Chủng loại xe (NL)) nối \".\" với phân loại, vd CAT777E.DAT."));
            case "HS_DIEU_CHINH_NLDM" -> Optional.of(of(code, "HS điều chỉnh NLĐM", "Chủng loại xe + hạng + phân loại", "Khu vực xúc", "hệ số",
                    null, "/excavation-areas", false, false, 6,
                    "Khoá dòng là chuỗi ghép chủng loại xe _ hạng xe _ phân loại."));
            // 2026-12-28: HSDML theo năm — cùng khoá dòng với HS điều chỉnh NLĐM, mỗi nhóm khu vực một cột hệ số (HS.CS / HS.KC)
            case "HSDML" -> Optional.of(of(code, "HSDML", "Chủng loại xe + hạng + phân loại", "Khu vực xúc", "hệ số",
                    null, "/excavation-areas", false, false, 6,
                    "Khoá dòng là chuỗi ghép chủng loại xe _ hạng xe _ phân loại; cột HS.CS / HS.KC."));
            default -> Optional.empty();
        };
    }

    private static MatrixDefinition of(String code, String name, String rowAxisLabel, String colAxisLabel, String valueLabel,
                                       String rowSourcePath, String colSourcePath, boolean numericRow, boolean numericCol,
                                       int valueScale, String note) {
        MatrixDefinition d = new MatrixDefinition();
        d.setCode(code);
        d.setName(name);
        d.setRowAxisLabel(rowAxisLabel);
        d.setColAxisLabel(colAxisLabel);
        d.setValueLabel(valueLabel);
        d.setRowSourcePath(rowSourcePath);
        d.setColSourcePath(colSourcePath);
        d.setNumericRowAxis(numericRow);
        d.setNumericColAxis(numericCol);
        d.setValueScale(valueScale);
        d.setNote(note);
        return d;
    }
}
