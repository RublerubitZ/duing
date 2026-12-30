package com.duing.domain.assembly.service;

import com.duing.domain.assembly.entity.AssemblyDonation;
import com.duing.domain.assembly.entity.AssemblyDonationStatus;
import com.duing.domain.assembly.entity.AssemblyInfo;
import com.duing.domain.assembly.entity.AssemblyPost;
import com.duing.domain.assembly.entity.AssemblyPostType;
import com.duing.domain.assembly.entity.AssemblyPrepaid;
import com.duing.domain.assembly.entity.AssemblyQuorumHistory;
import com.duing.domain.assembly.exception.AssemblyException;
import com.duing.domain.assembly.repository.AssemblyDonationRepository;
import com.duing.domain.assembly.repository.AssemblyInfoRepository;
import com.duing.domain.assembly.repository.AssemblyPostRepository;
import com.duing.domain.assembly.repository.AssemblyPrepaidRepository;
import com.duing.domain.assembly.repository.AssemblyQuorumHistoryRepository;
import com.duing.domain.assembly.service.dto.command.SaveAssemblyDonationCommand;
import com.duing.domain.assembly.service.dto.command.SaveAssemblyPrepaidCommand;
import com.duing.domain.assembly.service.dto.command.UpdateAssemblyInfoCommand;
import com.duing.domain.assembly.service.dto.command.UpdateAssemblyQuorumCommand;
import com.duing.domain.assembly.service.dto.command.UpdateAssemblySponsorshipCommand;
import com.duing.domain.assembly.service.dto.query.AdminAssemblyQuery;
import com.duing.domain.assembly.service.dto.query.AssemblyDonationQuery;
import com.duing.domain.assembly.service.dto.query.AssemblyInfoQuery;
import com.duing.domain.assembly.service.dto.query.AssemblyOverviewQuery;
import com.duing.domain.assembly.service.dto.query.AssemblyPostQuery;
import com.duing.domain.assembly.service.dto.query.AssemblyPrepaidQuery;
import com.duing.domain.assembly.service.dto.query.AssemblyQuorumQuery;
import com.duing.domain.assembly.service.dto.query.AssemblySponsorshipQuery;
import com.github.benmanes.caffeine.cache.Caffeine;
import com.github.benmanes.caffeine.cache.LoadingCache;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.util.Comparator;
import java.util.List;
import java.util.function.Predicate;
import lombok.RequiredArgsConstructor;
import org.springframework.data.domain.Limit;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.support.TransactionSynchronization;
import org.springframework.transaction.support.TransactionSynchronizationManager;

@Service
@RequiredArgsConstructor
public class GeneralAssemblyContentService implements AssemblyContentService {

    private static final int QUORUM_HISTORY_LIMIT = 50;
    private static final String PUBLIC_KEY = "public";

    private final AssemblyInfoRepository infoRepository;
    private final AssemblyQuorumHistoryRepository quorumHistoryRepository;
    private final AssemblyPrepaidRepository prepaidRepository;
    private final AssemblyPostRepository postRepository;
    private final AssemblyDonationRepository donationRepository;
    private final Clock seoulClock;

    // 총회장에서 수백 명이 함께 새로고침해도 DB 는 5초에 한 번만 읽는다. 관리자가 저장하면 바로 비운다.
    // 공용 60초 캐시(PublicApiCacheConfig)는 정족수에 너무 길어 따로 둔다.
    private final LoadingCache<String, AssemblyOverviewQuery> publicCache = Caffeine.newBuilder()
            .expireAfterWrite(Duration.ofSeconds(5))
            .build(key -> loadOverview(true));

    // 캐시 적중 때 커넥션을 잡지 않도록 트랜잭션을 열지 않는다.
    @Override
    public AssemblyOverviewQuery getPublic() {
        return publicCache.get(PUBLIC_KEY);
    }

    @Override
    @Transactional(readOnly = true)
    public AdminAssemblyQuery getAdmin() {
        return new AdminAssemblyQuery(loadOverview(false), quorumHistoryRepository.findRecent(Limit.of(QUORUM_HISTORY_LIMIT)));
    }

    @Override
    @Transactional
    public void updateInfo(UpdateAssemblyInfoCommand command) {
        getOrCreateInfo().updateInfo(command);
        evictAfterCommit();
    }

    @Override
    @Transactional
    public void updateQuorum(UpdateAssemblyQuorumCommand command) {
        infoRepository.insertIfAbsent();
        int updated = infoRepository.updateQuorumIfUnchanged(
                command.current(), command.target(), command.expectedCurrent(), command.expectedTarget());
        if (updated == 0) {
            throw new AssemblyException.QuorumChangedException();
        }
        quorumHistoryRepository.save(AssemblyQuorumHistory.create(
                command.current(), command.target(), command.adminId(), now()));
        evictAfterCommit();
    }

