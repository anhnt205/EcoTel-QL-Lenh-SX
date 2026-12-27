package com.ecotel.thong_ke_cao_son.repository;

import com.ecotel.thong_ke_cao_son.model.UserSignature;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.Optional;

public interface UserSignatureRepository extends JpaRepository<UserSignature, String> {

    Optional<UserSignature> findFirstBySignerSubOrderByUpdatedAtDesc(long signerSub);
}
