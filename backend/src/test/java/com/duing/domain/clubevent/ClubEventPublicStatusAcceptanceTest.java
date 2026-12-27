package com.duing.domain.clubevent;

import static org.assertj.core.api.Assertions.assertThat;
import static org.hamcrest.Matchers.equalTo;
import static org.hamcrest.Matchers.notNullValue;
import static org.hamcrest.Matchers.nullValue;

import com.duing.domain.clubevent.service.AdminPublicEventService;
import com.duing.domain.clubevent.service.dto.command.ChangePublicEventHiddenCommand;
import com.duing.domain.clubevent.service.dto.command.EditPublicEventByAdminCommand;
import io.restassured.RestAssured;
import io.restassured.http.ContentType;
import io.restassured.response.ValidatableResponse;
import java.util.Map;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;

class ClubEventPublicStatusAcceptanceTest extends PublicClubEventTestBase {

    @Autowired AdminPublicEventService adminPublicEventService;

    private ValidatableResponse list(String token) {
        return RestAssured.given().header(HttpHeaders.AUTHORIZATION, token)
                .when().get("/api/v1/clubs/" + clubId + "/events")
                .then().statusCode(HttpStatus.OK.value());
    }

    private ValidatableResponse detail(String token, Long eventId) {
        return RestAssured.given().header(HttpHeaders.AUTHORIZATION, token)
                .when().get("/api/v1/clubs/" + clubId + "/events/" + eventId)
                .then().statusCode(HttpStatus.OK.value());
    }

    private void hide(Long eventId, String reason) {
        adminPublicEventService.changeHidden(new ChangePublicEventHiddenCommand(eventId, adminId, true, reason));
    }

    @Test
    @DisplayName("부원 전용 일정은 비공개, 공개 행사는 공개로 표시하고 포스터와 링크를 준다")
    void showsPublicStatus() {
        String posterUrl = uploadPoster();
        Map<String, Object> body = publicEventBody("공연", kstDay(3), kstDay(3).plusHours(2), posterUrl);
        body.put("linkUrl", "https://example.com/ticket");
        Long publicId = createEvent(body);
        Long privateId = createEvent(Map.of("title", "회의",
                "startAt", kstDay(4).toString(), "endAt", kstDay(4).plusHours(1).toString()));

        list(memberToken).body("data[0].publicStatus", equalTo("PUBLIC"))
                .body("data[1].publicStatus", equalTo("PRIVATE"));
        detail(memberToken, publicId).body("data.publicStatus", equalTo("PUBLIC"))
                .body("data.posterImageUrl", equalTo(posterUrl))
                .body("data.linkUrl", equalTo("https://example.com/ticket"))
                .body("data.management", nullValue());
        detail(leaderToken, privateId).body("data.publicStatus", equalTo("PRIVATE"))
                .body("data.management.isPublic", equalTo(false))
                .body("data.management.hiddenAt", nullValue())
                .body("data.management.lastEditedAt", nullValue());
    }

    @Test
    @DisplayName("내린 행사는 운영진에게만 내림과 사유로 보이고, 일반 부원에게는 부원 전용 일정으로 보인다")
    void hiddenIsVisibleOnlyToManagers() {
        Long eventId = createPublicEvent("공연");
        hide(eventId, "연락처가 보여요");

        list(leaderToken).body("data[0].publicStatus", equalTo("HIDDEN"));
        detail(leaderToken, eventId).body("data.publicStatus", equalTo("HIDDEN"))
                .body("data.management.isPublic", equalTo(true))
                .body("data.management.hiddenAt", notNullValue())
                .body("data.management.hiddenReason", equalTo("연락처가 보여요"));

        list(memberToken).body("data[0].publicStatus", equalTo("PRIVATE"));
        String memberBody = detail(memberToken, eventId).body("data.publicStatus", equalTo("PRIVATE"))
                .body("data.management", nullValue())
                .extract().asString();
        assertThat(memberBody).doesNotContain("연락처가 보여요");
    }

    @Test
    @DisplayName("내린 뒤에 고친 행사는 내린 사유와 고친 사유를 둘 다 보인다")
    void keepsBothReasons() {
        Long eventId = createPublicEvent("공연");
        hide(eventId, "내린 사유");
        adminPublicEventService.edit(new EditPublicEventByAdminCommand(eventId, adminId, "고친 제목", null,
                null, null, null, null, null, "고친 사유"));

        detail(leaderToken, eventId).body("data.management.hiddenReason", equalTo("내린 사유"))
                .body("data.management.lastEditReason", equalTo("고친 사유"))
                .body("data.management.lastEditedAt", notNullValue());
    }

    @Test
    @DisplayName("내린 행사의 공개를 끄면 운영진에게는 계속 내림이고 부원에게는 부원 전용 일정이다")
    void hiddenEventTurnedOffStaysHiddenForManagers() {
        Long eventId = createPublicEvent("공연");
        hide(eventId, "사유");
        RestAssured.given().header(HttpHeaders.AUTHORIZATION, leaderToken)
                .contentType(ContentType.JSON).body(Map.of("isPublic", false))
                .when().patch("/api/v1/clubs/" + clubId + "/events/" + eventId)
                .then().statusCode(HttpStatus.NO_CONTENT.value());

        detail(leaderToken, eventId).body("data.publicStatus", equalTo("HIDDEN"))
                .body("data.management.isPublic", equalTo(false));
        detail(memberToken, eventId).body("data.publicStatus", equalTo("PRIVATE"));
    }

    @Test
    @DisplayName("다시 공개된 행사에는 예전에 내린 사유를 보이지 않는다")
    void restoredEventDropsHiddenReason() {
        Long eventId = createPublicEvent("공연");
        hide(eventId, "사유");
        adminPublicEventService.changeHidden(new ChangePublicEventHiddenCommand(eventId, adminId, false, null));

        detail(leaderToken, eventId).body("data.publicStatus", equalTo("PUBLIC"))
                .body("data.management.hiddenAt", nullValue())
                .body("data.management.hiddenReason", nullValue());
    }
}
