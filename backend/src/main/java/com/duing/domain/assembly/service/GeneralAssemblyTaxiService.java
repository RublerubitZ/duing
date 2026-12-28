package com.duing.domain.assembly.service;

import com.duing.domain.assembly.entity.AssemblySponsorIntent;
import com.duing.domain.assembly.entity.AssemblyTaxiParticipant;
import com.duing.domain.assembly.entity.AssemblyTaxiPot;
import com.duing.domain.assembly.entity.AssemblyTaxiPotStatus;
import com.duing.domain.assembly.entity.AssemblyVerification;
import com.duing.domain.assembly.exception.AssemblyException;
import com.duing.domain.assembly.repository.AssemblySponsorIntentRepository;
import com.duing.domain.assembly.repository.AssemblyTaxiParticipantRepository;
import com.duing.domain.assembly.repository.AssemblyTaxiPotRepository;
import com.duing.domain.assembly.service.dto.command.CreateTaxiPotCommand;
import com.duing.domain.assembly.service.dto.command.SponsorTaxiPotCommand;
import com.duing.domain.assembly.service.dto.query.AdminTaxiPotMemberQuery;
import com.duing.domain.assembly.service.dto.query.AdminTaxiPotQuery;
import com.duing.domain.assembly.service.dto.query.IssuedSponsorshipQuery;
import com.duing.domain.assembly.service.dto.query.MyTaxiPotQuery;
import com.duing.domain.assembly.service.dto.query.SponsorIntentQuery;
import com.duing.domain.assembly.service.dto.query.TaxiPotQuery;
import com.duing.global.auth.RefreshTokenGenerator;
import com.duing.global.exception.PostgresConstraintViolations;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.LocalDateTime;
import java.util.Collection;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.stream.Collectors;
import lombok.RequiredArgsConstructor;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.PageRequest;
import org.springframework.data.domain.Sort;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * 정원과 '방향마다 글 하나'의 최종 보장은 DB 다 — 택시팟 행 잠금으로 후원·취소를 한 줄로 세우고, 같은 인증으로 동시에 올린 글은
 * 부분 유니크({@code uk_assembly_taxi_active_member})가 막는다. 졸업생이 후원하는 글 수는 제한하지 않는다.
 */
@Service
@RequiredArgsConstructor
@Transactional(readOnly = true)
public class GeneralAssemblyTaxiService implements AssemblyTaxiService {

    private static final int LIST_LIMIT = 200;
    // 연·월을 잘못 고른 입력만 거른다.
    private static final Duration MAX_RIDE_AGE = Duration.ofDays(7);
    // 화면을 닫고 떠난 사람이 계속 세어지지 않게 하루만 센다.
    private static final Duration INTENT_LIFETIME = Duration.ofDays(1);
    private static final String ACTIVE_MEMBER_CONSTRAINT = "uk_assembly_taxi_active_member";
    private static final String CREATOR = "CREATOR";
    private static final String SPONSOR = "SPONSOR";

    private final AssemblyTaxiPotRepository potRepository;
    private final AssemblyTaxiParticipantRepository participantRepository;
    private final AssemblySponsorIntentRepository intentRepository;
    private final AssemblyVerificationService verificationService;
    private final AssemblyRateLimiter rateLimiter;
    private final RefreshTokenGenerator tokenGenerator;
    private final Clock seoulClock;

    @Override
    public List<TaxiPotQuery> list(boolean latestFirst) {
        // OPEN 이 MATCHED 보다 앞에 온다 — 매칭된 글이 목록 상한을 채워 기다리는 글을 밀어내지 않게.
        Sort order = Sort.by("status").descending()
                .and(latestFirst ? Sort.by("id").descending() : Sort.by("id").ascending());
        return potRepository.findByStatusIn(
                        List.of(AssemblyTaxiPotStatus.OPEN, AssemblyTaxiPotStatus.MATCHED), PageRequest.of(0, LIST_LIMIT, order)).stream()
                .map(TaxiPotQuery::from)
                .toList();
    }

