package com.duing.domain.clubevent;

import com.duing.common.IntegrationTestBase;
import com.duing.common.TestcontainersConfiguration;
import com.duing.common.fixture.ClubFixture;
import com.duing.common.fixture.UserFixture;
import com.duing.domain.club.entity.Club;
import com.duing.domain.club.repository.ClubRepository;
import com.duing.domain.clubmember.entity.ClubMember;
import com.duing.domain.clubmember.entity.ClubMemberRole;
import com.duing.domain.clubmember.repository.ClubMemberRepository;
import com.duing.domain.user.entity.User;
import com.duing.domain.user.repository.UserRepository;
import com.duing.global.auth.JwtTokenProvider;
import com.duing.global.file.FilePurpose;
import com.duing.global.file.entity.UploadedObject;
import com.duing.global.file.entity.UploadedObjectStatus;
import com.duing.global.file.repository.UploadedObjectRepository;
import io.restassured.RestAssured;
import io.restassured.http.ContentType;
import java.time.Instant;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.ZoneId;
import java.util.HashMap;
import java.util.Map;
import java.util.concurrent.atomic.AtomicLong;
import org.junit.jupiter.api.BeforeEach;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.web.server.LocalServerPort;
import org.springframework.context.annotation.Import;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;

/** 공개 행사 테스트 공용 준비 — 운영 중 동아리 하나, 회장·부원·총동연 토큰, 올린 포스터. */
@Import(TestcontainersConfiguration.class)
@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT)
abstract class PublicClubEventTestBase extends IntegrationTestBase {

    protected static final String STUB_PREFIX = "/files/stub/";
    private static final ZoneId SEOUL = ZoneId.of("Asia/Seoul");

    @LocalServerPort int port;

    @Autowired protected UserRepository userRepository;
    @Autowired protected ClubRepository clubRepository;
    @Autowired protected ClubMemberRepository clubMemberRepository;
    @Autowired protected UploadedObjectRepository uploadedObjectRepository;
    @Autowired protected JwtTokenProvider jwtTokenProvider;
    @Autowired protected JdbcTemplate jdbcTemplate;

    private final AtomicLong sequence = new AtomicLong(System.nanoTime());

    protected Long clubId;
    protected Long adminId;
    protected String leaderToken;
    protected String memberToken;
    protected String adminToken;

    @BeforeEach
    void setUpClub() {
        RestAssured.port = port;
        Club club = clubRepository.save(ClubFixture.academic("공연동아리"));
        clubId = club.getId();
        User leader = userRepository.save(UserFixture.unique());
        User member = userRepository.save(UserFixture.unique());
        User admin = userRepository.save(UserFixture.admin());
        clubMemberRepository.save(ClubMember.asLeader(club, leader));
        clubMemberRepository.save(ClubMember.of(club, member, ClubMemberRole.MEMBER));
        setClubStatus("ACTIVE");
        adminId = admin.getId();
        leaderToken = tokenOf(leader);
        memberToken = tokenOf(member);
        adminToken = tokenOf(admin);
    }

    protected String tokenOf(User user) {
        return "Bearer " + jwtTokenProvider.createToken(user.getId(), user.getRole().name());
    }

    protected void setClubStatus(String status) {
        jdbcTemplate.update("UPDATE club SET status = ? WHERE id = ?", status, clubId);
    }

    /** 오늘(KST)에서 며칠 떨어진 날의 19시. 절대 날짜는 CI 시한폭탄이라 쓰지 않는다. */
    protected static LocalDateTime kstDay(int daysFromToday) {
        return LocalDate.now(SEOUL).plusDays(daysFromToday).atTime(19, 0);
    }

    protected String uploadPoster() {
        return upload(FilePurpose.GLOBAL_EVENT_COVER);
    }

    protected String upload(FilePurpose purpose) {
        String storageKey = purpose.directory() + "/" + sequence.incrementAndGet() + ".jpg";
        uploadedObjectRepository.save(UploadedObject.pending(storageKey, purpose, 1L, Instant.now()));
        return STUB_PREFIX + storageKey;
    }

    protected UploadedObjectStatus posterStatus(String posterUrl) {
        return uploadedObjectRepository.findByStorageKey(posterUrl.substring(STUB_PREFIX.length()))
                .orElseThrow().getStatus();
    }

    protected static Map<String, Object> publicEventBody(String title, LocalDateTime startAt,
                                                         LocalDateTime endAt, String posterUrl) {
        Map<String, Object> body = new HashMap<>();
        body.put("title", title);
        body.put("description", "누구나 오세요");
        body.put("startAt", startAt.toString());
        body.put("endAt", endAt.toString());
        body.put("location", "대강당");
        body.put("isPublic", true);
        body.put("posterImageUrl", posterUrl);
        return body;
    }

    protected Long createEvent(Map<String, Object> body) {
        return RestAssured.given()
                .header(HttpHeaders.AUTHORIZATION, leaderToken)
                .contentType(ContentType.JSON)
                .body(body)
                .when().post("/api/v1/clubs/" + clubId + "/events")
                .then().statusCode(HttpStatus.CREATED.value())
                .extract().jsonPath().getLong("data");
    }

    protected Long createPublicEvent(String title) {
        return createEvent(publicEventBody(title, kstDay(3), kstDay(3).plusHours(2), uploadPoster()));
    }
}
