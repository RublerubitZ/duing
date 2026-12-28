package com.duing.domain.assembly;

import static org.assertj.core.api.Assertions.assertThat;

import com.duing.common.IntegrationTestBase;
import com.duing.common.TestcontainersConfiguration;
import com.duing.domain.assembly.entity.AssemblyRideDirection;
import com.duing.domain.assembly.entity.AssemblyTransport;
import com.duing.domain.assembly.entity.AssemblyVerification;
import com.duing.domain.assembly.exception.AssemblyException;
import com.duing.domain.assembly.repository.AssemblyVerificationRepository;
import com.duing.domain.assembly.service.AssemblyContentService;
import com.duing.domain.assembly.service.AssemblyTaxiService;
import com.duing.domain.assembly.service.AssemblyVerificationService;
import com.duing.domain.assembly.service.dto.command.CreateTaxiPotCommand;
import com.duing.domain.assembly.service.dto.command.SponsorTaxiPotCommand;
import com.duing.domain.assembly.service.dto.command.UpdateAssemblyInfoCommand;
import com.duing.domain.assembly.service.dto.command.UpdateAssemblyQuorumCommand;
import com.duing.global.auth.RefreshTokenGenerator;
import java.time.Instant;
import java.time.LocalDateTime;
import java.time.ZoneId;
import java.util.ArrayList;
import java.util.List;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.TimeUnit;
import java.util.stream.IntStream;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.RepeatedTest;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.context.annotation.Import;
import org.springframework.jdbc.core.JdbcTemplate;

@Import(TestcontainersConfiguration.class)
@SpringBootTest
class AssemblyConcurrencyTest extends IntegrationTestBase {

    @Autowired AssemblyTaxiService taxiService;
    @Autowired AssemblyVerificationService verificationService;
    @Autowired AssemblyContentService contentService;
    @Autowired AssemblyVerificationRepository verificationRepository;
    @Autowired RefreshTokenGenerator tokenGenerator;
    @Autowired JdbcTemplate jdbcTemplate;

    @Test
    @DisplayName("한 택시팟에 졸업생 30명이 동시에 후원해도 한 명만 성공하고 참여자는 두 명이다")
    void onlyOneOfManyJoinersSucceeds() throws Exception {
        long potId = createPot(approvedMember(0));
        List<String> sponsors = IntStream.rangeClosed(1, 30).mapToObj(AssemblyConcurrencyTest::contact).toList();

        List<Throwable> failures = runConcurrently(sponsors.stream()
                .<Runnable>map(sponsor -> () -> sponsor(sponsor, potId)).toList());

        assertThat(failures).hasSize(29)
                .allMatch(AssemblyException.TaxiPotAlreadyMatchedException.class::isInstance);
        assertThat(activeMembers(potId)).isEqualTo(2);
        assertThat(status(potId)).isEqualTo("MATCHED");
    }

    @Test
    @DisplayName("한 졸업생이 여러 택시팟을 동시에 후원해도 하나에만 들어가고, 나머지 택시팟은 계속 모집 중이다")
    void sameMemberCannotJoinSeveralPotsAtOnce() throws Exception {
        List<Long> potIds = IntStream.range(0, 5).mapToObj(index -> createPot(approvedMember(index))).toList();
        String joiner = contact(100);

        List<Throwable> failures = runConcurrently(potIds.stream()
                .<Runnable>map(potId -> () -> sponsor(joiner, potId)).toList());

        assertThat(failures).hasSize(4).allMatch(AssemblyException.AlreadyInTaxiPotException.class::isInstance);
        assertThat(potIds.stream().map(this::status)).filteredOn("MATCHED"::equals).hasSize(1);
        assertThat(potIds.stream().map(this::activeMembers)).filteredOn(Integer.valueOf(1)::equals).hasSize(4);
    }

    @Test
    @DisplayName("같은 사람이 같은 후원 요청을 거듭 보내도 한 번만 매칭된다")
    void duplicateJoinRequestsCountOnce() throws Exception {
        long potId = createPot(approvedMember(0));
        String joiner = contact(1);

        List<Throwable> failures = runConcurrently(
                IntStream.range(0, 5).<Runnable>mapToObj(attempt -> () -> sponsor(joiner, potId)).toList());

        assertThat(failures).hasSize(4).allMatch(AssemblyException.TaxiPotAlreadyMatchedException.class::isInstance);
        assertThat(activeMembers(potId)).isEqualTo(2);
    }

