package com.duing.domain.assembly.service;

import com.duing.domain.assembly.entity.AssemblyPhotoKind;
import com.duing.domain.assembly.entity.AssemblyVerification;
import com.duing.domain.assembly.entity.AssemblyVerificationPhoto;
import com.duing.domain.assembly.entity.AssemblyVerificationStatus;
import com.duing.domain.assembly.exception.AssemblyException;
import com.duing.domain.assembly.repository.AssemblyTaxiParticipantRepository;
import com.duing.domain.assembly.repository.AssemblyVerificationPhotoRepository;
import com.duing.domain.assembly.repository.AssemblyVerificationRepository;
import com.duing.domain.assembly.service.dto.command.RequestAssemblyVerificationCommand;
import com.duing.domain.assembly.service.dto.query.AdminAssemblyVerificationQuery;
import com.duing.domain.assembly.service.dto.query.AssemblyPhotoQuery;
import com.duing.domain.assembly.service.dto.query.AssemblyVerificationQuery;
import com.duing.domain.assembly.service.dto.query.IssuedAssemblyVerificationQuery;
import com.duing.domain.user.entity.User;
import com.duing.domain.user.repository.UserRepository;
import com.duing.global.auth.RefreshTokenGenerator;
import com.duing.global.exception.PostgresConstraintViolations;
import com.duing.global.monitoring.event.AssemblyVerificationRequestedEvent;
import java.security.SecureRandom;
import java.time.Clock;
import java.time.Instant;
import java.time.LocalDateTime;
import java.util.Collection;
import java.util.HashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Objects;
import java.util.Optional;
import java.util.Set;
import java.util.stream.Collectors;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.PageRequest;
import org.springframework.data.domain.Sort;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Slf4j
@Service
@RequiredArgsConstructor
@Transactional(readOnly = true)
public class GeneralAssemblyVerificationService implements AssemblyVerificationService {

    // shortcut: 대기 중 사진이 최대 150MB 까지만 DB 에 쌓인다(1건 512KB 이하 3장). 관리자가 처리하면 바로 줄어든다. 더 필요하면 비공개 버킷으로.
    static final int MAX_PENDING = 100;

    private static final String APPROVED_STUDENT_CONSTRAINT = "uk_assembly_verification_approved_student";

    // 헷갈리는 글자(0·O·1·I·L·U)를 뺀 30자 × 12자리 ≈ 58비트.
    private static final String RECOVERY_ALPHABET = "23456789ABCDEFGHJKMNPQRSTVWXYZ";
    private static final int RECOVERY_LENGTH = 12;

    private final AssemblyVerificationRepository verificationRepository;
    private final AssemblyVerificationPhotoRepository photoRepository;
    private final AssemblyTaxiParticipantRepository participantRepository;
    private final AssemblyRateLimiter rateLimiter;
    private final RefreshTokenGenerator tokenGenerator;
    private final UserRepository userRepository;
    private final Clock seoulClock;
    private final ApplicationEventPublisher eventPublisher;
    private final SecureRandom secureRandom = new SecureRandom();

    @Override
    @Transactional
    public IssuedAssemblyVerificationQuery request(RequestAssemblyVerificationCommand command) {
        rateLimiter.recordApply(command.clientIp(), LocalDateTime.now(seoulClock));
        findByToken(command.currentToken())
                .filter(current -> current.getStatus() != AssemblyVerificationStatus.REJECTED)
                .ifPresent(current -> {
                    throw new AssemblyException.VerificationAlreadyRequestedException();
                });
        long pendingCount = verificationRepository.countByStatus(AssemblyVerificationStatus.PENDING);
        if (pendingCount >= MAX_PENDING) {
            log.warn("[학생총회] 재학생 인증 대기가 {}건을 넘어 새 신청을 받지 않습니다.", MAX_PENDING);
            throw new AssemblyException.VerificationQueueFullException();
        }
        String token = tokenGenerator.generate();
        String recoveryCode = generateRecoveryCode();
        AssemblyVerification verification = verificationRepository.save(AssemblyVerification.request(
                command.name(), command.studentId(), command.direction(), command.transport(),
                tokenGenerator.hash(token),
                tokenGenerator.hash(normalizeRecoveryCode(recoveryCode)), Instant.now(seoulClock)));
        photoRepository.saveAll(command.photos().stream()
                .map(photo -> AssemblyVerificationPhoto.create(
                        verification.getId(), photo.kind(), photo.contentType(), photo.content()))
                .toList());
        eventPublisher.publishEvent(new AssemblyVerificationRequestedEvent(verification.getId(), pendingCount + 1));
        return new IssuedAssemblyVerificationQuery(token, recoveryCode, AssemblyVerificationQuery.from(verification));
    }

    @Override
    public List<AssemblyVerificationQuery> getMine(Collection<String> tokens) {
        return findByTokens(tokens).stream().map(AssemblyVerificationQuery::from).toList();
    }

    @Override
    @Transactional
    public IssuedAssemblyVerificationQuery recover(String studentId, String recoveryCode, String clientIp) {
        rateLimiter.recordRecover(clientIp, studentId, LocalDateTime.now(seoulClock));
        AssemblyVerification verification = verificationRepository
                .findIdForRecovery(studentId, tokenGenerator.hash(normalizeRecoveryCode(recoveryCode)))
                .flatMap(verificationRepository::findByIdForUpdate)
                .orElseThrow(AssemblyException.RecoveryMismatchException::new);
        String token = tokenGenerator.generate();
        verification.rotateToken(tokenGenerator.hash(token));
        return new IssuedAssemblyVerificationQuery(token, null, AssemblyVerificationQuery.from(verification));
    }

