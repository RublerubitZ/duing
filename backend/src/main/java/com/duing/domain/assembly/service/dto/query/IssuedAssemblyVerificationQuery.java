package com.duing.domain.assembly.service.dto.query;

/** 원문 토큰은 쿠키로만, 복구 코드는 신청 응답으로 한 번만 나간다. */
public record IssuedAssemblyVerificationQuery(String token, String recoveryCode, AssemblyVerificationQuery verification) {
}