    @Test
    @DisplayName("같은 사람이 택시팟 만들기를 동시에 여러 번 눌러도 하나만 만들어진다")
    void duplicateCreateRequestsMakeOnePot() throws Exception {
        String creator = approvedMember(0);

        List<Throwable> failures = runConcurrently(
                IntStream.range(0, 6).<Runnable>mapToObj(attempt -> () -> createPot(creator)).toList());

        assertThat(failures).hasSize(5).allMatch(AssemblyException.AlreadyInTaxiPotException.class::isInstance);
        assertThat(count("assembly_taxi_pot")).isEqualTo(1);
    }

    @RepeatedTest(5)
    @DisplayName("취소와 후원이 겹치면 어느 쪽이 먼저든 취소된 택시팟에 참여 중인 사람이 남지 않는다")
    void cancelAndJoinNeverLeaveMemberInCancelledPot() throws Exception {
        String creator = approvedMember(0);
        String joiner = contact(1);
        long potId = createPot(creator);

        List<Throwable> failures = runConcurrently(List.of(
                () -> taxiService.cancel(creator, potId), () -> sponsor(joiner, potId)));

        assertThat(failures).hasSizeLessThanOrEqualTo(1).allMatch(AssemblyException.TaxiPotClosedException.class::isInstance);
        assertThat(status(potId)).isEqualTo("CANCELLED");
        assertThat(activeMembers(potId)).isZero();
    }

    @RepeatedTest(5)
    @DisplayName("인증 삭제와 택시팟 올리기가 겹쳐도 올린 사람이 없는 택시팟은 남지 않는다")
    void deletingVerificationNeverLeavesPotWithoutCreator() throws Exception {
        String creator = approvedMember(0);

        runConcurrently(List.of(() -> verificationService.deleteMine(creator), () -> createPot(creator)));

        assertThat(count("assembly_taxi_participant")).isEqualTo(count("assembly_taxi_pot"));
    }

    @RepeatedTest(5)
    @DisplayName("한 졸업생이 후원을 취소하는 순간 다른 졸업생이 후원해도 상태와 참여자 수가 어긋나지 않는다")
    void withdrawAndSponsorStayConsistent() throws Exception {
        long potId = createPot(approvedMember(0));
        String token = sponsor(contact(1), potId);

        runConcurrently(List.of(() -> taxiService.withdrawSponsorship(token, potId), () -> sponsor(contact(2), potId)));

        assertThat(activeMembers(potId)).isEqualTo("MATCHED".equals(status(potId)) ? 2 : 1);
    }

    @Test
    @DisplayName("한 신청을 여러 관리자가 동시에 승인·거절해도 한 번만 처리된다")
    void verificationIsReviewedOnce() throws Exception {
        long verificationId = saveVerification(1, false);

        List<Throwable> failures = runConcurrently(IntStream.range(0, 8).<Runnable>mapToObj(index -> index % 2 == 0
                ? () -> verificationService.approve(verificationId, 1L)
                : () -> verificationService.reject(verificationId, 1L, "사유")).toList());

        assertThat(failures).hasSize(7).allMatch(AssemblyException.AlreadyReviewedException.class::isInstance);
    }

    @Test
    @DisplayName("같은 학번의 신청 두 건을 동시에 승인해도 승인된 인증은 하나다")
    void sameStudentHasSingleApprovedVerification() throws Exception {
        long first = saveVerification(1, false);
        long second = saveVerification(1, false);

        List<Throwable> failures = runConcurrently(List.of(
                () -> verificationService.approve(first, 1L), () -> verificationService.approve(second, 1L)));

        assertThat(failures).hasSizeLessThanOrEqualTo(1)
                .allMatch(AssemblyException.ConcurrentApprovalException.class::isInstance);
        assertThat(jdbcTemplate.queryForObject(
                "SELECT count(*) FROM assembly_verification WHERE status = 'APPROVED'", Integer.class)).isEqualTo(1);
    }