    @Override
    @Transactional
    public void updateSponsorship(UpdateAssemblySponsorshipCommand command) {
        getOrCreateInfo().updateSponsorship(command, now());
        evictAfterCommit();
    }

    @Override
    @Transactional
    public Long createPrepaid(SaveAssemblyPrepaidCommand command) {
        evictAfterCommit();
        return prepaidRepository.save(AssemblyPrepaid.create(command, now())).getId();
    }

    @Override
    @Transactional
    public void updatePrepaid(Long prepaidId, SaveAssemblyPrepaidCommand command) {
        prepaidRepository.findById(prepaidId)
                .orElseThrow(AssemblyException.ContentNotFoundException::new)
                .update(command, now());
        evictAfterCommit();
    }

    @Override
    @Transactional
    public void deletePrepaid(Long prepaidId) {
        prepaidRepository.deleteById(prepaidId);
        evictAfterCommit();
    }

    @Override
    @Transactional
    public Long createPost(AssemblyPostType type, String title, String body, boolean visible) {
        evictAfterCommit();
        return postRepository.save(AssemblyPost.create(type, title, body, visible, now())).getId();
    }

    @Override
    @Transactional
    public void updatePost(Long postId, String title, String body, boolean visible) {
        postRepository.findById(postId)
                .orElseThrow(AssemblyException.ContentNotFoundException::new)
                .update(title, body, visible, now());
        evictAfterCommit();
    }

    @Override
    @Transactional
    public void deletePost(Long postId) {
        postRepository.deleteById(postId);
        evictAfterCommit();
    }

    @Override
    @Transactional
    public Long createDonation(SaveAssemblyDonationCommand command) {
        evictAfterCommit();
        return donationRepository.save(AssemblyDonation.create(command, now())).getId();
    }

    @Override
    @Transactional
    public void updateDonation(Long donationId, SaveAssemblyDonationCommand command) {
        findDonation(donationId).update(command, now());
        evictAfterCommit();
    }

    @Override
    @Transactional
    public void changeDonationStatus(Long donationId, AssemblyDonationStatus status) {
        findDonation(donationId).changeStatus(status, now());
        evictAfterCommit();
    }

    @Override
    @Transactional
    public void deleteDonation(Long donationId) {
        donationRepository.deleteById(donationId);
        evictAfterCommit();
    }

    private AssemblyDonation findDonation(Long donationId) {
        return donationRepository.findById(donationId).orElseThrow(AssemblyException.ContentNotFoundException::new);
    }

    private AssemblyInfo getOrCreateInfo() {
        infoRepository.insertIfAbsent();
        return infoRepository.findById(AssemblyInfo.SINGLETON_ID).orElseThrow();
    }

    private AssemblyOverviewQuery loadOverview(boolean visibleOnly) {
        AssemblyInfo info = infoRepository.findById(AssemblyInfo.SINGLETON_ID).orElseGet(AssemblyInfo::empty);
        List<AssemblyPrepaidQuery> prepaids = prepaidRepository.findAllByOrderByIdAsc().stream()
                .filter(prepaid -> !visibleOnly || prepaid.isVisible())
                .map(AssemblyPrepaidQuery::from)
                .toList();
        List<AssemblyPost> posts = postRepository.findAllByOrderByIdAsc().stream()
                .filter(post -> !visibleOnly || post.isVisible())
                .toList();
        Predicate<AssemblyPost> isNotice = post -> post.getType() == AssemblyPostType.NOTICE;
        List<AssemblyPostQuery> notices = posts.stream().filter(isNotice)
                .sorted(Comparator.comparing(AssemblyPost::getId).reversed())
                .map(AssemblyPostQuery::from)
                .toList();
        List<AssemblyPostQuery> faqs = posts.stream().filter(isNotice.negate()).map(AssemblyPostQuery::from).toList();
        List<AssemblyDonationQuery> donations = donationRepository.findAllByOrderByIdAsc().stream()
                .filter(donation -> !visibleOnly || donation.isVisible())
                .map(visibleOnly ? AssemblyDonationQuery::forPublic : AssemblyDonationQuery::forAdmin)
                .toList();
        return new AssemblyOverviewQuery(AssemblyInfoQuery.from(info), AssemblyQuorumQuery.from(info),
                AssemblySponsorshipQuery.from(info), prepaids, notices, faqs, donations);
    }

    private void evictAfterCommit() {
        TransactionSynchronizationManager.registerSynchronization(new TransactionSynchronization() {
            @Override
            public void afterCommit() {
                publicCache.invalidateAll();
            }
        });
    }

    private Instant now() {
        return Instant.now(seoulClock);
    }
}
