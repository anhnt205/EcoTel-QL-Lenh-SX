package com.ecotel.thong_ke_cao_son.service;

import com.ecotel.thong_ke_cao_son.exception.BadRequestException;
import com.ecotel.thong_ke_cao_son.exception.ForbiddenException;
import com.ecotel.thong_ke_cao_son.model.*;
import com.ecotel.thong_ke_cao_son.permission.PermissionDto;
import com.ecotel.thong_ke_cao_son.repository.*;
import com.ecotel.thong_ke_cao_son.security.AppUserDetails;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

import java.util.List;
import java.util.Map;
import java.util.Optional;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.*;

class ReportSignServiceTest {

    private static final String MONGO_A = "6650000000000000000000a1";
    private static final String MONGO_B = "6650000000000000000000b2";
    private static final String PNG = "data:image/png;base64,iVBORw0KGgo=";

    private final ReportSignRequestRepository requests = mock(ReportSignRequestRepository.class);
    private final ReportSignContentRepository contents = mock(ReportSignContentRepository.class);
    private final UserSignatureRepository signatures = mock(UserSignatureRepository.class);
    private final UserRepository users = mock(UserRepository.class);
    private final ReportSignService service = new ReportSignService(requests, contents, signatures, users);

    private final AppUserDetails boss = user(ReportSignService.subOf(MONGO_A), "Giám đốc A", Map.of());
    private final AppUserDetails chief = user(ReportSignService.subOf(MONGO_B), "Trưởng phòng B", Map.of());
    private final AppUserDetails author = user(7L, "Người lập", Map.of());

    private ReportSignRequest saved;

    private static AppUserDetails user(long sub, String name, Map<String, PermissionDto> permissions) {
        return AppUserDetails.builder().userId(String.valueOf(sub)).fullName(name).permissions(permissions).build();
    }

    private static User account(long id, String mongoId, String name) {
        User u = new User();
        u.setId(id);
        u.setMongoId(mongoId);
        u.setFullName(name);
        u.setActive(true);
        return u;
    }

    private static UserSignature signatureOf(String image) {
        UserSignature s = new UserSignature();
        s.setImage(image);
        return s;
    }

    @BeforeEach
    void setUp() {
        when(users.findById(1L)).thenReturn(Optional.of(account(1, MONGO_A, "Giám đốc A")));
        when(users.findById(2L)).thenReturn(Optional.of(account(2, MONGO_B, "Trưởng phòng B")));
        when(requests.save(any())).thenAnswer(inv -> {
            saved = inv.getArgument(0);
            saved.setId(10L);
            return saved;
        });
        when(requests.lockById(10L)).thenAnswer(inv -> Optional.ofNullable(saved));
        when(requests.findById(10L)).thenAnswer(inv -> Optional.ofNullable(saved));
    }

    private void submit() {
        submit(false);
    }

    private void submit(boolean sequential) {
        service.create(new ReportSignService.CreateInput("Biên bản tháng 12", "<table></table>",
                List.of(new ReportSignService.SignerInput(1L, "GIÁM ĐỐC"), new ReportSignService.SignerInput(2L, "TRƯỞNG PHÒNG")), sequential), author);
    }

    @Test
    void sequentialSigningWaitsForThePersonBefore() {
        submit(true);
        when(signatures.findFirstBySignerSubOrderByUpdatedAtDesc(anyLong())).thenReturn(Optional.of(signatureOf(PNG)));
        when(requests.findForSigner(org.mockito.ArgumentMatchers.anyLong(), any())).thenAnswer(inv -> List.of(saved));
        // người thứ hai chưa thấy biên bản và chưa ký / từ chối được
        assertTrue(service.inbox(chief).isEmpty());
        BadRequestException early = assertThrows(BadRequestException.class, () -> service.sign(10L, chief));
        assertTrue(early.getMessage().contains("Giám đốc A"));
        assertThrows(BadRequestException.class, () -> service.reject(10L, "sai", chief));
        assertTrue(service.inbox(boss).get(0).myTurn());
        assertFalse(service.sign(10L, boss).myTurn());
        assertTrue(service.inbox(chief).get(0).myTurn());
        assertEquals("SIGNED", service.sign(10L, chief).status());
    }

