package com.duing.domain.clubregistration.service;

import com.duing.domain.club.entity.Club;
import com.duing.domain.club.entity.ClubStatus;
import com.duing.domain.club.repository.ClubRepository;
import com.duing.domain.club.service.ClubClosureService;
import com.duing.domain.club.service.ClubService;
import com.duing.domain.club.service.dto.command.CreateClubCommand;
import com.duing.domain.clubregistration.entity.ClubRegistration;
import com.duing.domain.clubregistration.event.ClubRegistrationSubmittedEvent;
import com.duing.domain.clubregistration.exception.ClubRegistrationException;
import com.duing.domain.clubregistration.repository.ClubRegistrationRepository;
import com.duing.domain.clubregistration.service.dto.ClubRegistrationDetails;
import com.duing.domain.clubregistration.service.dto.command.SubmitClubRegistrationCommand;
import com.duing.domain.clubregistration.service.dto.query.MyClubRegistrationDetail;
import com.duing.domain.clubregistration.service.dto.query.MyClubRegistrationSummary;
import com.duing.domain.user.entity.User;
import com.duing.domain.user.exception.UserException;
import com.duing.domain.user.repository.UserRepository;
import com.duing.global.crypto.ClubRegistrationCipher;
import com.duing.global.file.FilePurpose;
import com.duing.global.file.UploadedObjectService;
import com.duing.global.time.TimeMapper;
import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.time.Clock;
import java.util.Optional;
import lombok.RequiredArgsConstructor;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
@RequiredArgsConstructor
@Transactional(readOnly = true)
public class GeneralClubRegistrationService implements ClubRegistrationService {

    private final ClubRegistrationRepository clubRegistrationRepository;
    private final UserRepository userRepository;
    private final ClubRepository clubRepository;
    private final ClubService clubService;
    private final ClubClosureService clubClosureService;
    private final ClubRegistrationCipher clubRegistrationCipher;
    private final ClubRegistrationDetailsReader clubRegistrationDetailsReader;
    private final ObjectMapper objectMapper;
    private final UploadedObjectService uploadedObjectService;
    // club_registration 시각 칸은 system regime — TimeMapper.systemNow 로 바꿔 쓴다.
    private final Clock clock;
    private final ApplicationEventPublisher eventPublisher;

    @Override
    @Transactional
    public Long submit(SubmitClubRegistrationCommand command) {
        Long requesterId = command.requesterUserId();
        // ① users 잠금 — 같은 학생의 제출·취소·탈퇴를 직렬화한다. 이 트랜잭션의 첫 조회다
        //    (잠금 순서 users → club → club_registration → club_member, 스펙 §4).
        userRepository.findByIdForUpdate(requesterId).orElseThrow(UserException.UserNotFoundException::new);
        // ①-1 제출 상한 — 잠금 뒤에 세야 동시 제출이 상한을 함께 넘지 못한다. 어떤 쓰기(②의 취소 포함)보다 먼저다.
        if (clubRegistrationRepository.countByRequesterUserIdAndCreatedAtAfter(requesterId,
                TimeMapper.systemNow(clock).minus(ClubRegistrationRequirementPolicy.SUBMISSION_LIMIT_WINDOW))
                >= ClubRegistrationRequirementPolicy.SUBMISSION_LIMIT) {
            throw new ClubRegistrationException.SubmissionLimitExceeded();
        }
        // ② 열린 신청 — 승인 대기면 409, 반려면 같은 트랜잭션에서 취소하고 새로 받는다(다시 신청).
        //    뒤 단계가 실패하면 취소까지 함께 롤백된다.
        Optional<Club> openClub = lockOpenRegistrationClub(requesterId);
        String rejectedLogoUrl = openClub.map(Club::getLogoUrl).orElse(null);
        if (openClub.isPresent()) {
            if (openClub.get().getStatus() == ClubStatus.PENDING_APPROVAL) {
                throw new ClubRegistrationException.OpenRegistrationExists();
            }
            cancelLocked(openClub.get(), requesterId);
        }
        // 취소의 연쇄 정리가 영속성 컨텍스트를 비웠을 수 있어 신청자를 다시 읽는다(행 잠금은 트랜잭션 끝까지 유지된다).
        User requester = userRepository.findById(requesterId).orElseThrow(UserException.UserNotFoundException::new);
        // ③ 요건 — 회장 행 학번은 신청자 학번과 같아야 한다.
        ClubRegistrationRequirementPolicy.Validated validated =
                ClubRegistrationRequirementPolicy.validate(command, requester.getStudentId());
        // ④ 로고 — 본인이 올린 동아리 로고(또는 반려 건의 로고)만. 같은 로고를 쓰면 ②에서 해제된 것을 다시 활성화한다.
        String logoUrl = command.logoUrl() == null || command.logoUrl().isBlank() ? null : command.logoUrl().strip();
        activateLogo(requesterId, logoUrl, rejectedLogoUrl);
        // ⑤ 승인 대기 동아리 + 신청자 회장 등록(기존 Slack '동아리 생성' 알림도 여기서 나간다)
        Long clubId = clubService.create(new CreateClubCommand(validated.name(), command.category(),
                validated.division(), validated.description(), logoUrl, requesterId, command.centralClub(),
                validated.college(), validated.department(), validated.tagline()));
        // ⑥ 신청 자료 — 명단·지도교수는 암호문으로만 남긴다
        ClubRegistration registration = ClubRegistration.submit(clubId, requesterId,
                command.centralClub(), validated.memberCount(), validated.minMembersRequired(),
                encryptDetails(validated.details(), clubId), validated.advisorConsentConfirmed(),
                validated.bylawsText(), command.bylawsCoversMembership(), command.bylawsCoversOfficers(),
                command.bylawsCoversFinance(), TimeMapper.systemNow(clock));
        if (validated.sensitiveConsent()) {
            registration.recordSensitiveConsent();
        }
        clubRegistrationRepository.save(registration);
        // ⑦ 접수 알림은 리스너가 커밋 직전에 이 트랜잭션에 저장한다 — 롤백되면 나가지 않는다.
        eventPublisher.publishEvent(new ClubRegistrationSubmittedEvent(registration.getId(), clubId, validated.name()));
        return clubId;
    }

