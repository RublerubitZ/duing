package com.duing.domain.assembly.repository;

import com.duing.domain.assembly.entity.AssemblyVerificationPhoto;
import java.util.Collection;
import java.util.List;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

public interface AssemblyVerificationPhotoRepository extends JpaRepository<AssemblyVerificationPhoto, Long> {

    // 사진 바이트를 읽지 않고 지운다.
    @Modifying
    @Query("DELETE FROM AssemblyVerificationPhoto photo WHERE photo.verificationId = :verificationId")
    void deletePhoto(@Param("verificationId") Long verificationId);

    @Query("SELECT photo.verificationId FROM AssemblyVerificationPhoto photo WHERE photo.verificationId IN :verificationIds")
    List<Long> findIdsWithPhoto(@Param("verificationIds") Collection<Long> verificationIds);
}
