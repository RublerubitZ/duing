package com.duing.domain.clubevent;

import static org.assertj.core.api.Assertions.assertThat;
import static org.hamcrest.Matchers.contains;
import static org.hamcrest.Matchers.containsString;
import static org.hamcrest.Matchers.empty;
import static org.hamcrest.Matchers.equalTo;
import static org.hamcrest.Matchers.everyItem;
import static org.hamcrest.Matchers.hasKey;
import static org.hamcrest.Matchers.hasSize;
import static org.hamcrest.Matchers.not;
import static org.hamcrest.Matchers.notNullValue;
import static org.hamcrest.Matchers.nullValue;

import com.duing.common.fixture.ClubFixture;
import com.duing.domain.clubevent.entity.AdminPublicEventStatus;
import com.duing.global.file.entity.UploadedObjectStatus;
import io.restassured.RestAssured;
import io.restassured.http.ContentType;
import io.restassured.response.ValidatableResponse;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.EnumSource;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;

class AdminPublicEventAcceptanceTest extends PublicClubEventTestBase {

    private static final String BASE = "/api/v1/admin/public-events";

    private ValidatableResponse list(String query) {
        return RestAssured.given().header(HttpHeaders.AUTHORIZATION, adminToken)
                .when().get(BASE + query).then();
    }

    private ValidatableResponse changeHidden(String token, Long eventId, Map<String, Object> body) {
        return RestAssured.given().header(HttpHeaders.AUTHORIZATION, token)
                .contentType(ContentType.JSON).body(body)
                .when().patch(BASE + "/" + eventId + "/hidden").then();
    }

    private void hide(Long eventId, String reason) {
        changeHidden(adminToken, eventId, Map.of("hidden", true, "reason", reason))
                .statusCode(HttpStatus.NO_CONTENT.value());
    }

    private ValidatableResponse edit(String token, Long eventId, Map<String, Object> body) {
        return RestAssured.given().header(HttpHeaders.AUTHORIZATION, token)
                .contentType(ContentType.JSON).body(body)
                .when().patch(BASE + "/" + eventId).then();
    }

    private ValidatableResponse delete(String token, Long eventId, Map<String, Object> body) {
        return RestAssured.given().header(HttpHeaders.AUTHORIZATION, token)
                .contentType(ContentType.JSON).body(body)
                .when().post(BASE + "/" + eventId + "/delete").then();
    }

    private void assertPublicDetail(Long eventId, HttpStatus expected) {
        RestAssured.given().when().get("/api/v1/public-events/" + eventId).then().statusCode(expected.value());
    }

    private List<Map<String, Object>> actions(Long eventId) {
        return jdbcTemplate.queryForList("""
                SELECT club_id, target_type, target_title, action, reason, actor_user_id
                  FROM club_promotion_admin_action WHERE target_id = ? ORDER BY id
                """, eventId);
    }

    private Long createPrivateEvent() {
        return createEvent(Map.of("title", "부원 회의",
                "startAt", kstDay(3).toString(), "endAt", kstDay(3).plusHours(1).toString()));
    }

    @Test
    @DisplayName("총동연이 사유를 적고 내리면 공개 화면에서 사라지고, 총동연 목록에는 사유와 함께 남으며, 되돌리면 다시 보인다")
    void hidesAndRestores() {
        Long eventId = createPublicEvent("정기공연");

        hide(eventId, "  포스터에 연락처가 있어요  ");

        assertPublicDetail(eventId, HttpStatus.NOT_FOUND);
        list("").statusCode(HttpStatus.OK.value())
                .body("data.content", hasSize(1))
                .body("data.content[0].id", equalTo(eventId.intValue()))
                .body("data.content[0].status", equalTo("HIDDEN"))
                .body("data.content[0].hiddenAt", notNullValue())
                .body("data.content[0].hiddenReason", equalTo("포스터에 연락처가 있어요"))
                .body("data.content[0].description", equalTo("누구나 오세요"))
                .body("data.content[0]", not(hasKey("actorUserId")));

        changeHidden(adminToken, eventId, Map.of("hidden", false)).statusCode(HttpStatus.NO_CONTENT.value());

        assertPublicDetail(eventId, HttpStatus.OK);
        list("").body("data.content[0].status", equalTo("PUBLIC"))
                .body("data.content[0].hiddenReason", nullValue());
        assertThat(actions(eventId)).extracting(action -> action.get("action")).containsExactly("HIDE", "RESTORE");
        assertThat(actions(eventId).getFirst()).containsEntry("club_id", clubId)
                .containsEntry("target_type", "EVENT").containsEntry("target_title", "정기공연")
                .containsEntry("reason", "포스터에 연락처가 있어요").containsEntry("actor_user_id", adminId);
    }