    @Override
    public List<MyTaxiPotQuery> getMine(Collection<String> tokens) {
        List<Long> verificationIds = approvedIds(tokens);
        return verificationIds.isEmpty() ? List.of()
                : participantRepository.findByVerificationIdInAndActiveTrueOrderById(verificationIds).stream()
                        .flatMap(participant -> findPot(participant).stream())
                        .map(pot -> MyTaxiPotQuery.of(pot, CREATOR,
                                participantRepository.findActiveSponsorName(pot.getId()).orElse(null)))
                        .toList();
    }

    @Override
    @Transactional
    public Long create(String token, CreateTaxiPotCommand command) {
        AssemblyVerification member = verificationService.findApproved(token == null ? List.of() : List.of(token)).stream()
                .findFirst().orElseThrow(AssemblyException.VerificationRequiredException::new);
        LocalDateTime now = LocalDateTime.now(seoulClock);
        rateLimiter.recordTaxiWrite(member.getId(), now);
        if (command.departAt().isAfter(now) || command.departAt().isBefore(now.minus(MAX_RIDE_AGE))) {
            throw new AssemblyException.InvalidDepartureException();
        }
        AssemblyTaxiPot pot = potRepository.save(AssemblyTaxiPot.create(command, member, Instant.now(seoulClock)));
        try {
            participantRepository.saveAndFlush(
                    AssemblyTaxiParticipant.creator(pot.getId(), member.getId(), Instant.now(seoulClock)));
        } catch (DataIntegrityViolationException violation) {
            if (PostgresConstraintViolations.isUniqueViolationOf(violation, ACTIVE_MEMBER_CONSTRAINT)) {
                throw new AssemblyException.AlreadyInTaxiPotException();
            }
            throw violation;
        }
        return pot.getId();
    }

    @Override
    @Transactional
    public void cancel(Collection<String> tokens, Long potId) {
        List<Long> verificationIds = approvedIds(tokens);
        if (verificationIds.isEmpty()) {
            throw new AssemblyException.VerificationRequiredException();
        }
        AssemblyTaxiPot pot = lock(potId);
        if (!participantRepository.existsByPotIdAndVerificationIdInAndActiveTrue(potId, verificationIds)) {
            throw new AssemblyException.TaxiPotNotFoundException();
        }
        pot.cancel();
        participantRepository.deactivateAll(potId);
    }

    @Override
    @Transactional
    public IssuedSponsorshipQuery sponsor(Long potId, SponsorTaxiPotCommand command) {
        LocalDateTime now = LocalDateTime.now(seoulClock);
        rateLimiter.recordSponsorTry(command.clientIp(), command.contact(), now);
        AssemblyTaxiPot pot = lock(potId);
        pot.match();
        // 이 브라우저의 앞선 후원과 같은 토큰을 쓴다 — 쿠키 하나로 후원한 글을 모두 본다. 우리가 발급하지 않은 값은 쓰지 않는다.
        String token = isIssuedSponsorToken(command.currentToken()) ? command.currentToken() : tokenGenerator.generate();
        participantRepository.save(AssemblyTaxiParticipant.sponsor(
                potId, command.name(), command.contact(), tokenGenerator.hash(token), Instant.now(seoulClock)));
        rateLimiter.recordSponsorMatch(command.clientIp(), command.contact(), now);
        return new IssuedSponsorshipQuery(token, MyTaxiPotQuery.of(pot, SPONSOR, command.name()));
    }

    @Override
    public List<MyTaxiPotQuery> getSponsored(String sponsorToken) {
        return sponsorToken == null || sponsorToken.isBlank() ? List.of()
                : participantRepository.findBySponsorTokenHashAndActiveTrueOrderByIdDesc(tokenGenerator.hash(sponsorToken))
                        .stream()
                        .flatMap(sponsorship -> findPot(sponsorship)
                                .map(pot -> MyTaxiPotQuery.of(pot, SPONSOR, sponsorship.getSponsorName())).stream())
                        .toList();
    }

