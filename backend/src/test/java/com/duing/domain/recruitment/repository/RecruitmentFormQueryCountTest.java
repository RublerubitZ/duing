package com.duing.domain.recruitment.repository;

import static org.assertj.core.api.Assertions.assertThat;

import com.duing.common.TestcontainersConfiguration;
import com.duing.common.fixture.UserFixture;
import com.duing.domain.application.entity.Application;
import com.duing.domain.application.entity.ApplicationStatus;
import com.duing.domain.application.repository.ApplicationRepository;
import com.duing.domain.club.entity.Club;
import com.duing.domain.club.entity.ClubCategory;
import com.duing.domain.club.entity.ClubStatus;
import com.duing.domain.club.repository.ClubRepository;
import com.duing.domain.recruitment.entity.Recruitment;
import com.duing.domain.recruitment.entity.RecruitmentClosedVia;
import com.duing.domain.recruitment.entity.RecruitmentForm;
import com.duing.domain.recruitment.entity.RecruitmentQuestion;
import com.duing.domain.user.entity.User;
import com.duing.domain.user.repository.UserRepository;
import jakarta.persistence.EntityManager;
import jakarta.persistence.EntityManagerFactory;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.List;
import java.util.concurrent.atomic.AtomicLong;
import java.util.function.Supplier;
import org.hibernate.SessionFactory;
import org.hibernate.stat.Statistics;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.context.annotation.Import;
import org.springframework.test.util.ReflectionTestUtils;
import org.springframework.transaction.annotation.Transactional;

/**
 * 모집을 엔티티로 여러 건 읽는 조회의 쿼리 수 회귀 테스트 — Recruitment.form 은 mappedBy @OneToOne 이라 LAZY 가 듣지 않아,
 * 함께 읽지 않으면 모집마다 양식 SELECT 가 하나씩 나간다. 양식이 없는 모집(외부 폼)도 행으로 남아야 한다.
 */
@Import(TestcontainersConfiguration.class)
@SpringBootTest
@Transactional
class RecruitmentFormQueryCountTest {

    @Autowired RecruitmentRepository recruitmentRepository;
    @Autowired ApplicationRepository applicationRepository;
    @Autowired ClubRepository clubRepository;
    @Autowired UserRepository userRepository;
    @Autowired EntityManagerFactory entityManagerFactory;
    @Autowired EntityManager entityManager;

    private final AtomicLong sequence = new AtomicLong(System.nanoTime());

    @Test
    @DisplayName("동아리의 모집 전체를 엔티티로 읽어도 양식을 모집마다 따로 읽지 않는다")
    void clubRecruitmentsLoadFormsTogether() {
        Club club = saveActiveClub();
        saveClosedRecruitments(club);

        assertSingleQuery(3, () -> recruitmentRepository.findByClubIdOrderByStatusOpenFirstAndStartDateDesc(club.getId()));
    }

    @Test
    @DisplayName("식별자로 모집을 여러 건 읽어도(가입 링크·신고 목록) 양식을 모집마다 따로 읽지 않는다")
    void recruitmentsByIdLoadFormsTogether() {
        List<Long> recruitmentIds = saveClosedRecruitments(saveActiveClub()).stream().map(Recruitment::getId).toList();

        assertSingleQuery(3, () -> recruitmentRepository.findAllById(recruitmentIds));
    }

    @Test
    @DisplayName("내 지원 목록은 지원한 모집 수만큼 양식을 따로 읽지 않는다")
    void myApplicationsLoadFormsTogether() {
        User applicant = userRepository.save(UserFixture.unique());
        applyToAll(applicant, saveClosedRecruitments(saveActiveClub()));

        assertSingleQuery(3, () -> applicationRepository.findByUserIdAndStatusInOrderByCreatedAtDesc(
                applicant.getId(), ApplicationStatus.activeSet()));
    }

    @Test
    @DisplayName("동아리 폐쇄의 지원서 조회는 모집마다 양식을 따로 읽지 않는다")
    void closureApplicationsLoadFormsTogether() {
        List<Recruitment> recruitments = saveClosedRecruitments(saveActiveClub());
        applyToAll(userRepository.save(UserFixture.unique()), recruitments);
        List<Long> recruitmentIds = recruitments.stream().map(Recruitment::getId).toList();

        assertSingleQuery(3, () -> applicationRepository.findByRecruitmentIdInAndStatusIn(
                recruitmentIds, ApplicationStatus.activeSet()));
    }

    @Test
    @DisplayName("운영 중단 정리의 지원서 조회는 모집마다 양식을 따로 읽지 않는다")
    void deactivationApplicationsLoadFormsTogether() {
        Club club = saveActiveClub();
        applyToAll(userRepository.save(UserFixture.unique()), saveClosedRecruitments(club));

        assertSingleQuery(3, () -> applicationRepository.findByClubIdAndStatusIn(
                club.getId(), ApplicationStatus.activeSet()));
    }

    /** 시드가 영속성 컨텍스트에 남아 추가 조회를 숨기지 않게 비우고 센다. */
    private void assertSingleQuery(int expectedRows, Supplier<List<?>> query) {
        entityManager.flush();
        entityManager.clear();
        Statistics statistics = entityManagerFactory.unwrap(SessionFactory.class).getStatistics();
        statistics.setStatisticsEnabled(true);
        long statementsBefore = statistics.getPrepareStatementCount();

        assertThat(query.get()).hasSize(expectedRows);

        assertThat(statistics.getPrepareStatementCount() - statementsBefore).isEqualTo(1);
    }

    /** 양식이 있는 모집 둘과 없는 모집(외부 폼과 같은 모양) 하나 — OPEN 은 동아리당 한 건이라 닫아 둔다. */
    private List<Recruitment> saveClosedRecruitments(Club club) {
        return List.of(saveClosedRecruitment(club, true), saveClosedRecruitment(club, true), saveClosedRecruitment(club, false));
    }

    private Recruitment saveClosedRecruitment(Club club, boolean hasForm) {
        LocalDate today = LocalDate.now();
        Recruitment recruitment = Recruitment.create(
                club, "모집-" + sequence.incrementAndGet(), "내용", today.minusDays(7), today.plusDays(7), 10);
        if (hasForm) {
            recruitment.attachForm(RecruitmentForm.create(recruitment, List.of(RecruitmentQuestion.createText("지원 동기"))));
        }
        recruitment.close(LocalDateTime.now(), RecruitmentClosedVia.AUTO, null);
        return recruitmentRepository.saveAndFlush(recruitment);
    }

    private void applyToAll(User applicant, List<Recruitment> recruitments) {
        recruitments.forEach(recruitment ->
                applicationRepository.save(Application.submit(recruitment, applicant, List.of())));
    }

    private Club saveActiveClub() {
        Club club = Club.create("양식쿼리-" + sequence.incrementAndGet(), ClubCategory.ACADEMIC, "분과", "설명", null);
        ReflectionTestUtils.setField(club, "status", ClubStatus.ACTIVE);
        return clubRepository.save(club);
    }
}
