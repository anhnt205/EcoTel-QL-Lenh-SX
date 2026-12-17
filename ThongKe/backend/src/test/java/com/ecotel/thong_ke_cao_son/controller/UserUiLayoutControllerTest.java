package com.ecotel.thong_ke_cao_son.controller;

import com.ecotel.thong_ke_cao_son.exception.BadRequestException;
import com.ecotel.thong_ke_cao_son.exception.ForbiddenException;
import com.ecotel.thong_ke_cao_son.model.UserUiLayout;
import com.ecotel.thong_ke_cao_son.permission.PermissionDto;
import com.ecotel.thong_ke_cao_son.repository.UserUiLayoutRepository;
import com.ecotel.thong_ke_cao_son.security.AppUserDetails;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.context.SecurityContextHolder;

import java.util.Map;
import java.util.Optional;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.Mockito.*;

/** Thứ tự cột bảng nhập liệu lưu THEO TÀI KHOẢN (2026-12-04, chủ dự án: "lưu theo từng account, ai sắp xếp kéo thả sao thì lưu dấu lại"). */
class UserUiLayoutControllerTest {

    private final UserUiLayoutRepository repo = mock(UserUiLayoutRepository.class);
    // chỉ nhận repository: ứng dụng không có bean ObjectMapper để tiêm (tiêm vào đã làm backend không khởi động — 2026-12-04)
    private final UserUiLayoutController controller = new UserUiLayoutController(repo);

    private void login(String userId, String resource) {
        AppUserDetails user = AppUserDetails.builder()
                .userId(userId)
                .username("u" + userId)
                .permissions(Map.of(resource, PermissionDto.builder().r(true).build()))
                .build();
        SecurityContextHolder.getContext().setAuthentication(new UsernamePasswordAuthenticationToken(user, null, user.getAuthorities()));
    }

    @AfterEach
    void clear() {
        SecurityContextHolder.clearContext();
    }

    @Test
    @DisplayName("Lưu và đọc theo đúng tài khoản đang đăng nhập")
    void savesPerUser() {
        login("42", "transport-reports");
        controller.put("transport-flat-entry", Map.of("value", "[\"vehicleNo\",\"year\"]"));
        ArgumentCaptor<UserUiLayout> cap = ArgumentCaptor.forClass(UserUiLayout.class);
        verify(repo).save(cap.capture());
        assertThat(cap.getValue().getUserId()).isEqualTo("42");
        assertThat(cap.getValue().getLayoutKey()).isEqualTo("transport-flat-entry");

        when(repo.findById(new UserUiLayout.Key("42", "transport-flat-entry"))).thenReturn(Optional.of(cap.getValue()));
        assertThat(controller.get("transport-flat-entry").getData().get("value")).isEqualTo("[\"vehicleNo\",\"year\"]");
    }

    @Test
    @DisplayName("Không có quyền xem màn tương ứng → từ chối; khoá lạ → báo lỗi; JSON hỏng → báo lỗi")
    void guards() {
        login("42", "transport-reports");
        assertThatThrownBy(() -> controller.get("mining-flat-entry")).isInstanceOf(ForbiddenException.class);
        assertThatThrownBy(() -> controller.get("other")).isInstanceOf(BadRequestException.class);
        assertThatThrownBy(() -> controller.put("transport-flat-entry", Map.of("value", "[oops"))).isInstanceOf(BadRequestException.class);
        verify(repo, never()).save(any());
    }

    @Test
    @DisplayName("Thứ tự cột bảng Đối chiếu (khoá recon-columns) lưu được theo tài khoản có quyền Đối chiếu")
    void savesReconColumns() {
        login("5", "reconciliation");
        controller.put("recon-columns", Map.of("value", "[\"year\",\"month\"]"));
        ArgumentCaptor<UserUiLayout> cap = ArgumentCaptor.forClass(UserUiLayout.class);
        verify(repo).save(cap.capture());
        assertThat(cap.getValue().getLayoutKey()).isEqualTo("recon-columns");
        assertThat(cap.getValue().getUserId()).isEqualTo("5");
    }

    @Test
    @DisplayName("Giá trị trống → xoá (về thứ tự mặc định)")
    void blankDeletes() {
        login("7", "excavation-reports");
        controller.put("mining-flat-entry", Map.of("value", ""));
        verify(repo).deleteById(new UserUiLayout.Key("7", "mining-flat-entry"));
    }
}