    @Override
    public boolean isNameAvailable(Long userId, String name) {
        String normalizedName = ClubRegistrationRequirementPolicy.normalizeName(name);
        if (!clubRepository.existsByName(normalizedName)) {
            return true;
        }
        // 이름이 왜 안 되는지는 알려 주지 않는다 — 본인의 열린 반려 신청 이름만 예외로 true(스펙 §7-1).
        // 읽기 전용 확인이라 잠그지 않는다(최종 판정은 제출의 잠금·이름 유일 제약이 한다).
        return clubRegistrationRepository.findOpenClubIdByRequester(userId)
                .flatMap(clubRepository::findById)
                .filter(openClub -> openClub.getStatus() == ClubStatus.REJECTED)
                .filter(openClub -> openClub.getName().equals(normalizedName))
                .isPresent();
    }

    @Override
    public Optional<MyClubRegistrationSummary> findMySummary(Long userId) {
        // 신청과 동아리 조회 사이에 동아리가 폐쇄되면 없는 것으로 본다(읽기 전용, 잠그지 않는다).
        return clubRegistrationRepository.findLatestByRequester(userId)
                .flatMap(registration -> clubRepository.findById(registration.getClubId())
                        .map(club -> toSummary(registration, club)));
    }

    @Override
    public Optional<MyClubRegistrationDetail> findMyDetail(Long userId) {
        return clubRegistrationRepository.findLatestByRequester(userId)
                .flatMap(registration -> clubRepository.findById(registration.getClubId())
                        .map(club -> toDetail(registration, club)));
    }

    @Override
    @Transactional
    public void cancelMine(Long userId) {
        // users → club → club_registration → club_member 잠금 순서(스펙 §4)
        userRepository.findByIdForUpdate(userId).orElseThrow(UserException.UserNotFoundException::new);
        Optional<Club> openClub = lockOpenRegistrationClub(userId);
        if (openClub.isPresent()) {
            cancelLocked(openClub.get(), userId);
            return;
        }
        // 열린 신청이 없는데 '최근 신청'이 남아 있으면 승인된 건(운영·운영 중단)이다 — 승인 대기·반려로 되돌아가는 전이는 없다.
        if (clubRegistrationRepository.findLatestByRequester(userId).isPresent()) {
            throw new ClubRegistrationException.AlreadyApproved();
        }
        throw new ClubRegistrationException.NotFound();
    }

    @Override
    @Transactional
    public void cancelOpenOnWithdrawal(Long userId) {
        lockOpenRegistrationClub(userId).ifPresent(openClub -> cancelLocked(openClub, userId));
    }

