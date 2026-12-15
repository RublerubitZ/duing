package com.duing.domain.clubregistration.service;

import com.duing.domain.clubregistration.entity.ClubRegistration;
import com.duing.domain.clubregistration.service.dto.ClubRegistrationDetails;
import com.duing.global.crypto.ClubRegistrationCipher;
import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.ObjectMapper;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Component;

/** 신청 자료의 명단·지도교수 암호문을 풀어 읽는다(스펙 §6-2). 신청자 본인 상세와 총동연 신청 자료 조회(BE-3)에서만 쓴다. */
@Slf4j
@Component
@RequiredArgsConstructor
public class ClubRegistrationDetailsReader {

    private final ClubRegistrationCipher clubRegistrationCipher;
    private final ObjectMapper objectMapper;

    /**
     * 암호문이 없거나(단과대·지도교수 없음, 또는 파기됨) 풀 수 없으면 null 이다 — 500 을 내지 않는다. 호출 측은 암호문이 있는데
     * null 이면 '불러오지 못함'(detailsUnavailable)으로 내린다. 모르는 JSON 키는 레코드의 @JsonIgnoreProperties 가 무시한다.
     */
    public ClubRegistrationDetails read(ClubRegistration registration) {
        String encryptedDetails = registration.getEncryptedDetails();
        if (encryptedDetails == null) {
            return null;
        }
        try {
            String detailsJson = clubRegistrationCipher.decrypt(encryptedDetails, registration.getClubId());
            return objectMapper.readValue(detailsJson, ClubRegistrationDetails.class);
        } catch (JsonProcessingException | RuntimeException readFailure) {
            // 키 교체 실수·암호문 치환(AAD 불일치)·깨진 토큰·이 버전이 모르는 임원 값. Jackson 예외 메시지에 평문 조각
            // (이름·전화번호·잘못된 값)이 섞이므로 예외 메시지·스택 없이 종류 이름만 남긴다.
            log.error("[동아리 등록 신청] 신청 자료 복호화 실패 - registrationId={}, cause={}",
                    registration.getId(), readFailure.getClass().getSimpleName());
            return null;
        }
    }
}
