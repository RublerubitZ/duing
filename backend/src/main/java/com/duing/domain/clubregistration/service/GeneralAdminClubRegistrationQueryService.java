package com.duing.domain.clubregistration.service;

import com.duing.domain.club.exception.ClubException;
import com.duing.domain.club.repository.ClubRepository;
import com.duing.domain.clubregistration.entity.ClubRegistration;
import com.duing.domain.clubregistration.repository.ClubRegistrationRepository;
import com.duing.domain.clubregistration.service.dto.ClubRegistrationDetails;
import com.duing.domain.clubregistration.service.dto.query.AdminClubRegistrationQuery;
import com.duing.domain.user.repository.UserRepository;
import java.util.Optional;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * 총동연 신청 자료 조회. 권한은 컨트롤러의 {@code @PreAuthorize} 와 URL 레이어 백스톱(/api/v1/admin/**)이 맡는다.
 * 열람 기록(접근 로그)은 범위 밖이다(스펙 §13).
 */
@Service
@RequiredArgsConstructor
@Transactional(readOnly = true)
public class GeneralAdminClubRegistrationQueryService implements AdminClubRegistrationQueryService {

    private final ClubRepository clubRepository;
    private final ClubRegistrationRepository clubRegistrationRepository;
    private final UserRepository userRepository;
    private final ClubRegistrationDetailsReader clubRegistrationDetailsReader;

    @Override
    public Optional<AdminClubRegistrationQuery> findByClubId(Long clubId) {
        // 삭제(폐쇄·신청 취소)된 동아리는 @SQLRestriction 으로 보이지 않는다 — 총동연 상세와 같은 동아리 없음 404(스펙 §7-2).
        if (!clubRepository.existsById(clubId)) {
            throw new ClubException.ClubNotFoundException();
        }
        // 학생 신청이 아닌 동아리는 정상적인 '없음'이다 — 예외(WARN 로그) 대신 empty → 200 + data null.
        return clubRegistrationRepository.findByClubId(clubId)
                .filter(found -> found.getCancelledAt() == null)
                .map(this::toQuery);
    }

    private AdminClubRegistrationQuery toQuery(ClubRegistration registration) {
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
                ClubRegistrationRequirementPolicy.evaluate(registration, details),
                registration.getConsentedAt(),
                registration.getReviewedAt(),
                registration.getPiiPurgedAt(),
                // 취소된 신청은 위에서 걸러져(동아리 삭제 → 404, 취소 표시 → empty) 남는 기준은 심사 시각뿐이다. 심사 대기·파기 뒤에는 예정일이 없다.
                purged || registration.getReviewedAt() == null
                        ? null
                        : ClubRegistrationRetentionPolicy.purgeScheduledAt(registration.getReviewedAt()));
    }
}