    @Test
    @DisplayName("관리자들이 같은 값을 보고 정족수를 동시에 고치면 한 명만 성공하고 이력도 한 줄이다")
    void concurrentQuorumUpdatesKeepOneWinner() throws Exception {
        List<Throwable> failures = runConcurrently(IntStream.rangeClosed(1, 10).<Runnable>mapToObj(value -> () ->
                contentService.updateQuorum(new UpdateAssemblyQuorumCommand(value, 100, 0, null, 1L))).toList());

        assertThat(failures).hasSize(9).allMatch(AssemblyException.QuorumChangedException.class::isInstance);
        assertThat(count("assembly_quorum_history")).isEqualTo(1);
    }

    @RepeatedTest(5)
    @DisplayName("안내 저장과 정족수 저장이 겹쳐도 서로의 값을 되돌리지 않는다")
    void infoUpdateDoesNotRevertQuorum() throws Exception {
        List<Throwable> failures = runConcurrently(List.of(
                () -> contentService.updateInfo(
                        new UpdateAssemblyInfoCommand("슬로건", null, null, null, null, null, List.of(), null)),
                () -> contentService.updateQuorum(new UpdateAssemblyQuorumCommand(77, 100, 0, null, 1L))));

        assertThat(failures).isEmpty();
        assertThat(contentService.getAdmin().overview().quorum().current()).isEqualTo(77);
        assertThat(contentService.getAdmin().overview().info().slogan()).isEqualTo("슬로건");
    }

    private List<Throwable> runConcurrently(List<Runnable> tasks) throws Exception {
        CountDownLatch start = new CountDownLatch(1);
        List<Throwable> failures = new ArrayList<>();
        try (ExecutorService executor = Executors.newFixedThreadPool(tasks.size())) {
            List<Future<Throwable>> results = tasks.stream().map(task -> executor.submit(() -> {
                start.await();
                try {
                    task.run();
                    return (Throwable) null;
                } catch (Throwable failure) {
                    return failure;
                }
            })).toList();
            start.countDown();
            for (Future<Throwable> result : results) {
                Throwable failure = result.get(20, TimeUnit.SECONDS);
                if (failure != null) {
                    failures.add(failure);
                }
            }
        }
        return failures;
    }

    private static String contact(int number) {
        return String.format("0101234%04d", number);
    }

    private String sponsor(String contact, long potId) {
        // IP 한도(시간당 30건)에 걸리지 않게 사람마다 다른 IP 로 보낸다.
        String clientIp = "10.0.0." + Integer.parseInt(contact.substring(7));
        return taxiService.sponsor(potId, new SponsorTaxiPotCommand("졸업생", contact, null, clientIp)).token();
    }

    private String approvedMember(int number) {
        saveVerification(number, true);
        return "token-" + number;
    }

    private long saveVerification(int number, boolean approved) {
        String token = approved ? "token-" + number : tokenGenerator.generate();
        Instant now = Instant.now();
        AssemblyVerification verification = AssemblyVerification.request(
                "학생", String.format("2026%04d", number), AssemblyRideDirection.TO_HOME, AssemblyTransport.TAXI, tokenGenerator.hash(token), "unused", now);
        if (approved) {
            verification.approve(1L, now);
        }
        return verificationRepository.save(verification).getId();
    }

    private Long createPot(String token) {
        return taxiService.create(token, new CreateTaxiPotCommand("정문", "역",
                LocalDateTime.now(ZoneId.of("Asia/Seoul")).minusHours(2), "https://open.kakao.com/o/a", null));
    }

    private String status(long potId) {
        return jdbcTemplate.queryForObject("SELECT status FROM assembly_taxi_pot WHERE id = ?", String.class, potId);
    }

    private int activeMembers(long potId) {
        return jdbcTemplate.queryForObject(
                "SELECT count(*) FROM assembly_taxi_participant WHERE pot_id = ? AND active", Integer.class, potId);
    }

    private int count(String table) {
        return jdbcTemplate.queryForObject("SELECT count(*) FROM " + table, Integer.class);
    }
}
