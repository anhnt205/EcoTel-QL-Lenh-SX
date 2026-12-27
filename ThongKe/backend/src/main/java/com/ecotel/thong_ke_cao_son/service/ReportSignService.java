package com.ecotel.thong_ke_cao_son.service;

import com.ecotel.thong_ke_cao_son.exception.BadRequestException;
import com.ecotel.thong_ke_cao_son.exception.ForbiddenException;
import com.ecotel.thong_ke_cao_son.exception.ResourceNotFoundException;
import com.ecotel.thong_ke_cao_son.model.*;
import com.ecotel.thong_ke_cao_son.repository.*;
import com.ecotel.thong_ke_cao_son.security.AppUserDetails;
import lombok.RequiredArgsConstructor;
import org.springframework.data.domain.PageRequest;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.LocalDateTime;
import java.util.Comparator;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.regex.Pattern;

/**
 * Trình ký báo cáo (2026-12-27): người trình chụp tờ báo cáo đang xem + chọn người ký → người ký thấy ở mục Ký duyệt, xem rồi Ký / Từ chối.
 * Ký = đóng ảnh chữ ký (khai ở danh mục Nhân viên) vào đúng chỗ ký. Người ký nhận diện bằng số {@code sub} trong token Điều phối.
 */
@Service
@RequiredArgsConstructor
public class ReportSignService {

    public static final String PENDING = "PENDING";
    public static final String SIGNED = "SIGNED";
    public static final String REJECTED = "REJECTED";
    public static final String CANCELLED = "CANCELLED";

    static final int MAX_HTML = 5_000_000;
    static final int MAX_IMAGE = 500_000;
    static final int MAX_SIGNERS = 20;
    private static final int LIST_LIMIT = 300;
    private static final Pattern IMAGE = Pattern.compile("data:image/(png|jpeg|webp);base64,[A-Za-z0-9+/]+={0,2}");
    private static final Pattern MONGO_ID = Pattern.compile("[0-9a-fA-F]{24}");

    private final ReportSignRequestRepository requests;
    private final ReportSignContentRepository contents;
    private final UserSignatureRepository signatures;
    private final UserRepository users;

    public record SignerInput(Long userId, String title) {}

    public record CreateInput(String title, String html, List<SignerInput> signers, boolean sequential) {}

    public record TaskView(int ord, String title, String name, String position, String status, LocalDateTime actedAt, String note, boolean mine) {}

    public record RequestView(Long id, String title, String status, String createdByName, LocalDateTime createdAt, LocalDateTime completedAt,
                              boolean createdByMe, boolean sequential, boolean myTurn, List<TaskView> tasks) {}

    /** signatures: chỗ ký (ord) → ảnh chữ ký đã đóng. */
    public record Detail(RequestView info, String html, Map<Integer, String> signatures) {}

    public record Person(Long id, String name, String position, String department) {}

    public record SignatureView(String image, LocalDateTime updatedAt, String updatedBy) {}

    /** Số {@code sub} của token Điều phối = 12 ký tự hex cuối của _id (WebApp/Backend/services/tkToken.js, numericSub). */
    static long subOf(String mongoId) {
        if (mongoId == null || !MONGO_ID.matcher(mongoId).matches()) throw new BadRequestException("Mã tài khoản không hợp lệ.");
        return Long.parseLong(mongoId.substring(mongoId.length() - 12), 16);
    }

    static long subOf(AppUserDetails me) {
        try {
            return Long.parseLong(me.getUserId());
        } catch (RuntimeException e) {
            throw new ForbiddenException("Phiên đăng nhập không xác định được tài khoản.");
        }
    }

