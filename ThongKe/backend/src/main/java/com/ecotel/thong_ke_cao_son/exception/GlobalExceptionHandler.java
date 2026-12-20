package com.ecotel.thong_ke_cao_son.exception;

import com.ecotel.thong_ke_cao_son.dto.response.ApiResponse;
import jakarta.persistence.EntityNotFoundException;
import jakarta.validation.ConstraintViolationException;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.http.converter.HttpMessageNotReadableException;
import org.springframework.validation.FieldError;
import org.springframework.web.bind.MethodArgumentNotValidException;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.RestControllerAdvice;
import org.springframework.web.method.annotation.MethodArgumentTypeMismatchException;
import org.springframework.web.server.ResponseStatusException;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;

import java.util.LinkedHashMap;
import java.util.Map;
import java.util.stream.Collectors;

@RestControllerAdvice
public class GlobalExceptionHandler {

    private static final Logger log = LoggerFactory.getLogger(GlobalExceptionHandler.class);

    @ExceptionHandler(ResourceNotFoundException.class)
    public ResponseEntity<ApiResponse<Void>> handleNotFound(ResourceNotFoundException ex) {
        log.warn("Not found: {}", ex.getMessage());
        return ResponseEntity.status(HttpStatus.NOT_FOUND)
                .body(ApiResponse.error(404, ex.getMessage()));
    }

    @ExceptionHandler(EntityNotFoundException.class)
    public ResponseEntity<ApiResponse<Void>> handleEntityNotFound(EntityNotFoundException ex) {
        return ResponseEntity.status(HttpStatus.NOT_FOUND)
                .body(ApiResponse.error(404, ex.getMessage()));
    }

    /**
     * Giữ nguyên mã trạng thái do controller/service chủ động ném ra.
     *
     * <p>Thiếu handler này thì mọi {@code ResponseStatusException} rơi xuống
     * handler {@code Exception} chung và bị trả về 500 — client không phân
     * biệt được "sai mật khẩu" (401) với "lỗi máy chủ". Ảnh hưởng cả
     * {@code /api/auth/login}, {@code /exchange-code} và {@code /refresh}.
     */
    @ExceptionHandler(ResponseStatusException.class)
    public ResponseEntity<ApiResponse<Void>> handleResponseStatus(ResponseStatusException ex) {
        int status = ex.getStatusCode().value();
        String message = ex.getReason() != null ? ex.getReason() : ex.getMessage();
        if (status >= 500) {
            log.error("Lỗi phía máy chủ: {} - {}", status, message);
        } else {
            log.warn("Từ chối yêu cầu: {} - {}", status, message);
        }
        return ResponseEntity.status(status).body(ApiResponse.error(status, message));
    }

    @ExceptionHandler(BadRequestException.class)
    public ResponseEntity<ApiResponse<Void>> handleBadRequest(BadRequestException ex) {
        return ResponseEntity.status(HttpStatus.BAD_REQUEST)
                .body(ApiResponse.error(400, ex.getMessage()));
    }

    /** Đã xác thực + đủ quyền chức năng, nhưng bị chặn theo phạm vi dữ liệu (đơn vị) — xem ForbiddenException. */
    @ExceptionHandler(ForbiddenException.class)
    public ResponseEntity<ApiResponse<Void>> handleForbidden(ForbiddenException ex) {
        log.warn("Từ chối theo phạm vi đơn vị: {}", ex.getMessage());
        return ResponseEntity.status(HttpStatus.FORBIDDEN)
                .body(ApiResponse.error(403, ex.getMessage()));
    }

    @ExceptionHandler(MethodArgumentNotValidException.class)
    public ResponseEntity<ApiResponse<Map<String, String>>> handleValidation(MethodArgumentNotValidException ex) {
        Map<String, String> errors = new LinkedHashMap<>();
        for (FieldError error : ex.getBindingResult().getFieldErrors()) {
            errors.put(error.getField(), error.getDefaultMessage());
        }
        return ResponseEntity.status(HttpStatus.BAD_REQUEST)
                .body(ApiResponse.<Map<String, String>>builder()
                        .status(400)
                        .success(false)
                        .message("Dữ liệu chưa hợp lệ: " + String.join("; ", new java.util.LinkedHashSet<>(errors.values())))
                        .data(errors)
                        .build());
    }

    @ExceptionHandler(ConstraintViolationException.class)
    public ResponseEntity<ApiResponse<String>> handleConstraintViolation(ConstraintViolationException ex) {
        String message = ex.getConstraintViolations().stream()
                .map(v -> v.getMessage()).distinct()
                .collect(Collectors.joining("; "));
        return ResponseEntity.status(HttpStatus.BAD_REQUEST)
                .body(ApiResponse.error(400, "Dữ liệu chưa hợp lệ: " + message));
    }

    @ExceptionHandler(DataIntegrityViolationException.class)
    public ResponseEntity<ApiResponse<Void>> handleDataIntegrity(DataIntegrityViolationException ex) {
        log.error("Data integrity violation", ex);
        return ResponseEntity.status(HttpStatus.CONFLICT)
                .body(ApiResponse.error(409, integrityMessage(ex)));
    }

