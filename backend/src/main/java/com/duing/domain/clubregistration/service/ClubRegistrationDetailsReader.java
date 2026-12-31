package com.duing.domain.clubregistration.service;

import com.duing.domain.clubregistration.entity.ClubRegistration;
import com.duing.domain.clubregistration.service.dto.ClubRegistrationDetails;
import com.duing.global.crypto.ClubRegistrationCipher;
import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.util.Objects;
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
     * null 이면 셋 중 하나다 — 남긴 자료가 없거나(단과대·지도교수 없음), 파기됐거나(pii_purged_at 이 있으면 암호문이 남아 있어도
     * 풀지 않는다), 풀 수 없다. 500 을 내지 않는다. '불러오지 못함'(detailsUnavailable) 판정은 호출 측이 이 결과로
     * {@link #isUnavailable} 을 불러 정한다. 모르는 JSON 키는 레코드의 @JsonIgnoreProperties 가 무시한다.
     */
    public ClubRegistrationDetails read(ClubRegistration registration) {
        String encryptedDetails = registration.getEncryptedDetails();
        if (encryptedDetails == null || registration.getPiiPurgedAt() != null) {
            return null;
        }
        try {
            String detailsJson = clubRegistrationCipher.decrypt(encryptedDetails, registration.getClubId());
            ClubRegistrationDetails details = objectMapper.readValue(detailsJson, ClubRegistrationDetails.class);
            // 빈 명단 행(null)은 응답 변환에서 NPE(500)가 되므로 읽기 실패로 본다.
            if (details.members() != null && details.members().stream().anyMatch(Objects::isNull)) {
                throw new IllegalStateException("명단에 빈 행이 있습니다.");
            }
            return details;
        } catch (JsonProcessingException | RuntimeException readFailure) {
            // 키 교체 실수·암호문 치환(AAD 불일치)·깨진 토큰·이 버전이 모르는 임원 값. Jackson 예외 메시지에 평문 조각
            // (이름·전화번호·잘못된 값)이 섞이므로 예외 메시지·스택 없이 종류 이름만 남긴다.
            log.error("[동아리 등록 신청] 신청 자료 복호화 실패 - registrationId={}, cause={}",
                    registration.getId(), readFailure.getClass().getSimpleName());
            return null;
        }
    }

    /**
     * '불러오지 못함'(detailsUnavailable) 판정 — 신청자 본인 상세와 총동연 신청 자료가 이 하나를 쓴다. 파기 표시가 있으면 아니다.
     * 암호문이 있는데 못 읽었으면 그렇다. 중앙 신청은 늘 명단이 있으므로 파기 표시 없이 명단이 없으면(암호문 없음·빈 명단) 자료
     * 손상이다 — 요건 점검의 UNAVAILABLE 과 같은 판정. 단과대가 지도교수를 안 적어 암호문이 없는 것은 '남긴 자료 없음'이라 아니다.
     * 명단 손상은 {@link #read} 가 로그를 남기지 않는 경우라 여기서 ERROR 한 줄을 남긴다(복호화 실패는 read 가 이미 남겨 건너뛴다).
     * 두 호출 측 모두 조회 한 번에 한 번만 부른다.
     */
    public static boolean isUnavailable(ClubRegistration registration, ClubRegistrationDetails details) {
        if (registration.getPiiPurgedAt() != null) {
            return false;
        }
        if (registration.isCentralClub()) {
            boolean readFailed = registration.getEncryptedDetails() != null && details == null;
            boolean missingRoster = !readFailed
                    && (details == null || details.members() == null || details.members().isEmpty());
            if (missingRoster) {
                log.error("[동아리 등록 신청] 신청 자료 명단 없음 - registrationId={}, cause=MissingRoster",
                        registration.getId());
            }
            return readFailed || missingRoster;
        }
        return registration.getEncryptedDetails() != null && details == null;
    }
}