    /** Người chọn được để ký: tài khoản đang hoạt động, có liên kết với tài khoản Điều phối (mới đăng nhập ký được). */
    @Transactional(readOnly = true)
    public List<Person> people(String keyword) {
        String like = "%" + (keyword == null ? "" : keyword.trim().toLowerCase()) + "%";
        return users.searchSigners(like, PageRequest.of(0, 40)).stream()
                .filter(u -> u.getMongoId() != null && MONGO_ID.matcher(u.getMongoId()).matches())
                .map(u -> new Person(u.getId(), u.getFullName(), u.getPosition() == null ? null : u.getPosition().getName(),
                        u.getDepartment() == null ? null : u.getDepartment().getName()))
                .toList();
    }

    @Transactional
    public RequestView create(CreateInput in, AppUserDetails me) {
        String title = in == null || in.title() == null ? "" : in.title().trim();
        if (title.isEmpty()) throw new BadRequestException("Nhập tên biên bản trình ký.");
        if (title.length() > 300) title = title.substring(0, 300);
        if (in.html() == null || in.html().isBlank()) throw new BadRequestException("Chưa có nội dung tờ báo cáo.");
        if (in.html().length() > MAX_HTML) throw new BadRequestException("Tờ báo cáo quá lớn để trình ký — hãy lọc bớt rồi trình lại.");
        if (in.signers() == null || in.signers().isEmpty()) throw new BadRequestException("Chọn ít nhất một người ký.");
        if (in.signers().size() > MAX_SIGNERS) throw new BadRequestException("Tối đa " + MAX_SIGNERS + " chỗ ký.");

        ReportSignRequest r = new ReportSignRequest();
        r.setTitle(title);
        r.setStatus(PENDING);
        r.setSequential(in.sequential());
        r.setCreatedBySub(subOf(me));
        r.setCreatedByName(me.getFullName());
        r.setCreatedAt(LocalDateTime.now());
        int ord = 0;
        for (SignerInput s : in.signers()) {
            if (s == null || s.userId() == null) throw new BadRequestException("Có chỗ ký chưa chọn người.");
            User u = users.findById(s.userId()).orElseThrow(() -> new BadRequestException("Không tìm thấy tài khoản người ký."));
            if (!Boolean.TRUE.equals(u.getActive())) throw new BadRequestException("Tài khoản «" + u.getFullName() + "» đang tạm dừng.");
            if (u.getMongoId() == null) throw new BadRequestException("Tài khoản «" + u.getFullName() + "» chưa liên kết với Điều phối nên không ký được.");
            ReportSignTask t = new ReportSignTask();
            t.setRequest(r);
            t.setOrd(ord++);
            t.setTitle(cut(s.title(), 300));
            t.setSignerSub(subOf(u.getMongoId()));
            t.setSignerName(u.getFullName());
            t.setSignerPosition(u.getPosition() == null ? null : cut(u.getPosition().getName(), 200));
            t.setStatus(PENDING);
            r.getTasks().add(t);
        }
        ReportSignRequest saved = requests.save(r);
        contents.save(new ReportSignContent(saved.getId(), in.html()));
        return view(saved, subOf(me));
    }

    @Transactional(readOnly = true)
    public List<RequestView> inbox(AppUserDetails me) {
        long sub = subOf(me);
        // ký theo thứ tự: biên bản chỉ tới tay người ký khi đến lượt (hoặc họ đã ký / từ chối rồi)
        return requests.findForSigner(sub, PageRequest.of(0, LIST_LIMIT)).stream()
                .filter(r -> !r.isSequential() || !turnOf(r, sub).isEmpty()
                        || r.getTasks().stream().anyMatch(t -> t.getSignerSub() == sub && !PENDING.equals(t.getStatus())))
                .map(r -> view(r, sub)).toList();
    }

    @Transactional(readOnly = true)
    public List<RequestView> sent(AppUserDetails me) {
        long sub = subOf(me);
        return requests.findByCreatedBySubOrderByCreatedAtDescIdDesc(sub, PageRequest.of(0, LIST_LIMIT)).stream().map(r -> view(r, sub)).toList();
    }