    @ParameterizedTest
    @ValueSource(strings = {"", "   "})
    @DisplayName("사유가 비거나 공백뿐이면 수정·내리기·삭제 모두 400 이고, 행사도 기록도 바뀌지 않는다")
    void rejectsBlankReason(String blankReason) {
        Long eventId = createPublicEvent("정기공연");

        changeHidden(adminToken, eventId, Map.of("hidden", true, "reason", blankReason))
                .statusCode(HttpStatus.BAD_REQUEST.value());
        edit(adminToken, eventId, Map.of("title", "바꾼 제목", "reason", blankReason))
                .statusCode(HttpStatus.BAD_REQUEST.value());
        delete(adminToken, eventId, Map.of("reason", blankReason)).statusCode(HttpStatus.BAD_REQUEST.value());

        assertPublicDetail(eventId, HttpStatus.OK);
        assertThat(actions(eventId)).isEmpty();
        assertThat(jdbcTemplate.queryForObject("SELECT title FROM club_event WHERE id = ?", String.class, eventId))
                .isEqualTo("정기공연");
    }

    @Test
    @DisplayName("사유를 아예 보내지 않은 내리기·수정·삭제도 400 이다")
    void rejectsMissingReason() {
        Long eventId = createPublicEvent("정기공연");

        changeHidden(adminToken, eventId, Map.of("hidden", true)).statusCode(HttpStatus.BAD_REQUEST.value());
        edit(adminToken, eventId, Map.of("title", "바꾼 제목")).statusCode(HttpStatus.BAD_REQUEST.value());
        delete(adminToken, eventId, Map.of()).statusCode(HttpStatus.BAD_REQUEST.value());
    }

    @Test
    @DisplayName("사유가 200자를 넘으면 수정·내리기·삭제 모두 400 이고, 행사도 기록도 바뀌지 않는다")
    void rejectsTooLongReason() {
        Long eventId = createPublicEvent("정기공연");
        String tooLongReason = "가".repeat(201);

        // DB 길이 초과도 400 이라 상태 코드만으로는 입력 검증이 걸렸는지 알 수 없다 — 문구까지 본다.
        changeHidden(adminToken, eventId, Map.of("hidden", true, "reason", tooLongReason))
                .statusCode(HttpStatus.BAD_REQUEST.value())
                .body("message", containsString("사유는 200자 이하여야 합니다."));
        edit(adminToken, eventId, Map.of("title", "바꾼 제목", "reason", tooLongReason))
                .statusCode(HttpStatus.BAD_REQUEST.value())
                .body("message", containsString("사유는 200자 이하여야 합니다."));
        delete(adminToken, eventId, Map.of("reason", tooLongReason))
                .statusCode(HttpStatus.BAD_REQUEST.value())
                .body("message", containsString("사유는 200자 이하여야 합니다."));

        RestAssured.given().when().get("/api/v1/public-events/" + eventId).then()
                .statusCode(HttpStatus.OK.value())
                .body("data.title", equalTo("정기공연"));
        assertThat(actions(eventId)).isEmpty();
    }

    @Test
    @DisplayName("총동연이 행사를 고치면 내용이 바뀌고 고친 뒤 제목으로 기록이 남으며, 공개 규칙을 어기면 둘 다 취소된다")
    void editsWithRecord() {
        Long eventId = createPublicEvent("정기공연");

        edit(adminToken, eventId, Map.of("title", "정기공연(장소 변경)", "location", "학생회관", "reason", "장소가 틀렸어요"))
                .statusCode(HttpStatus.NO_CONTENT.value());
        edit(adminToken, eventId, Map.of("posterImageUrl", "", "reason", "포스터 삭제"))
                .statusCode(HttpStatus.BAD_REQUEST.value());

        RestAssured.given().when().get("/api/v1/public-events/" + eventId).then()
                .statusCode(HttpStatus.OK.value())
                .body("data.title", equalTo("정기공연(장소 변경)"))
                .body("data.location", equalTo("학생회관"));
        assertThat(actions(eventId)).hasSize(1);
        assertThat(actions(eventId).getFirst()).containsEntry("action", "EDIT")
                .containsEntry("target_title", "정기공연(장소 변경)");
    }

    @Test
    @DisplayName("총동연이 지우면 부원 일정에서도 사라지고 포스터 파일을 놓으며 제목과 사유가 기록에 남는다")
    void deletesWithRecord() {
        String posterUrl = uploadPoster();
        Long eventId = createEvent(publicEventBody("정기공연", kstDay(3), kstDay(3).plusHours(2), posterUrl));

        delete(adminToken, eventId, Map.of("reason", "행사가 아니에요")).statusCode(HttpStatus.NO_CONTENT.value());

        assertPublicDetail(eventId, HttpStatus.NOT_FOUND);
        RestAssured.given().header(HttpHeaders.AUTHORIZATION, memberToken)
                .when().get("/api/v1/clubs/" + clubId + "/events")
                .then().statusCode(HttpStatus.OK.value()).body("data", empty());
        assertThat(posterStatus(posterUrl)).isEqualTo(UploadedObjectStatus.RELEASED);
        assertThat(actions(eventId).getFirst()).containsEntry("action", "DELETE")
                .containsEntry("target_title", "정기공연").containsEntry("reason", "행사가 아니에요");
    }

