package com.duing.domain.assembly.service;

import com.duing.domain.assembly.entity.AssemblyTaxiParticipant;
import com.duing.domain.assembly.entity.AssemblyTaxiPot;
import com.duing.domain.assembly.entity.AssemblyTaxiPotStatus;
import com.duing.domain.assembly.entity.AssemblyVerification;
import com.duing.domain.assembly.exception.AssemblyException;
import com.duing.domain.assembly.repository.AssemblyTaxiParticipantRepository;
import com.duing.domain.assembly.repository.AssemblyTaxiPotRepository;
import com.duing.domain.assembly.service.dto.command.CreateTaxiPotCommand;
import com.duing.domain.assembly.service.dto.command.SponsorTaxiPotCommand;
import com.duing.domain.assembly.service.dto.query.AdminTaxiPotMemberQuery;
import com.duing.domain.assembly.service.dto.query.AdminTaxiPotQuery;
import com.duing.domain.assembly.service.dto.query.IssuedSponsorshipQuery;
import com.duing.domain.assembly.service.dto.query.MyTaxiPotQuery;
import com.duing.domain.assembly.service.dto.query.TaxiPotQuery;
import com.duing.global.auth.RefreshTokenGenerator;
import com.duing.global.exception.PostgresConstraintViolations;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.LocalDateTime;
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
 * 정원과 1인 1팟의 최종 보장은 DB 다 — 택시팟 행 잠금으로 후원·취소를 한 줄로 세우고, 서로 다른 택시팟을 동시에 잡는 같은 사람은
 * 부분 유니크({@code uk_assembly_taxi_active_member}·{@code uk_assembly_taxi_active_sponsor})가 막는다.
 */
@Service
@RequiredArgsConstructor
@Transactional(readOnly = true)
public class GeneralAssemblyTaxiService implements AssemblyTaxiService {

    private static final int LIST_LIMIT = 200;
    private static final Duration MAX_AHEAD = Duration.ofHours(48);
    // 출발 직후 서로를 찾는 동안에도 오픈채팅 링크를 볼 수 있게 한다.
    private static final Duration LINK_GRACE = Duration.ofHours(1);
    private static final String ACTIVE_MEMBER_CONSTRAINT = "uk_assembly_taxi_active_member";
    private static final String ACTIVE_SPONSOR_CONSTRAINT = "uk_assembly_taxi_active_sponsor";
    private static final String CREATOR = "CREATOR";
    private static final String SPONSOR = "SPONSOR";

    private final AssemblyTaxiPotRepository potRepository;
    private final AssemblyTaxiParticipantRepository participantRepository;
    private final AssemblyVerificationService verificationService;
    private final AssemblyRateLimiter rateLimiter;
    private final RefreshTokenGenerator tokenGenerator;
    private final Clock seoulClock;

    @Override
    public List<TaxiPotQuery> list(boolean latestFirst) {
        Sort order = latestFirst ? Sort.by("id").descending() : Sort.by("departAt", "id").ascending();
        return potRepository.findByStatusInAndDepartAtAfter(
                        List.of(AssemblyTaxiPotStatus.OPEN, AssemblyTaxiPotStatus.MATCHED),
                        LocalDateTime.now(seoulClock), PageRequest.of(0, LIST_LIMIT, order)).stream()
                .map(TaxiPotQuery::from)
                .toList();
    }

    @Override
    public MyTaxiPotQuery getMine(String token) {
        return verificationService.findApproved(token)
                .flatMap(member -> participantRepository.findByVerificationIdAndActiveTrue(member.getId()))
                .flatMap(this::findVisiblePot)
                .map(pot -> MyTaxiPotQuery.of(pot, CREATOR,
                        participantRepository.findActiveSponsorName(pot.getId()).orElse(null)))
                .orElse(null);
    }

    @Override
    @Transactional
    public Long create(String token, CreateTaxiPotCommand command) {
        AssemblyVerification member = requireApproved(token);
        LocalDateTime now = LocalDateTime.now(seoulClock);
        rateLimiter.recordTaxiWrite(member.getId(), now);
        if (!command.departAt().isAfter(now) || command.departAt().isAfter(now.plus(MAX_AHEAD))) {
            throw new AssemblyException.InvalidDepartureException();
        }
        participantRepository.releaseDeparted(member.getId(), now);
        AssemblyTaxiPot pot = potRepository.save(AssemblyTaxiPot.create(command, Instant.now(seoulClock)));
        takeSeat(AssemblyTaxiParticipant.creator(pot.getId(), member.getId(), Instant.now(seoulClock)));
        return pot.getId();
    }

