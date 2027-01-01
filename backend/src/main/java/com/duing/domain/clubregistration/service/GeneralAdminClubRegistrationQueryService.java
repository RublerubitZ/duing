package com.duing.domain.clubregistration.service;

import com.duing.domain.club.entity.Club;
import com.duing.domain.club.entity.ClubStatus;
import com.duing.domain.club.exception.ClubException;
import com.duing.domain.club.repository.ClubRepository;
import com.duing.domain.clubaudit.entity.ClubAuditEvent;
import com.duing.domain.clubaudit.entity.ClubAuditEventType;
import com.duing.domain.clubaudit.repository.ClubAuditEventRepository;
import com.duing.domain.clubaudit.support.AuditDetailJson;
import com.duing.domain.clubregistration.entity.ClubRegistration;
import com.duing.domain.clubregistration.repository.ClubRegistrationRepository;
import com.duing.domain.clubregistration.service.dto.ClubRegistrationDetails;
import com.duing.domain.clubregistration.service.dto.query.AdminClubRegistrationQuery;
import com.duing.domain.user.repository.UserRepository;
import java.util.Map;
import java.util.Optional;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * 총동연 신청 자료 조회. 권한은 컨트롤러의 {@code @PreAuthorize} 와 URL 레이어 백스톱(/api/v1/admin/**)이 맡는다.
 * 신청 자료를 내줄 때마다 조회한 계정·동아리·신청 id 와 명단·지도교수를 실었는지만 info 로그로 남긴다(값은 남기지 않는다).
 * 로그는 배포(컨테이너 교체)로 사라지므로, 명단·지도교수를 실은 조회는 감사 행(CLUB_REGISTRATION_VIEWED)으로도 남긴다.
 */
@Slf4j
@Service
@RequiredArgsConstructor
@Transactional(readOnly = true)
public class GeneralAdminClubRegistrationQueryService implements AdminClubRegistrationQueryService {

    private final ClubRepository clubRepository;
    private final ClubRegistrationRepository clubRegistrationRepository;
    private final UserRepository userRepository;
    private final ClubRegistrationDetailsReader clubRegistrationDetailsReader;
    private final ClubAuditEventRepository clubAuditEventRepository;

    @Override
    @Transactional // 열람 감사 행을 쓴다 — 클래스 기본(readOnly)으로는 저장되지 않는다.
    public Optional<AdminClubRegistrationQuery> findByClubId(Long clubId, Long actorUserId) {
        // 삭제(폐쇄·신청 취소)된 동아리는 @SQLRestriction 으로 보이지 않는다 — 총동연 상세와 같은 동아리 없음 404(스펙 §7-2).
        Club club = clubRepository.findById(clubId).orElseThrow(ClubException.ClubNotFoundException::new);
        // 학생 신청이 아닌 동아리는 정상적인 '없음'이다 — 예외(WARN 로그) 대신 empty → 200 + data null.
        Optional<AdminClubRegistrationQuery> registrationQuery = clubRegistrationRepository.findByClubId(clubId)
                .filter(found -> found.getCancelledAt() == null)
                .map(registration -> toQuery(registration, club.getStatus()));
        // 명단 개인정보 열람은 그 자체가 기록 대상이다. 이름·학번·전화번호 같은 값은 절대 남기지 않는다(PHONE_VIEW 로그와 같은 형식).
        registrationQuery.ifPresent(query -> {
            boolean detailsDisclosed = query.members() != null || query.advisor() != null;
            log.info("club registration view: actorUserId={}, clubId={}, registrationId={}, detailsDisclosed={}",
                    actorUserId, clubId, query.registrationId(), detailsDisclosed);
            if (detailsDisclosed) {
                clubAuditEventRepository.save(ClubAuditEvent.memberPiiAccess(
                        ClubAuditEventType.CLUB_REGISTRATION_VIEWED, clubId, actorUserId,
                        AuditDetailJson.of(Map.of("registrationId", query.registrationId()))));
            }
        });
        return registrationQuery;
    }

    private AdminClubRegistrationQuery toQuery(ClubRegistration registration, ClubStatus clubStatus) {
        // 파기는 암호문 유무가 아니라 파기 표시로 본다(리더도 파기 표시가 있으면 풀지 않는다).
        boolean purged = registration.getPiiPurgedAt() != null;
        // '불러오지 못함'은 신청자 본인 상세와 같은 판정이다 — 그때는 명단·지도교수를 모두 내리지 않고 점검도 UNAVAILABLE 로 낸다.
        ClubRegistrationDetails readDetails = clubRegistrationDetailsReader.read(registration);
        boolean detailsUnavailable = ClubRegistrationDetailsReader.isUnavailable(registration, readDetails);
        ClubRegistrationDetails details = detailsUnavailable ? null : readDetails;
        AdminClubRegistrationQuery.Requester requester = userRepository.findById(registration.getRequesterUserId())
                .map(user -> new AdminClubRegistrationQuery.Requester(user.getId(), user.getName(), user.getStudentId()))
                .orElse(null);
        return new AdminClubRegistrationQuery(
                registration.getId(),
                registration.getClubId(),
                requester,
                registration.isCentralClub(),
                registration.getMemberCount(),
                registration.getMinMembersRequired(),
                // 단과대는 명단이 없다 — 지도교수만 암호화돼 있어도 members 는 null 로 내린다.
                registration.isCentralClub() && details != null ? details.members() : null,
                details == null ? null : details.advisor(),
                detailsUnavailable,
                purged,
                registration.isAdvisorConsentConfirmed(),
                registration.getBylawsText(),
                registration.isBylawsCoversMembership(),
                registration.isBylawsCoversOfficers(),
                registration.isBylawsCoversFinance(),
                registration.isSensitiveConsent(),
                ClubRegistrationRequirementPolicy.evaluate(registration, details),
                registration.getConsentedAt(),
                registration.getReviewedAt(),
                registration.getPiiPurgedAt(),
                // 취소된 신청은 위에서 걸러져(동아리 삭제 → 404, 취소 표시 → empty) 남는 기준은 심사 시각뿐이다. 심사 대기·파기 뒤에는 예정일이 없다.
                // 동아리가 승인 대기면 롤백이 남긴 낡은 심사 시각이 있어도 파기 잡이 건너뛰므로 예정일을 보이지 않는다.
                purged || registration.getReviewedAt() == null || clubStatus == ClubStatus.PENDING_APPROVAL
                        ? null
                        : ClubRegistrationRetentionPolicy.purgeScheduledAt(registration.getReviewedAt()));
    }
}
