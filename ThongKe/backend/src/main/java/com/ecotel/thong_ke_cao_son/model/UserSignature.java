package com.ecotel.thong_ke_cao_son.model;

import jakarta.persistence.*;
import lombok.*;

import java.time.LocalDateTime;

/** Ảnh chữ ký của cán bộ (V71). Khoá = _id tài khoản Điều phối. */
@Entity
@Table(name = "user_signatures")
@Getter
@Setter
@NoArgsConstructor
public class UserSignature {

    @Id
    @Column(name = "mongo_id", length = 40)
    private String mongoId;

    @Column(name = "signer_sub", nullable = false)
    private long signerSub;

    /** data:image/png;base64,… */
    @Column(name = "image", nullable = false, columnDefinition = "text")
    private String image;

    @Column(name = "updated_at", nullable = false)
    private LocalDateTime updatedAt;

    @Column(name = "updated_by", length = 200)
    private String updatedBy;
}