    @Override
    @Transactional
    public void cancel(String token, Long potId) {
        AssemblyVerification member = requireApproved(token);
        AssemblyTaxiPot pot = lock(potId);
        participantRepository.findByPotIdAndVerificationIdAndActiveTrue(potId, member.getId())
                .orElseThrow(AssemblyException.TaxiPotNotFoundException::new);
        pot.cancel();
        participantRepository.deactivateAll(potId);
    }

    @Override
    @Transactional
    public IssuedSponsorshipQuery sponsor(Long potId, SponsorTaxiPotCommand command) {
        LocalDateTime now = LocalDateTime.now(seoulClock);
        rateLimiter.recordSponsorTry(command.clientIp(), command.contact(), now);
        AssemblyTaxiPot pot = lock(potId);
        participantRepository.releaseDepartedSponsor(command.contact(), now);
        if (findSponsorship(command.currentToken()).flatMap(this::findPot)
                .filter(current -> current.getDepartAt().isAfter(now)).isPresent()) {
            throw new AssemblyException.AlreadyInTaxiPotException();
        }
        pot.match(now);
        String token = tokenGenerator.generate();
        takeSeat(AssemblyTaxiParticipant.sponsor(
                potId, command.name(), command.contact(), tokenGenerator.hash(token), Instant.now(seoulClock)));
        rateLimiter.recordSponsorMatch(command.clientIp(), command.contact(), now);
        return new IssuedSponsorshipQuery(token, MyTaxiPotQuery.of(pot, SPONSOR, command.name()));
    }

    @Override
    public MyTaxiPotQuery getSponsored(String sponsorToken) {
        return findSponsorship(sponsorToken)
                .flatMap(sponsorship -> findVisiblePot(sponsorship)
                        .map(pot -> MyTaxiPotQuery.of(pot, SPONSOR, sponsorship.getSponsorName())))
                .orElse(null);
    }

    @Override
    @Transactional
    public void withdrawSponsorship(String sponsorToken, Long potId) {
        AssemblyTaxiPot pot = lock(potId);
        AssemblyTaxiParticipant sponsorship = findSponsorship(sponsorToken)
                .filter(found -> found.getPotId().equals(potId))
                .orElseThrow(AssemblyException.TaxiPotNotFoundException::new);
        if (!pot.getDepartAt().isAfter(LocalDateTime.now(seoulClock))) {
            throw new AssemblyException.TaxiPotDepartedException();
        }
        pot.reopen();
        participantRepository.deactivate(sponsorship.getId());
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

    private AssemblyVerification requireApproved(String token) {
        return verificationService.findApproved(token).orElseThrow(AssemblyException.VerificationRequiredException::new);
    }

    private AssemblyTaxiPot lock(Long potId) {
        return potRepository.findByIdForUpdate(potId).orElseThrow(AssemblyException.TaxiPotNotFoundException::new);
    }

    private Optional<AssemblyTaxiParticipant> findSponsorship(String sponsorToken) {
        return sponsorToken == null || sponsorToken.isBlank()
                ? Optional.empty()
                : participantRepository.findBySponsorTokenHashAndActiveTrue(tokenGenerator.hash(sponsorToken));
    }

    private Optional<AssemblyTaxiPot> findPot(AssemblyTaxiParticipant participant) {
        return potRepository.findById(participant.getPotId());
    }

    private Optional<AssemblyTaxiPot> findVisiblePot(AssemblyTaxiParticipant participant) {
        LocalDateTime visibleAfter = LocalDateTime.now(seoulClock).minus(LINK_GRACE);
        return findPot(participant).filter(pot -> pot.getDepartAt().isAfter(visibleAfter));
    }

    private void takeSeat(AssemblyTaxiParticipant participant) {
        try {
            participantRepository.saveAndFlush(participant);
        } catch (DataIntegrityViolationException violation) {
            if (PostgresConstraintViolations.isUniqueViolationOf(violation, ACTIVE_MEMBER_CONSTRAINT)
                    || PostgresConstraintViolations.isUniqueViolationOf(violation, ACTIVE_SPONSOR_CONSTRAINT)) {
                throw new AssemblyException.AlreadyInTaxiPotException();
            }
            throw violation;
        }
    }
}
