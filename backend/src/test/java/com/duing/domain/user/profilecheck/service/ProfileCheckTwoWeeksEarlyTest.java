package com.duing.domain.user.profilecheck.service;

import static org.assertj.core.api.Assertions.assertThat;
import static org.hamcrest.Matchers.equalTo;

import com.duing.common.IntegrationTestBase;
import com.duing.common.MutableClockConfig;
import com.duing.common.TestcontainersConfiguration;
import com.duing.common.fixture.UserFixture;
import com.duing.domain.user.entity.Grade;
import com.duing.domain.user.entity.User;
import com.duing.domain.user.profilecheck.repository.ProfileCheckConfirmationRepository;
import com.duing.domain.user.profilecheck.repository.ProfileCheckSettingRepository;
import com.duing.domain.user.repository.UserRepository;
import com.duing.global.auth.JwtTokenProvider;
import io.restassured.RestAssured;
import io.restassured.http.ContentType;
import io.restassured.response.ValidatableResponse;
import java.sql.Timestamp;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.Map;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.web.server.LocalServerPort;
import org.springframework.context.annotation.Import;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;

/** 점검 학기는 2027학년도 1학기 시작(3/1) 14일 전인 2/15 에 바뀐다 — 그 경계를 날짜를 옮겨 가며 확인한다. */
@Import({TestcontainersConfiguration.class, MutableClockConfig.class})
@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT)
class ProfileCheckTwoWeeksEarlyTest extends IntegrationTestBase {

    private static final String PATH = "/api/v1/users/me/profile-check";
    private static final String ADMIN_PATH = "/api/v1/admin/profile-check";
    private static final LocalDate DAY_BEFORE_CHECK = LocalDate.of(2027, 2, 14);
    private static final LocalDate FIRST_CHECK_DAY = LocalDate.of(2027, 2, 15);

    @LocalServerPort
    private int port;

    @Autowired
    private MutableClockConfig mutableClock;

    @Autowired
    private UserRepository userRepository;

    @Autowired
    private ProfileCheckSettingRepository settingRepository;

    @Autowired
    private ProfileCheckConfirmationRepository confirmationRepository;

    @Autowired
    private JwtTokenProvider jwtTokenProvider;

    @Autowired
    private JdbcTemplate jdbcTemplate;

    private User admin;

    @BeforeEach
    void setUp() {
        RestAssured.port = port;
        mutableClock.setToday(DAY_BEFORE_CHECK);
        admin = userRepository.save(UserFixture.admin());
    }

    @Test
    @DisplayName("2/14 에는 전년도 2학기, 2/15 에는 새 1학기로 켜진다")
    void turnsOnForNewSemesterFromFebruaryFifteenth() {
        turnOn(2026, 2).statusCode(HttpStatus.NO_CONTENT.value());
        adminStatus()
                .body("data.enabled", equalTo(true))
                .body("data.semesterYear", equalTo(2026))
                .body("data.semesterTerm", equalTo(2))
                .body("data.currentSemesterYear", equalTo(2026))
                .body("data.currentSemesterTerm", equalTo(2));

        mutableClock.setToday(FIRST_CHECK_DAY);
        adminStatus()
                .body("data.enabled", equalTo(false))
                .body("data.currentSemesterYear", equalTo(2027))
                .body("data.currentSemesterTerm", equalTo(1));

        turnOn(2027, 1).statusCode(HttpStatus.NO_CONTENT.value());
        adminStatus()
                .body("data.enabled", equalTo(true))
                .body("data.semesterYear", equalTo(2027))
                .body("data.semesterTerm", equalTo(1));
    }

    @Test
    @DisplayName("2/14 화면의 학기로 2/15 에 켜면 409 PROFILE_CHECK_SEMESTER_CHANGED")
    void turningOnFromDayBeforeScreenIsRejected() {
        mutableClock.setToday(FIRST_CHECK_DAY);

        turnOn(2026, 2)
                .statusCode(HttpStatus.CONFLICT.value())
                .body("code", equalTo("PROFILE_CHECK_SEMESTER_CHANGED"));

        assertThat(settingRepository.count()).isZero();
    }