    @Override
    @Transactional
    public void deleteMine(String token) {
        AssemblyVerification verification = findByToken(token)
                .orElseThrow(AssemblyException.VerificationNotFoundException::new);
        verificationRepository.lockForDelete(verification.getId());
        if (participantRepository.findByVerificationIdAndActiveTrue(verification.getId()).isPresent()) {
            throw new AssemblyException.VerificationInUseException();
        }
        verificationRepository.purgeById(verification.getId());
    }

    @Override
    public List<AssemblyVerification> findApproved(Collection<String> tokens) {
        return findByTokens(tokens).stream().filter(AssemblyVerification::isApproved).toList();
    }

    @Override
    public Page<AdminAssemblyVerificationQuery> list(AssemblyVerificationStatus status, int page, int size) {
        Sort order = status == AssemblyVerificationStatus.PENDING ? Sort.by("id").ascending() : Sort.by("id").descending();
        PageRequest pageRequest = PageRequest.of(page, size, order);
        Page<AssemblyVerification> verifications = status == null
                ? verificationRepository.findAll(pageRequest)
                : verificationRepository.findByStatus(status, pageRequest);
        List<Long> verificationIds = verifications.map(AssemblyVerification::getId).getContent();
        Set<Long> idsWithPhoto = verificationIds.isEmpty()
                ? Set.of() : new HashSet<>(photoRepository.findIdsWithPhoto(verificationIds));
        Map<Long, String> reviewerNames = userRepository.findAllById(verifications.stream()
                        .map(AssemblyVerification::getReviewedBy).filter(Objects::nonNull).distinct().toList()).stream()
                .collect(Collectors.toMap(User::getId, User::getName));
        return verifications.map(verification -> AdminAssemblyVerificationQuery.of(verification,
                idsWithPhoto.contains(verification.getId()),
                verification.getReviewedBy() == null ? null : reviewerNames.get(verification.getReviewedBy())));
    }

    @Override
    public AssemblyPhotoQuery getPhoto(Long verificationId, AssemblyPhotoKind kind, Long adminId) {
        AssemblyVerificationPhoto photo = photoRepository.findByVerificationIdAndKind(verificationId, kind)
                .orElseThrow(AssemblyException.PhotoNotFoundException::new);
        log.info("[학생총회] 인증 사진 열람 — adminId={}, verificationId={}, kind={}", adminId, verificationId, kind);
        return new AssemblyPhotoQuery(photo.getContentType(), photo.getContent());
    }

    @Override
    @Transactional
    public void approve(Long verificationId, Long adminId) {
        AssemblyVerification verification = lock(verificationId);
        verification.assertPending();
        Instant now = Instant.now(seoulClock);
        Optional<AssemblyVerification> alreadyApproved = verificationRepository.findByStudentIdAndDirectionAndStatus(
                verification.getStudentId(), verification.getDirection(), AssemblyVerificationStatus.APPROVED);
        if (alreadyApproved.isPresent()) {
            // token_hash 가 UNIQUE 라 새 신청 행을 먼저 지운 뒤 옮긴다. purgeById 가 영속성 컨텍스트를 비우므로 승인 행은 그 뒤에 읽는다.
            Long approvedId = alreadyApproved.get().getId();
            verificationRepository.purgeById(verificationId);
            lock(approvedId).takeOver(verification, adminId, now);
            return;
        }
        verification.approve(adminId, now);
        try {
            verificationRepository.flush();
        } catch (DataIntegrityViolationException violation) {
            // 같은 학번·방향의 다른 신청을 다른 관리자가 같은 순간 승인했다 — 다시 누르면 위의 이어받기로 처리된다.
            if (PostgresConstraintViolations.isUniqueViolationOf(violation, APPROVED_STUDENT_CONSTRAINT)) {
                throw new AssemblyException.ConcurrentApprovalException();
            }
            throw violation;
        }
        photoRepository.deletePhotos(verificationId);
    }

    @Override
    @Transactional
    public void reject(Long verificationId, Long adminId, String reason) {
        lock(verificationId).reject(adminId, reason, Instant.now(seoulClock));
        photoRepository.deletePhotos(verificationId);
    }

    private AssemblyVerification lock(Long verificationId) {
        return verificationRepository.findByIdForUpdate(verificationId)
                .orElseThrow(AssemblyException.VerificationNotFoundException::new);
    }

    private List<AssemblyVerification> findByTokens(Collection<String> tokens) {
        return tokens.isEmpty()
                ? List.of()
                : verificationRepository.findByTokenHashInOrderById(tokens.stream().map(tokenGenerator::hash).toList());
    }

    private Optional<AssemblyVerification> findByToken(String token) {
        return token == null || token.isBlank()
                ? Optional.empty() : verificationRepository.findByTokenHash(tokenGenerator.hash(token));
    }

    private String generateRecoveryCode() {
        StringBuilder code = new StringBuilder();
        for (int index = 0; index < RECOVERY_LENGTH; index++) {
            if (index > 0 && index % 4 == 0) {
                code.append('-');
            }
            code.append(RECOVERY_ALPHABET.charAt(secureRandom.nextInt(RECOVERY_ALPHABET.length())));
        }
        return code.toString();
    }

    private static String normalizeRecoveryCode(String recoveryCode) {
        return recoveryCode.replaceAll("[^0-9A-Za-z]", "").toUpperCase(Locale.ROOT);
    }
}