    /**
     * Lỗi ràng buộc CSDL → câu tiếng Việt người dùng hiểu được (2026-12-08, chủ dự án: "hiển thị tất cả các lỗi tiếng việt").
     * Đoán loại lỗi theo thông báo gốc của PostgreSQL (khoá ngoại / trùng khoá duy nhất / thiếu giá trị bắt buộc).
     */
    static String integrityMessage(Throwable ex) {
        StringBuilder all = new StringBuilder();
        for (Throwable t = ex; t != null && all.length() < 4000; t = t.getCause()) {
            if (t.getMessage() != null) all.append(t.getMessage()).append('\n');
            if (t.getCause() == t) break;
        }
        String m = all.toString().toLowerCase();
        if (m.contains("violates foreign key") && (m.contains("update or delete") || m.contains("delete from")))
            return "Không xoá/sửa được: dữ liệu này đang được dùng ở nơi khác (ví dụ chuyến đã khớp ở Đối chiếu, "
                    + "hoặc mục danh mục đang được phiếu nhập liệu sử dụng).";
        if (m.contains("violates foreign key"))
            return "Dữ liệu tham chiếu không tồn tại (mục danh mục đã bị xoá hoặc không hợp lệ) — vui lòng chọn lại.";
        if (m.contains("duplicate key") || m.contains("unique constraint"))
            return "Dữ liệu bị trùng: đã có bản ghi giống hệt trong hệ thống — vui lòng kiểm tra lại.";
        if (m.contains("not-null") || m.contains("null value in column"))
            return "Thiếu dữ liệu bắt buộc — vui lòng nhập đủ các ô có dấu *.";
        if (m.contains("value too long"))
            return "Có ô nhập quá dài so với giới hạn cho phép — vui lòng rút gọn.";
        if (m.contains("check constraint"))
            return "Giá trị nhập không hợp lệ (ngoài phạm vi cho phép) — vui lòng kiểm tra lại.";
        return "Dữ liệu không hợp lệ hoặc bị trùng — vui lòng kiểm tra lại.";
    }

    /** Lỗi kiểm tra ràng buộc trên thực thể lúc lưu (bọc trong TransactionSystemException) → 400 tiếng Việt thay vì 500. */
    @ExceptionHandler(org.springframework.transaction.TransactionSystemException.class)
    public ResponseEntity<ApiResponse<Void>> handleTransaction(org.springframework.transaction.TransactionSystemException ex) {
        Throwable root = ex.getRootCause();
        if (root instanceof ConstraintViolationException cve) {
            String message = cve.getConstraintViolations().stream().map(v -> v.getMessage())
                    .distinct().collect(Collectors.joining("; "));
            return ResponseEntity.status(HttpStatus.BAD_REQUEST)
                    .body(ApiResponse.error(400, "Dữ liệu chưa hợp lệ: " + message));
        }
        return handleGeneral(ex);
    }

    /**
     * Thân request không đọc được (JSON sai cú pháp, sai bảng mã, sai kiểu).
     *
     * <p>Đây là lỗi của phía GỬI, phải trả 400. Trước đây nó rơi xuống
     * {@link #handleGeneral} thành 500 "Internal server error" — vừa đổ oan
     * cho máy chủ, vừa giấu mất nguyên nhân thật khiến người gọi không biết
     * đường sửa.
     */
    @ExceptionHandler(HttpMessageNotReadableException.class)
    public ResponseEntity<ApiResponse<Void>> handleUnreadableBody(HttpMessageNotReadableException ex) {
        log.warn("Không đọc được thân request: {}", ex.getMessage());
        return ResponseEntity.status(HttpStatus.BAD_REQUEST)
                .body(ApiResponse.error(400,
                        "Dữ liệu gửi lên không đọc được (JSON sai định dạng hoặc sai bảng mã UTF-8)."));
    }

    /**
     * Tham số trên đường dẫn hoặc query sai kiểu.
     *
     * <p>Điển hình: gọi {@code /api/cargo-types/acceptance-products} trong khi
     * chỉ còn {@code /api/cargo-types/{id}} — "acceptance-products" không đọc
     * được thành số. Đó là lỗi của phía GỌI, phải trả 400; trước đây nó rơi
     * xuống handler chung thành 500 và trông như hệ thống hỏng.
     */
    /**
     * File tải lên vượt giới hạn (spring.servlet.multipart) — 2026-12-20: trước đây rơi xuống {@link #handleGeneral}
     * thành "Lỗi máy chủ — vui lòng thử lại" nên người dùng không biết là file quá lớn.
     */
    @ExceptionHandler(org.springframework.web.multipart.MaxUploadSizeExceededException.class)
    public ResponseEntity<ApiResponse<Void>> handleUploadTooLarge(org.springframework.web.multipart.MaxUploadSizeExceededException ex) {
        log.warn("File tải lên quá lớn: {}", ex.getMessage());
        return ResponseEntity.status(HttpStatus.PAYLOAD_TOO_LARGE)
                .body(ApiResponse.error(413, "File quá lớn — tối đa 30 MB mỗi file. Hãy tách file thành nhiều phần nhỏ hơn rồi nạp lại."));
    }

    @ExceptionHandler(MethodArgumentTypeMismatchException.class)
    public ResponseEntity<ApiResponse<Void>> handleTypeMismatch(MethodArgumentTypeMismatchException ex) {
        String expected = ex.getRequiredType() != null ? ex.getRequiredType().getSimpleName() : "hợp lệ";
        log.warn("Tham số sai kiểu: {} = {}", ex.getName(), ex.getValue());
        return ResponseEntity.status(HttpStatus.BAD_REQUEST)
                .body(ApiResponse.error(400, "Tham số \"" + ex.getName() + "\" không hợp lệ: \""
                        + ex.getValue() + "\" (cần kiểu " + expected + ")."));
    }

    @ExceptionHandler(Exception.class)
    public ResponseEntity<ApiResponse<Void>> handleGeneral(Exception ex) {
        log.error("Unhandled exception", ex);
        return ResponseEntity.status(HttpStatus.INTERNAL_SERVER_ERROR)
                .body(ApiResponse.error(500, "Lỗi máy chủ — vui lòng thử lại; nếu vẫn lỗi, báo quản trị hệ thống."));
    }
}