    @Transactional(readOnly = true)
    public Detail detail(Long id, AppUserDetails me) {
        long sub = subOf(me);
        ReportSignRequest r = requests.findById(id).orElseThrow(() -> new ResourceNotFoundException("Không tìm thấy biên bản trình ký."));
        boolean related = r.getCreatedBySub() == sub || r.getTasks().stream().anyMatch(t -> t.getSignerSub() == sub);
        if (!related && !me.hasPermission("users", "a")) throw new ForbiddenException("Bạn không được gửi biên bản này.");
        Map<Integer, String> images = new LinkedHashMap<>();
        r.getTasks().stream().filter(t -> SIGNED.equals(t.getStatus()) && t.getSignature() != null)
                .forEach(t -> images.put(t.getOrd(), t.getSignature()));
        String html = contents.findById(id).map(ReportSignContent::getHtml).orElse("");
        return new Detail(view(r, sub), html, images);
    }

    @Transactional
    public RequestView sign(Long id, AppUserDetails me) {
        long sub = subOf(me);
        ReportSignRequest r = lockPending(id);
        List<ReportSignTask> mine = myPending(r, sub);
        UserSignature signature = signatures.findFirstBySignerSubOrderByUpdatedAtDesc(sub).orElseThrow(() -> new BadRequestException(
                "Bạn chưa có ảnh chữ ký. Nhờ quản trị thêm ở Danh mục › Nhân viên (nút Chữ ký) rồi ký lại."));
        LocalDateTime now = LocalDateTime.now();
        mine.forEach(t -> {
            t.setStatus(SIGNED);
            t.setActedAt(now);
            t.setSignature(signature.getImage());
        });
        if (r.getTasks().stream().allMatch(t -> SIGNED.equals(t.getStatus()))) {
            r.setStatus(SIGNED);
            r.setCompletedAt(now);
        }
        return view(r, sub);
    }

    @Transactional
    public RequestView reject(Long id, String note, AppUserDetails me) {
        long sub = subOf(me);
        ReportSignRequest r = lockPending(id);
        List<ReportSignTask> mine = myPending(r, sub);
        String reason = cut(note, 500);
        if (reason == null || reason.isBlank()) throw new BadRequestException("Nhập lý do từ chối.");
        LocalDateTime now = LocalDateTime.now();
        mine.forEach(t -> {
            t.setStatus(REJECTED);
            t.setActedAt(now);
            t.setNote(reason.trim());
        });
        r.setStatus(REJECTED);
        r.setCompletedAt(now);
        return view(r, sub);
    }

    /** Người trình thu hồi khi chưa ký xong. */
    @Transactional
    public RequestView cancel(Long id, AppUserDetails me) {
        long sub = subOf(me);
        ReportSignRequest r = lockPending(id);
        if (r.getCreatedBySub() != sub && !me.hasPermission("users", "a")) throw new ForbiddenException("Chỉ người trình mới thu hồi được.");
        r.setStatus(CANCELLED);
        r.setCompletedAt(LocalDateTime.now());
        return view(r, sub);
    }

    // ── Ảnh chữ ký ─────────────────────────────────────────────────────────

    @Transactional(readOnly = true)
    public SignatureView mySignature(AppUserDetails me) {
        return signatures.findFirstBySignerSubOrderByUpdatedAtDesc(subOf(me)).map(ReportSignService::view).orElse(new SignatureView(null, null, null));
    }

    @Transactional(readOnly = true)
    public SignatureView signature(String mongoId, AppUserDetails me) {
        requireSignatureAccess(mongoId, me);
        return signatures.findById(mongoId).map(ReportSignService::view).orElse(new SignatureView(null, null, null));
    }

