package com.duing.domain.user.profilecheck.service;

import static org.assertj.core.api.Assertions.assertThat;
import static org.hamcrest.Matchers.equalTo;
import static org.hamcrest.Matchers.nullValue;

import com.duing.common.IntegrationTestBase;
import com.duing.common.MutableClockConfig;
import com.duing.common.TestcontainersConfiguration;
import com.duing.common.fixture.UserFixture;
import com.duing.domain.user.entity.Grade;
import com.duing.domain.user.entity.PhoneVerification;
import com.duing.domain.user.entity.User;
import com.duing.domain.user.entity.VerificationPurpose;
import com.duing.domain.user.profilecheck.entity.Semester;
import com.duing.domain.user.profilecheck.repository.ProfileCheckConfirmationRepository;
import com.duing.domain.user.profilecheck.repository.ProfileCheckSettingRepository;
import com.duing.domain.user.repository.PhoneVerificationRepository;
import com.duing.domain.user.repository.UserRepository;
import com.duing.global.auth.JwtTokenProvider;
import io.restassured.RestAssured;
import io.restassured.http.ContentType;
import io.restassured.response.ValidatableResponse;
import java.sql.Timestamp;
import java.time.Clock;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.Map;
import java.util.UUID;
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
    private static final LocalDate BEFORE_SEMESTER_START = LocalDate.of(2027, 2, 20);
    private static final LocalDate AFTER_SEMESTER_START = LocalDate.of(2027, 3, 2);
    private static final Semester PREVIOUS_SECOND_TERM = new Semester(2026, 2);
    private static final Semester NEW_FIRST_TERM = new Semester(2027, 1);

    @LocalServerPort
    private int port;

    @Autowired
    private MutableClockConfig mutableClockConfig;

    @Autowired
    private UserRepository userRepository;

    @Autowired
    private ProfileCheckSettingRepository settingRepository;

    @Autowired
    private ProfileCheckConfirmationRepository confirmationRepository;

    @Autowired
    private PhoneVerificationRepository phoneVerificationRepository;

    @Autowired
    private JwtTokenProvider jwtTokenProvider;

    @Autowired
    private JdbcTemplate jdbcTemplate;

    @Autowired
    private Clock clock;

    private User admin;

    @BeforeEach
    void setUp() {
        RestAssured.port = port;
        mutableClockConfig.setToday(DAY_BEFORE_CHECK);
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

        mutableClockConfig.setToday(FIRST_CHECK_DAY);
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
        mutableClockConfig.setToday(FIRST_CHECK_DAY);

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

        mutableClockConfig.setToday(FIRST_CHECK_DAY);

        status(sophomore).body("data.pending", equalTo(false));
    }

    @Test
    @DisplayName("2/20 에 3학년으로 확인하면 3/1 에 다시 뜨지 않고 학년은 한 번만 오른다")
    void confirmingBeforeSemesterStartRaisesGradeOnce() {
        mutableClockConfig.setToday(BEFORE_SEMESTER_START);
        turnOn(2027, 1).statusCode(HttpStatus.NO_CONTENT.value());
        User sophomore = saveSophomore();
        User unconfirmed = saveSophomore();
        status(sophomore)
                .body("data.pending", equalTo(true))
                .body("data.suggestedGrade", equalTo("JUNIOR"));
        confirmAsJunior(sophomore).statusCode(HttpStatus.NO_CONTENT.value());

        mutableClockConfig.setToday(LocalDate.of(2027, 3, 1));

        // 팝업 자체는 3/1 에도 켜져 있다 — 확인한 사람에게만 뜨지 않는다.
        status(unconfirmed).body("data.pending", equalTo(true));
        status(sophomore).body("data.pending", equalTo(false));
        confirmAsJunior(sophomore).statusCode(HttpStatus.NO_CONTENT.value());
        assertThat(userRepository.findById(sophomore.getId()).orElseThrow().getGrade()).isEqualTo(Grade.JUNIOR);
        assertThat(confirmationRepository.count()).isEqualTo(1);
    }

    @Test
    @DisplayName("팝업이 꺼진 2/20 에 전공만 저장하면 전년도 2학기로 기록되고, 3/2 에 켜면 3학년을 제안한다")
    void savingMajorWhileOffKeepsNextGradeSuggestion() {
        // 지난 2학기에 켜 둔 채 멈춘 설정 — 켜짐 표시만 보고 새 학기로 기록하면 안 된다.
        turnOn(2026, 2).statusCode(HttpStatus.NO_CONTENT.value());
        mutableClockConfig.setToday(BEFORE_SEMESTER_START);
        User sophomore = saveSophomore();
        saveProfile(sophomore, Grade.SOPHOMORE);
        assertRecordedOnlyIn(sophomore.getId(), PREVIOUS_SECOND_TERM);

        mutableClockConfig.setToday(AFTER_SEMESTER_START);
        turnOn(2027, 1).statusCode(HttpStatus.NO_CONTENT.value());

        status(sophomore)
                .body("data.pending", equalTo(true))
                .body("data.suggestedGrade", equalTo("JUNIOR"));
    }

    @Test
    @DisplayName("팝업이 켜진 2/20 에 저장하면 새 1학기로 기록되고 3/2 에 뜨지 않는다")
    void savingWhileOnCountsAsNewSemesterConfirmation() {
        mutableClockConfig.setToday(BEFORE_SEMESTER_START);
        turnOn(2027, 1).statusCode(HttpStatus.NO_CONTENT.value());
        User sophomore = saveSophomore();
        User unconfirmed = saveSophomore();
        saveProfile(sophomore, Grade.JUNIOR);
        assertRecordedOnlyIn(sophomore.getId(), NEW_FIRST_TERM);

        mutableClockConfig.setToday(AFTER_SEMESTER_START);

        // 팝업 자체는 3/2 에도 켜져 있다 — 저장한 사람에게만 뜨지 않는다.
        status(unconfirmed).body("data.pending", equalTo(true));
        status(sophomore).body("data.pending", equalTo(false));
    }

    @Test
    @DisplayName("팝업이 꺼진 2/20 에 3학년으로 올려 저장하면 3/2 에 뜨지만 제안은 없다")
    void raisingGradeWhileOffAsksAgainWithoutSuggestion() {
        mutableClockConfig.setToday(BEFORE_SEMESTER_START);
        User sophomore = saveSophomore();
        saveProfile(sophomore, Grade.JUNIOR);

        mutableClockConfig.setToday(AFTER_SEMESTER_START);
        turnOn(2027, 1).statusCode(HttpStatus.NO_CONTENT.value());

        status(sophomore)
                .body("data.pending", equalTo(true))
                .body("data.grade", equalTo("JUNIOR"))
                .body("data.suggestedGrade", nullValue());
    }

    @Test
    @DisplayName("팝업이 켜진 2/20 에 가입하면 새 1학기로, 꺼져 있으면 전년도 2학기로 기록된다")
    void signupRecordsNewSemesterOnlyWhileOn() {
        mutableClockConfig.setToday(BEFORE_SEMESTER_START);
        Long signedUpWhileOff = signup("20270001", "010-2345-6701");

        turnOn(2027, 1).statusCode(HttpStatus.NO_CONTENT.value());
        Long signedUpWhileOn = signup("20270002", "010-2345-6702");

        assertRecordedOnlyIn(signedUpWhileOff, PREVIOUS_SECOND_TERM);
        assertRecordedOnlyIn(signedUpWhileOn, NEW_FIRST_TERM);
    }

    private void assertRecordedOnlyIn(Long userId, Semester semester) {
        assertThat(confirmationRepository.findAll())
                .filteredOn(confirmation -> confirmation.getUserId().equals(userId))
                .extracting(confirmation -> new Semester(confirmation.getSemesterYear(), confirmation.getSemesterTerm()))
                .containsExactly(semester);
    }

    /** 설정의 수정 창처럼 학년을 늘 함께 보낸다 — 학년이 그대로면 전공만 고친 저장이다. */
    private void saveProfile(User user, Grade grade) {
        RestAssured.given()
                .header(HttpHeaders.AUTHORIZATION, bearer(user))
                .contentType(ContentType.JSON)
                .body(Map.of("name", "홍길동", "grade", grade.name(), "major", "바꾼전공"))
                .when().patch("/api/v1/users/me")
                .then()
                .statusCode(HttpStatus.NO_CONTENT.value());
    }

    private Long signup(String studentId, String phone) {
        LocalDateTime now = LocalDateTime.now(clock);
        PhoneVerification verification = PhoneVerification.issue(
                phone, UUID.randomUUID().toString(), VerificationPurpose.SIGNUP, null, now);
        verification.markVerified(now);
        String verificationToken = phoneVerificationRepository.save(verification).getToken();

        return RestAssured.given()
                .contentType(ContentType.JSON)
                .body(Map.of("studentId", studentId, "name", "홍길동", "password", "Abcd1234!",
                        "grade", "FRESHMAN", "college", "IT_ENGINEERING", "major", "컴퓨터정보공학부",
                        "verificationToken", verificationToken,
                        "termsOfServiceAgreed", true, "privacyPolicyAgreed", true))
                .when().post("/api/v1/auth/signup")
                .then()
                .statusCode(HttpStatus.CREATED.value())
                .extract().jsonPath().getLong("data");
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