    private MyClubRegistrationDetail toDetail(ClubRegistration registration, Club club) {
        boolean purged = registration.getPiiPurgedAt() != null;
        // '불러오지 못함' 판정은 총동연 신청 자료와 같은 리더 판정을 쓴다 — 그때는 명단·지도교수를 모두 내리지 않는다.
        ClubRegistrationDetails readDetails = clubRegistrationDetailsReader.read(registration);
        boolean detailsUnavailable = ClubRegistrationDetailsReader.isUnavailable(registration, readDetails);
        ClubRegistrationDetails details = detailsUnavailable ? null : readDetails;
        return new MyClubRegistrationDetail(toSummary(registration, club), club.getCategory(), club.getDivision(),
                club.getCollege(), club.getDepartment(), club.getTagline(), club.getDescription(), club.getLogoUrl(),
                registration.getMemberCount(), registration.getMinMembersRequired(),
                details == null || !registration.isCentralClub() ? null : details.members(),
                details == null ? null : details.advisor(),
                detailsUnavailable, purged,
                registration.isAdvisorConsentConfirmed(), registration.getBylawsText(),
                registration.isBylawsCoversMembership(), registration.isBylawsCoversOfficers(),
                registration.isBylawsCoversFinance());
    }

    private MyClubRegistrationSummary toSummary(ClubRegistration registration, Club club) {
        return new MyClubRegistrationSummary(registration.getId(), club.getId(), club.getName(),
                registration.isCentralClub(), club.getStatus(), club.getRejectionReason(),
                registration.getCreatedAt(), registration.getReviewedAt());
    }

    /**
     * 열린 신청 찾기 규칙(스펙 §4) — 호출자가 users 행을 먼저 잠근다. 후보 동아리 id 를 투영으로만 찾고(Club 엔티티를 먼저
     * 읽지 않는다), 그 동아리를 잠근 뒤 상태를 다시 본다. 잠금이 비었거나(그새 총동연이 폐쇄) 잠근 뒤 승인 대기·반려가 아니면
     * (그새 승인) 열린 신청이 없다.
     */
    private Optional<Club> lockOpenRegistrationClub(Long requesterId) {
        return clubRegistrationRepository.findOpenClubIdByRequester(requesterId)
                .flatMap(clubRepository::findByIdForUpdate)
                .filter(lockedClub -> lockedClub.getStatus() == ClubStatus.PENDING_APPROVAL
                        || lockedClub.getStatus() == ClubStatus.REJECTED);
    }

    /** 잠근 열린 신청을 취소한다(스펙 §7-3). 이 뒤에는 영속성 컨텍스트가 비어 있으니 쓸 엔티티는 다시 읽는다. */
    private void cancelLocked(Club lockedClub, Long requesterId) {
        ClubRegistration registration = clubRegistrationRepository.findByClubIdForUpdate(lockedClub.getId())
                .orElseThrow(ClubRegistrationException.NotFound::new);
        // 연쇄 정리가 끝에서 flush·clear 하므로 취소 시각을 먼저 기록해 그 flush 로 함께 저장한다.
        registration.markCancelled(TimeMapper.systemNow(clock));
        clubClosureService.cancelRegistration(lockedClub.getId(), requesterId);
    }

    /**
     * 학생 경로의 로고는 본인이 올린 두잉 스토리지의 동아리 로고만 받는다(스펙 §6-3). activateOwnedBy 는 외부·빈 URL 을 조용히
     * 건너뛰고 목적을 보지 않으므로 목적 검사(isUploadFor)가 먼저다 — 비공개 federation/inquiry/ 첨부를 로고로 공개하는 길을 막는다.
     * 반려 건의 로고와 같으면 업로더를 보지 않는다 — 심사 중 총동연이 바꾼 로고가 다시 신청 화면에 그대로 채워진다.
     */
    private void activateLogo(Long requesterId, String logoUrl, String rejectedLogoUrl) {
        if (logoUrl == null) {
            return;
        }
        if (!uploadedObjectService.isUploadFor(FilePurpose.LOGO, logoUrl)) {
            throw new ClubRegistrationException.InvalidLogo();
        }
        if (logoUrl.equals(rejectedLogoUrl)) {
            uploadedObjectService.activate(logoUrl);
        } else {
            uploadedObjectService.activateOwnedBy(requesterId, logoUrl);
        }
    }

    private String encryptDetails(ClubRegistrationDetails details, Long clubId) {
        if (details == null) {
            return null;
        }
        try {
            return clubRegistrationCipher.encrypt(objectMapper.writeValueAsString(details), clubId);
        } catch (JsonProcessingException serializationFailure) {
            throw new IllegalStateException("동아리 등록 신청 자료를 직렬화하지 못했습니다.", serializationFailure);
        }
    }
}