    @Test
    @DisplayName("지난 학기에 켜 둔 팝업은 2/15 에 멈춘다")
    void previousSemesterPopupStopsOnFebruaryFifteenth() {
        turnOn(2026, 2).statusCode(HttpStatus.NO_CONTENT.value());
        User sophomore = saveSophomore();
        status(sophomore).body("data.pending", equalTo(true));

        mutableClock.setToday(FIRST_CHECK_DAY);

        status(sophomore).body("data.pending", equalTo(false));
    }

    @Test
    @DisplayName("2/20 에 3학년으로 확인하면 3/1 에 다시 뜨지 않고 학년은 한 번만 오른다")
    void confirmingBeforeSemesterStartRaisesGradeOnce() {
        mutableClock.setToday(LocalDate.of(2027, 2, 20));
        turnOn(2027, 1).statusCode(HttpStatus.NO_CONTENT.value());
        User sophomore = saveSophomore();
        User unconfirmed = saveSophomore();
        status(sophomore)
                .body("data.pending", equalTo(true))
                .body("data.suggestedGrade", equalTo("JUNIOR"));
        confirmAsJunior(sophomore).statusCode(HttpStatus.NO_CONTENT.value());

        mutableClock.setToday(LocalDate.of(2027, 3, 1));

        // 팝업 자체는 3/1 에도 켜져 있다 — 확인한 사람에게만 뜨지 않는다.
        status(unconfirmed).body("data.pending", equalTo(true));
        status(sophomore).body("data.pending", equalTo(false));
        confirmAsJunior(sophomore).statusCode(HttpStatus.NO_CONTENT.value());
        assertThat(userRepository.findById(sophomore.getId()).orElseThrow().getGrade()).isEqualTo(Grade.JUNIOR);
        assertThat(confirmationRepository.count()).isEqualTo(1);
    }

    /** 가입 시각은 JPA 감사가 실제 시계로 채운다 — 되돌리지 않으면 실제 날짜가 2027년이 되는 순간 학년 제안이 사라진다. */
    private User saveSophomore() {
        User student = UserFixture.unique();
        student.changeGrade(Grade.SOPHOMORE, UserFixture.PAST_GRADE_CHANGE);
        User saved = userRepository.save(student);
        jdbcTemplate.update("UPDATE users SET created_at = ? WHERE id = ?",
                Timestamp.valueOf(LocalDateTime.of(2025, 9, 1, 12, 0)), saved.getId());
        return saved;
    }

    /** 화면이 GET 에서 받은 학기를 함께 보내는 콘솔의 켜는 저장. */
    private ValidatableResponse turnOn(int currentSemesterYear, int currentSemesterTerm) {
        return RestAssured.given()
                .header(HttpHeaders.AUTHORIZATION, bearer(admin))
                .contentType(ContentType.JSON)
                .body(Map.of("title", "새 학기 안내", "message", "학년을 확인해 주세요.", "enabled", true,
                        "currentSemesterYear", currentSemesterYear, "currentSemesterTerm", currentSemesterTerm))
                .when().put(ADMIN_PATH)
                .then();
    }

    private ValidatableResponse adminStatus() {
        return RestAssured.given()
                .header(HttpHeaders.AUTHORIZATION, bearer(admin))
                .when().get(ADMIN_PATH)
                .then()
                .statusCode(HttpStatus.OK.value());
    }

    private ValidatableResponse status(User user) {
        return RestAssured.given()
                .header(HttpHeaders.AUTHORIZATION, bearer(user))
                .when().get(PATH)
                .then()
                .statusCode(HttpStatus.OK.value());
    }

    private ValidatableResponse confirmAsJunior(User user) {
        return RestAssured.given()
                .header(HttpHeaders.AUTHORIZATION, bearer(user))
                .contentType(ContentType.JSON)
                .body(Map.of("semesterYear", 2027, "semesterTerm", 1, "grade", "JUNIOR"))
                .when().put(PATH)
                .then();
    }

    private String bearer(User user) {
        return "Bearer " + jwtTokenProvider.createToken(user.getId(), user.getRole().name());
    }
}