    @Test
    void unorderedSigningLetsAnyoneSignFirst() {
        submit(false);
        when(signatures.findFirstBySignerSubOrderByUpdatedAtDesc(anyLong())).thenReturn(Optional.of(signatureOf(PNG)));
        when(requests.findForSigner(org.mockito.ArgumentMatchers.anyLong(), any())).thenAnswer(inv -> List.of(saved));
        assertTrue(service.inbox(chief).get(0).myTurn());
        assertEquals("PENDING", service.sign(10L, chief).status());
        assertEquals("SIGNED", service.sign(10L, boss).status());
    }

    @Test
    void subOfMatchesDieuPhoiToken() {
        // numericSub của Điều phối: parseInt(12 ký tự hex cuối, 16)
        assertEquals(0xa1L, ReportSignService.subOf(MONGO_A));
        assertEquals(0xffffffffffffL, ReportSignService.subOf("000000000000ffffffffffff"));
        assertThrows(BadRequestException.class, () -> ReportSignService.subOf("abc"));
    }

    @Test
    void createKeepsSignerOrderAndContent() {
        submit();
        assertEquals("PENDING", saved.getStatus());
        assertEquals(List.of(0, 1), saved.getTasks().stream().map(ReportSignTask::getOrd).toList());
        assertEquals(ReportSignService.subOf(MONGO_B), saved.getTasks().get(1).getSignerSub());
        verify(contents).save(any(ReportSignContent.class));
    }

    @Test
    void createRejectsEmptySigners() {
        assertThrows(BadRequestException.class,
                () -> service.create(new ReportSignService.CreateInput("x", "<p/>", List.of(), false), author));
    }

    @Test
    void signNeedsSignatureImage() {
        submit();
        when(signatures.findFirstBySignerSubOrderByUpdatedAtDesc(anyLong())).thenReturn(Optional.empty());
        assertThrows(BadRequestException.class, () -> service.sign(10L, boss));
        assertEquals("PENDING", saved.getTasks().get(0).getStatus());
    }

    @Test
    void requestIsSignedOnlyWhenEveryoneSigned() {
        submit();
        when(signatures.findFirstBySignerSubOrderByUpdatedAtDesc(anyLong())).thenReturn(Optional.of(signatureOf(PNG)));
        assertEquals("PENDING", service.sign(10L, boss).status());
        assertEquals("SIGNED", service.sign(10L, chief).status());
        assertEquals(Map.of(0, PNG, 1, PNG), service.detail(10L, author).signatures());
        assertThrows(BadRequestException.class, () -> service.sign(10L, boss)); // đã ký xong
    }

    @Test
    void onlyInvitedPeopleSignOrSee() {
        submit();
        AppUserDetails stranger = user(999L, "Người khác", Map.of());
        assertThrows(ForbiddenException.class, () -> service.sign(10L, stranger));
        assertThrows(ForbiddenException.class, () -> service.sign(10L, author)); // người trình không nằm trong danh sách ký
        assertThrows(ForbiddenException.class, () -> service.detail(10L, stranger));
        assertThrows(ForbiddenException.class, () -> service.cancel(10L, boss));
    }

    @Test
    void rejectNeedsReasonAndClosesTheRequest() {
        submit();
        assertThrows(BadRequestException.class, () -> service.reject(10L, "  ", boss));
        assertEquals("REJECTED", service.reject(10L, "Sai số liệu", boss).status());
        assertThrows(BadRequestException.class, () -> service.sign(10L, chief));
    }

    @Test
    void signatureOfOthersNeedsStaffEditPermission() {
        assertThrows(ForbiddenException.class, () -> service.saveSignature(MONGO_A, PNG, author));
        assertThrows(BadRequestException.class, () -> service.saveSignature(MONGO_A, "data:text/html;base64,AAAA", boss));
        AppUserDetails hr = user(8L, "Nhân sự", Map.of("users", PermissionDto.builder().u(true).build()));
        when(signatures.findById(MONGO_A)).thenReturn(Optional.empty());
        when(signatures.save(any())).thenAnswer(inv -> inv.getArgument(0));
        assertEquals(PNG, service.saveSignature(MONGO_A, PNG, hr).image());
    }

    private static long anyLong() {
        return org.mockito.ArgumentMatchers.anyLong();
    }
}
