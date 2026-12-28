package com.duing.domain.assembly.service;

import com.duing.domain.assembly.entity.AssemblyPhotoKind;
import com.duing.domain.assembly.entity.AssemblyVerification;
import com.duing.domain.assembly.entity.AssemblyVerificationStatus;
import com.duing.domain.assembly.service.dto.command.RequestAssemblyVerificationCommand;
import com.duing.domain.assembly.service.dto.query.AdminAssemblyVerificationQuery;
import com.duing.domain.assembly.service.dto.query.AssemblyPhotoQuery;
import com.duing.domain.assembly.service.dto.query.AssemblyVerificationQuery;
import com.duing.domain.assembly.service.dto.query.IssuedAssemblyVerificationQuery;
import java.util.Collection;
import java.util.List;
import org.springframework.data.domain.Page;

/** 비회원 재학생 인증 — 신청·상태·복구·삭제와 관리자 심사. */
public interface AssemblyVerificationService {

    IssuedAssemblyVerificationQuery request(RequestAssemblyVerificationCommand command);

    /** 이 브라우저가 신청한 인증 — 방향마다 최대 하나. */
    List<AssemblyVerificationQuery> getMine(Collection<String> tokens);

    IssuedAssemblyVerificationQuery recover(String studentId, String recoveryCode, String clientIp);

    void deleteMine(String token);

    List<AssemblyVerification> findApproved(Collection<String> tokens);

    Page<AdminAssemblyVerificationQuery> list(AssemblyVerificationStatus status, int page, int size);

    AssemblyPhotoQuery getPhoto(Long verificationId, AssemblyPhotoKind kind, Long adminId);

    void approve(Long verificationId, Long adminId);

    void reject(Long verificationId, Long adminId, String reason);
}