    @Transactional
    public SignatureView saveSignature(String mongoId, String image, AppUserDetails me) {
        requireSignatureAccess(mongoId, me);
        if (image == null || image.length() > MAX_IMAGE || !IMAGE.matcher(image).matches()) {
            throw new BadRequestException("Ảnh chữ ký phải là PNG / JPG / WEBP và không quá lớn.");
        }
        UserSignature s = signatures.findById(mongoId).orElseGet(UserSignature::new);
        s.setMongoId(mongoId);
        s.setSignerSub(subOf(mongoId));
        s.setImage(image);
        s.setUpdatedAt(LocalDateTime.now());
        s.setUpdatedBy(me.getFullName());
        return view(signatures.save(s));
    }

    @Transactional
    public void deleteSignature(String mongoId, AppUserDetails me) {
        requireSignatureAccess(mongoId, me);
        signatures.findById(mongoId).ifPresent(signatures::delete);
    }

    /** Chữ ký của chính mình, hoặc người được sửa danh mục Cán bộ nhân viên. */
    private static void requireSignatureAccess(String mongoId, AppUserDetails me) {
        if (subOf(mongoId) != subOf(me) && !me.hasPermission("users", "u")) {
            throw new ForbiddenException("Bạn không được xem / sửa chữ ký của người khác.");
        }
    }

    // ── chung ──────────────────────────────────────────────────────────────

    private ReportSignRequest lockPending(Long id) {
        ReportSignRequest r = requests.lockById(id).orElseThrow(() -> new ResourceNotFoundException("Không tìm thấy biên bản trình ký."));
        if (!PENDING.equals(r.getStatus())) throw new BadRequestException("Biên bản này không còn chờ ký.");
        return r;
    }

    private static List<ReportSignTask> myPending(ReportSignRequest r, long sub) {
        List<ReportSignTask> mine = turnOf(r, sub);
        if (!mine.isEmpty()) return mine;
        if (r.getTasks().stream().anyMatch(t -> t.getSignerSub() == sub && PENDING.equals(t.getStatus()))) {
            String before = r.getTasks().stream().filter(t -> PENDING.equals(t.getStatus()))
                    .min(Comparator.comparingInt(ReportSignTask::getOrd)).map(ReportSignTask::getSignerName).orElse("người trước");
            throw new BadRequestException("Chưa tới lượt bạn ký: biên bản ký theo thứ tự, đang chờ " + before + " ký.");
        }
        throw new ForbiddenException("Biên bản này không chờ bạn ký.");
    }

    /** Chỗ ký tôi được ký NGAY BÂY GIỜ. Theo thứ tự: chỉ các chỗ của tôi đang đứng đầu hàng chờ. */
    private static List<ReportSignTask> turnOf(ReportSignRequest r, long sub) {
        if (!PENDING.equals(r.getStatus())) return List.of();
        List<ReportSignTask> waiting = r.getTasks().stream().filter(t -> PENDING.equals(t.getStatus()))
                .sorted(Comparator.comparingInt(ReportSignTask::getOrd)).toList();
        if (!r.isSequential()) return waiting.stream().filter(t -> t.getSignerSub() == sub).toList();
        return waiting.stream().takeWhile(t -> t.getSignerSub() == sub).toList();
    }

    private static RequestView view(ReportSignRequest r, long sub) {
        List<TaskView> tasks = r.getTasks().stream()
                .map(t -> new TaskView(t.getOrd(), t.getTitle(), t.getSignerName(), t.getSignerPosition(), t.getStatus(), t.getActedAt(),
                        t.getNote(), t.getSignerSub() == sub))
                .toList();
        return new RequestView(r.getId(), r.getTitle(), r.getStatus(), r.getCreatedByName(), r.getCreatedAt(), r.getCompletedAt(),
                r.getCreatedBySub() == sub, r.isSequential(), !turnOf(r, sub).isEmpty(), tasks);
    }

    private static SignatureView view(UserSignature s) {
        return new SignatureView(s.getImage(), s.getUpdatedAt(), s.getUpdatedBy());
    }

    private static String cut(String s, int max) {
        return s == null || s.length() <= max ? s : s.substring(0, max);
    }
}
