package com.duing.domain.clubregistration.service;

import com.duing.domain.club.service.ClubService;
import com.duing.domain.club.service.dto.command.CreateClubCommand;
import com.duing.domain.clubregistration.entity.ClubRegistration;
import com.duing.domain.clubregistration.event.ClubRegistrationSubmittedEvent;
import com.duing.domain.clubregistration.exception.ClubRegistrationException;
import com.duing.domain.clubregistration.repository.ClubRegistrationRepository;
import com.duing.domain.clubregistration.service.dto.ClubRegistrationDetails;
import com.duing.domain.clubregistration.service.dto.command.SubmitClubRegistrationCommand;
import com.duing.domain.user.entity.User;
import com.duing.domain.user.exception.UserException;
import com.duing.domain.user.repository.UserRepository;
import com.duing.global.crypto.ClubRegistrationCipher;
import com.duing.global.file.FilePurpose;
import com.duing.global.file.FileStorageService;
import com.duing.global.file.UploadedObjectService;
import com.duing.global.time.TimeMapper;
import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.time.Clock;
import lombok.RequiredArgsConstructor;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
@RequiredArgsConstructor
@Transactional(readOnly = true)
public class GeneralClubRegistrationService implements ClubRegistrationService {

    private static final String LOGO_KEY_PREFIX = FilePurpose.LOGO.directory() + "/";

    private final ClubRegistrationRepository clubRegistrationRepository;
    private final UserRepository userRepository;
    private final ClubService clubService;
    private final ClubRegistrationCipher clubRegistrationCipher;
    private final ObjectMapper objectMapper;
    private final FileStorageService fileStorageService;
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
        User requester = userRepository.findByIdForUpdate(requesterId)
                .orElseThrow(UserException.UserNotFoundException::new);
        // ③ 요건 — 회장 행 학번은 신청자 학번과 같아야 한다.
        ClubRegistrationRequirementPolicy.Validated validated =
                ClubRegistrationRequirementPolicy.validate(command, requester.getStudentId());
        // ④ 로고 — 본인이 올린 동아리 로고만
        String logoUrl = command.logoUrl() == null || command.logoUrl().isBlank() ? null : command.logoUrl().strip();
        activateOwnLogo(requesterId, logoUrl);
        // ⑤ 승인 대기 동아리 + 신청자 회장 등록(기존 Slack '동아리 생성' 알림도 여기서 나간다)
        Long clubId = clubService.create(new CreateClubCommand(validated.name(), command.category(),
                validated.division(), validated.description(), logoUrl, requesterId, command.centralClub(),
                validated.college(), validated.department(), validated.tagline()));
        // ⑥ 신청 자료 — 명단·지도교수는 암호문으로만 남긴다
        ClubRegistration registration = clubRegistrationRepository.save(ClubRegistration.submit(clubId, requesterId,
                command.centralClub(), validated.memberCount(), validated.minMembersRequired(),
                encryptDetails(validated.details(), clubId), validated.advisorConsentConfirmed(),
                validated.bylawsText(), command.bylawsCoversMembership(), command.bylawsCoversOfficers(),
                command.bylawsCoversFinance(), TimeMapper.systemNow(clock)));
        // ⑦ 접수 알림은 커밋 뒤 리스너가 보낸다 — 롤백되면 나가지 않는다.
        eventPublisher.publishEvent(new ClubRegistrationSubmittedEvent(registration.getId(), clubId, validated.name()));
        return clubId;
    }

    /**
     * 학생 경로의 로고는 본인이 올린 두잉 스토리지의 동아리 로고만 받는다(스펙 §6-3). activateOwnedBy 는 외부·빈 URL 을 조용히
     * 건너뛰고 목적을 보지 않으므로 접두사 검사가 먼저다 — 비공개 federation/inquiry/ 첨부를 로고로 공개하는 길을 막는다.
     */
    private void activateOwnLogo(Long requesterId, String logoUrl) {
        if (logoUrl == null) {
            return;
        }
        String storageKey = fileStorageService.toStorageKey(logoUrl);
        if (storageKey == null || !storageKey.startsWith(LOGO_KEY_PREFIX) || storageKey.contains("..")) {
            throw new ClubRegistrationException.InvalidLogo();
        }
        uploadedObjectService.activateOwnedBy(requesterId, logoUrl);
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