    @Override
    @Transactional
    public void withdrawSponsorship(String sponsorToken, Long potId) {
        AssemblyTaxiPot pot = lock(potId);
        AssemblyTaxiParticipant sponsorship = Optional.ofNullable(sponsorToken).map(tokenGenerator::hash)
                .flatMap(hash -> participantRepository.findByPotIdAndSponsorTokenHashAndActiveTrue(potId, hash))
                .orElseThrow(AssemblyException.TaxiPotNotFoundException::new);
        pot.reopen();
        participantRepository.deactivate(sponsorship.getId());
    }

    @Override
    public SponsorIntentQuery getSponsorIntent(String intentToken) {
        return new SponsorIntentQuery(intentRepository.countByCreatedAtAfter(intentCutoff()), hasIntent(intentToken));
    }

    @Override
    @Transactional
    public String declareSponsorIntent(String intentToken, String clientIp) {
        if (hasIntent(intentToken)) {
            return intentToken;
        }
        rateLimiter.recordSponsorIntent(clientIp, LocalDateTime.now(seoulClock));
        String token = tokenGenerator.generate();
        intentRepository.save(AssemblySponsorIntent.create(tokenGenerator.hash(token), Instant.now(seoulClock)));
        return token;
    }

    @Override
    @Transactional
    public void withdrawSponsorIntent(String intentToken) {
        if (intentToken != null && !intentToken.isBlank()) {
            intentRepository.withdraw(tokenGenerator.hash(intentToken));
        }
    }

    @Override
    public Page<AdminTaxiPotQuery> listForAdmin(AssemblyTaxiPotStatus status, int page, int size) {
        PageRequest pageRequest = PageRequest.of(page, size, Sort.by("id").descending());
        Page<AssemblyTaxiPot> pots = status == null
                ? potRepository.findAll(pageRequest) : potRepository.findByStatus(status, pageRequest);
        List<Long> potIds = pots.map(AssemblyTaxiPot::getId).getContent();
        Map<Long, List<AdminTaxiPotMemberQuery>> membersByPotId = potIds.isEmpty()
                ? Map.of()
                : participantRepository.findMembers(potIds).stream()
                        .collect(Collectors.groupingBy(AdminTaxiPotMemberQuery::potId));
        return pots.map(pot -> AdminTaxiPotQuery.of(pot, membersByPotId.getOrDefault(pot.getId(), List.of())));
    }

    @Override
    @Transactional
    public void close(Long potId, String reason) {
        lock(potId).close(reason);
        participantRepository.deactivateAll(potId);
    }

    private List<Long> approvedIds(Collection<String> tokens) {
        return verificationService.findApproved(tokens).stream().map(AssemblyVerification::getId).toList();
    }

    private AssemblyTaxiPot lock(Long potId) {
        return potRepository.findByIdForUpdate(potId).orElseThrow(AssemblyException.TaxiPotNotFoundException::new);
    }

    private boolean isIssuedSponsorToken(String sponsorToken) {
        return sponsorToken != null && !sponsorToken.isBlank()
                && participantRepository.existsBySponsorTokenHash(tokenGenerator.hash(sponsorToken));
    }

    private boolean hasIntent(String intentToken) {
        return intentToken != null && !intentToken.isBlank()
                && intentRepository.existsByTokenHashAndCreatedAtAfter(tokenGenerator.hash(intentToken), intentCutoff());
    }

    private Instant intentCutoff() {
        return Instant.now(seoulClock).minus(INTENT_LIFETIME);
    }

    private Optional<AssemblyTaxiPot> findPot(AssemblyTaxiParticipant participant) {
        return potRepository.findById(participant.getPotId());
    }
}
