package com.ecotel.thong_ke_cao_son.excel;

import org.apache.poi.ss.usermodel.Cell;
import org.apache.poi.ss.usermodel.CellStyle;
import org.apache.poi.xssf.usermodel.XSSFWorkbook;
import org.junit.jupiter.api.Test;
import org.springframework.mock.web.MockMultipartFile;

import java.io.ByteArrayOutputStream;

import static org.junit.jupiter.api.Assertions.assertEquals;

/** 2026-12-09: ô số đọc giá trị thật — định dạng hiển thị của Excel không được làm đổi số. */
class ExcelNumericCellTest {

    private static CellStyle style(XSSFWorkbook wb, String format) {
        CellStyle s = wb.createCellStyle();
        s.setDataFormat(wb.createDataFormat().getFormat(format));
        return s;
    }

    @Test
    void numbersIgnoreDisplayFormatButCodesAndFractionsKeepIt() throws Exception {
        byte[] bytes;
        try (XSSFWorkbook wb = new XSSFWorkbook(); ByteArrayOutputStream out = new ByteArrayOutputStream()) {
            var sheet = wb.createSheet();
            String[] heads = {"nghin", "lam tron", "cong thuc", "ma", "phan so", "chu"};
            var head = sheet.createRow(0);
            for (int i = 0; i < heads.length; i++) head.createCell(i).setCellValue(heads[i]);
            var row = sheet.createRow(1);
            Cell a = row.createCell(0);
            a.setCellValue(1234);
            a.setCellStyle(style(wb, "#,##0"));
            Cell b = row.createCell(1);
            b.setCellValue(3.14159);
            b.setCellStyle(style(wb, "0.00"));
            row.createCell(2).setCellFormula("A2*2");
            Cell d = row.createCell(3);
            d.setCellValue(7);
            d.setCellStyle(style(wb, "000"));
            Cell e = row.createCell(4);
            e.setCellValue(0.5);
            e.setCellStyle(style(wb, "?/?"));
            row.createCell(5).setCellValue("3,15");
            wb.getCreationHelper().createFormulaEvaluator().evaluateAll();
            wb.write(out);
            bytes = out.toByteArray();
        }

        ExcelImportSupport.Line line = ExcelImportSupport.read(new MockMultipartFile("file", "x.xlsx", null, bytes)).lines().get(0);

        assertEquals("1234", line.get("nghin"));
        assertEquals("3.14159", line.get("lam tron"));
        assertEquals("2468", line.get("cong thuc"));
        assertEquals("007", line.get("ma"));
        assertEquals("1/2", line.get("phan so").trim());
        assertEquals("3,15", line.get("chu"));
    }
}