    @Test
    @DisplayName("부원 전용 일정은 총동연 목록에 없고 수정·내리기·삭제 모두 404 다")
    void privateEventIsOutOfReach() {
        Long eventId = createPrivateEvent();

        list("").body("data.content", empty());
        changeHidden(adminToken, eventId, Map.of("hidden", true, "reason", "사유"))
                .statusCode(HttpStatus.NOT_FOUND.value());
        edit(adminToken, eventId, Map.of("title", "제목", "reason", "사유")).statusCode(HttpStatus.NOT_FOUND.value());
        delete(adminToken, eventId, Map.of("reason", "사유")).statusCode(HttpStatus.NOT_FOUND.value());
    }

    @Test
    @DisplayName("동아리 회장은 총동연 관리 API 를 쓸 수 없다")
    void leaderIsForbidden() {
        Long eventId = createPublicEvent("정기공연");

        RestAssured.given().header(HttpHeaders.AUTHORIZATION, leaderToken)
                .when().get(BASE).then().statusCode(HttpStatus.FORBIDDEN.value());
        changeHidden(leaderToken, eventId, Map.of("hidden", true, "reason", "사유"))
                .statusCode(HttpStatus.FORBIDDEN.value());
        edit(leaderToken, eventId, Map.of("title", "제목", "reason", "사유")).statusCode(HttpStatus.FORBIDDEN.value());
        delete(leaderToken, eventId, Map.of("reason", "사유")).statusCode(HttpStatus.FORBIDDEN.value());
    }

    @Test
    @DisplayName("이미 내린 행사를 또 내리거나 공개 중인 행사를 되돌리면 409 이고 기록은 늘지 않는다")
    void repeatedStateChangeIsConflict() {
        Long eventId = createPublicEvent("정기공연");
        changeHidden(adminToken, eventId, Map.of("hidden", false)).statusCode(HttpStatus.CONFLICT.value());
        hide(eventId, "첫 사유");

        changeHidden(adminToken, eventId, Map.of("hidden", true, "reason", "둘째 사유"))
                .statusCode(HttpStatus.CONFLICT.value());

        assertThat(actions(eventId)).hasSize(1);
    }

    @Test
    @DisplayName("운영진이 내린 행사의 공개를 껐다 켜도 보이지 않고, 총동연이 되돌리면 보인다")
    void operatorCannotUndoHide() {
        Long eventId = createPublicEvent("정기공연");
        hide(eventId, "사유");

        for (boolean isPublic : new boolean[] {false, true}) {
            RestAssured.given().header(HttpHeaders.AUTHORIZATION, leaderToken)
                    .contentType(ContentType.JSON).body(Map.of("isPublic", isPublic))
                    .when().patch("/api/v1/clubs/" + clubId + "/events/" + eventId)
                    .then().statusCode(HttpStatus.NO_CONTENT.value());
        }
        assertPublicDetail(eventId, HttpStatus.NOT_FOUND);

        changeHidden(adminToken, eventId, Map.of("hidden", false)).statusCode(HttpStatus.NO_CONTENT.value());
        assertPublicDetail(eventId, HttpStatus.OK);
    }

    @ParameterizedTest
    @EnumSource(AdminPublicEventStatus.class)
    @DisplayName("상태로 거른 목록에는 그 상태의 행사만 나온다 — 내리고 끝난 행사는 내림이다")
    void filtersByStatus(AdminPublicEventStatus status) {
        createPublicEvent("공개 중");
        createEvent(publicEventBody("종료", kstDay(-3), kstDay(-3).plusHours(2), uploadPoster()));
        Long hiddenAndEndedId = createEvent(
                publicEventBody("내리고 끝남", kstDay(-5), kstDay(-5).plusHours(2), uploadPoster()));
        hide(hiddenAndEndedId, "사유");
        saveEventOfInactiveClub("운영 중단");

        list("?status=" + status).statusCode(HttpStatus.OK.value())
                .body("data.content", hasSize(1))
                .body("data.totalElements", equalTo(1))
                .body("data.content.status", everyItem(equalTo(status.name())));
    }

    @Test
    @DisplayName("동아리 이름 일부로 찾고, 운영 중단된 동아리인지 알려 준다")
    void searchesByClubName() {
        createPublicEvent("정기공연");
        saveEventOfInactiveClub("중단 동아리 공연");

        list("?clubName=공연동").body("data.content.title", contains("정기공연"))
                .body("data.content[0].clubActive", equalTo(true));
        list("?clubName=멈춘").body("data.content.title", contains("중단 동아리 공연"))
                .body("data.content[0].clubActive", equalTo(false));
    }

    // 다른 동아리의 행사 — 만든 뒤 그 동아리만 운영 중단으로 바꾼다.
    private void saveEventOfInactiveClub(String title) {
        Long eventId = createPublicEvent(title);
        Long inactiveClubId = clubRepository.save(ClubFixture.academic("멈춘동아리")).getId();
        jdbcTemplate.update("UPDATE club SET status = 'INACTIVE' WHERE id = ?", inactiveClubId);
        jdbcTemplate.update("UPDATE club_event SET club_id = ? WHERE id = ?", inactiveClubId, eventId);
    }
}
