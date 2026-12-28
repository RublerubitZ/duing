package com.duing.domain.clubevent;

import static org.assertj.core.api.Assertions.assertThat;
import static org.hamcrest.Matchers.equalTo;

import com.duing.domain.clubevent.service.ClubEventService;
import com.duing.global.file.FilePurpose;
import com.duing.global.file.entity.UploadedObjectStatus;
import io.restassured.RestAssured;
import io.restassured.http.ContentType;
import io.restassured.response.ValidatableResponse;
import java.util.Map;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;

class ClubEventPublicSettingsAcceptanceTest extends PublicClubEventTestBase {

    private static final String REQUIRED_MESSAGE = "공개 행사에는 장소·설명·포스터가 모두 있어야 합니다.";
    private static final String POSTER_MESSAGE = "포스터 이미지를 다시 올려 주세요.";

    @Autowired ClubEventService clubEventService;

    private ValidatableResponse postEvent(Map<String, Object> body) {
        return RestAssured.given()
                .header(HttpHeaders.AUTHORIZATION, leaderToken)
                .contentType(ContentType.JSON)
                .body(body)
                .when().post("/api/v1/clubs/" + clubId + "/events")
                .then();
    }

    private ValidatableResponse patchEvent(Long eventId, Map<String, Object> body) {
        return RestAssured.given()
                .header(HttpHeaders.AUTHORIZATION, leaderToken)
                .contentType(ContentType.JSON)
                .body(body)
                .when().patch("/api/v1/clubs/" + clubId + "/events/" + eventId)
                .then();
    }

    private Map<String, Object> eventRow(Long eventId) {
        return jdbcTemplate.queryForMap(
                "SELECT title, is_public, poster_image_url, link_url, public_hidden_at FROM club_event WHERE id = ?",
                eventId);
    }

    @Test
    @DisplayName("운영진이 장소·설명·포스터를 갖춰 공개로 만들면 저장되고 포스터 파일이 사용 중이 된다")
    void createsPublicEvent() {
        String posterUrl = uploadPoster();
        Map<String, Object> body = publicEventBody("정기공연", kstDay(3), kstDay(3).plusHours(2), posterUrl);
        body.put("linkUrl", "https://example.com/ticket");

        Long eventId = createEvent(body);

        assertThat(eventRow(eventId))
                .containsEntry("is_public", true)
                .containsEntry("poster_image_url", posterUrl)
                .containsEntry("link_url", "https://example.com/ticket")
                .containsEntry("public_hidden_at", null);
        assertThat(posterStatus(posterUrl)).isEqualTo(UploadedObjectStatus.ACTIVE);
    }

    @ParameterizedTest
    @ValueSource(strings = {"location", "description", "posterImageUrl"})
    @DisplayName("공개로 만들 때 장소·설명·포스터 가운데 하나라도 비면 400 이고 저장하지 않는다")
    void rejectsPublicEventWithoutRequiredContent(String missingField) {
        Map<String, Object> body = publicEventBody("정기공연", kstDay(3), kstDay(3).plusHours(2), uploadPoster());
        body.put(missingField, " ");

        postEvent(body).statusCode(HttpStatus.BAD_REQUEST.value());

        assertThat(jdbcTemplate.queryForObject("SELECT COUNT(*) FROM club_event", Integer.class)).isZero();
    }

    @Test
    @DisplayName("외부 주소나 다른 용도로 올린 이미지는 포스터로 받지 않는다")
    void rejectsPosterFromElsewhere() {
        postEvent(publicEventBody("외부", kstDay(3), kstDay(3).plusHours(2), "https://evil.example.com/a.jpg"))
                .statusCode(HttpStatus.BAD_REQUEST.value())
                .body("message", equalTo(POSTER_MESSAGE));
        postEvent(publicEventBody("로고", kstDay(3), kstDay(3).plusHours(2), upload(FilePurpose.LOGO)))
                .statusCode(HttpStatus.BAD_REQUEST.value())
                .body("message", equalTo(POSTER_MESSAGE));
    }

    @ParameterizedTest
    @ValueSource(strings = {"?v=1", "#a", " ", "/../../logo/a.jpg", "/%2e%2e/%2e%2e/logo/a.jpg"})
    @DisplayName("올린 포스터 주소 뒤에 다른 것이 붙으면 400 이다 — 파일을 찾지 못해 하루 뒤 정리되는 것을 막는다")
    void rejectsPosterUrlWithSuffix(String suffix) {
        postEvent(publicEventBody("꼬리", kstDay(3), kstDay(3).plusHours(2), uploadPoster() + suffix))
                .statusCode(HttpStatus.BAD_REQUEST.value())
                .body("message", equalTo(POSTER_MESSAGE));
    }

    @Test
    @DisplayName("운영진이 공개 행사의 포스터를 외부 주소로 바꾸면 400 이고 저장된 포스터는 그대로다")
    void rejectsExternalPosterOnUpdate() {
        String posterUrl = uploadPoster();
        Long eventId = createEvent(publicEventBody("정기공연", kstDay(3), kstDay(3).plusHours(2), posterUrl));

        patchEvent(eventId, Map.of("posterImageUrl", "https://evil.example.com/a.jpg"))
                .statusCode(HttpStatus.BAD_REQUEST.value())
                .body("message", equalTo(POSTER_MESSAGE));

        assertThat(eventRow(eventId)).containsEntry("poster_image_url", posterUrl);
    }

    @Test
    @DisplayName("공개 필드를 모르는 옛 화면의 저장은 부원 전용 일정으로 남는다")
    void oldRequestStaysPrivate() {
        Long eventId = createEvent(Map.of("title", "정기 모임",
                "startAt", kstDay(3).toString(), "endAt", kstDay(3).plusHours(1).toString()));

        assertThat(eventRow(eventId)).containsEntry("is_public", false).containsEntry("poster_image_url", null);
    }

    @Test
    @DisplayName("옛 화면에서 공개 행사의 제목만 고쳐도 공개 상태와 포스터는 그대로다")
    void oldUpdateKeepsPublicSettings() {
        String posterUrl = uploadPoster();
        Long eventId = createEvent(publicEventBody("정기공연", kstDay(3), kstDay(3).plusHours(2), posterUrl));

        patchEvent(eventId, Map.of("title", "가을 정기공연")).statusCode(HttpStatus.NO_CONTENT.value());

        assertThat(eventRow(eventId)).containsEntry("title", "가을 정기공연")
                .containsEntry("is_public", true).containsEntry("poster_image_url", posterUrl);
    }

    @ParameterizedTest
    @ValueSource(strings = {"location", "description", "posterImageUrl"})
    @DisplayName("공개 중인 행사에서 장소·설명·포스터를 비우는 수정은 400 이다")
    void rejectsClearingRequiredContentWhilePublic(String clearedField) {
        Long eventId = createPublicEvent("정기공연");

        patchEvent(eventId, Map.of(clearedField, ""))
                .statusCode(HttpStatus.BAD_REQUEST.value())
                .body("message", equalTo(REQUIRED_MESSAGE));
    }

    @Test
    @DisplayName("이미 있는 부원 전용 일정을 수정해 공개로 바꿀 수 있다")
    void turnsPrivateEventPublic() {
        Long eventId = createEvent(Map.of("title", "정기 모임", "description", "설명", "location", "동아리방",
                "startAt", kstDay(3).toString(), "endAt", kstDay(3).plusHours(1).toString()));

        patchEvent(eventId, Map.of("isPublic", true, "posterImageUrl", uploadPoster()))
                .statusCode(HttpStatus.NO_CONTENT.value());

        assertThat(eventRow(eventId)).containsEntry("is_public", true);
    }

    @Test
    @DisplayName("포스터를 바꾸면 옛 파일을 놓고, 공개를 꺼도 포스터는 남고, 일정을 지우면 놓는다")
    void posterFileFollowsEvent() {
        String firstPoster = uploadPoster();
        String secondPoster = uploadPoster();
        Long eventId = createEvent(publicEventBody("정기공연", kstDay(3), kstDay(3).plusHours(2), firstPoster));

        patchEvent(eventId, Map.of("posterImageUrl", secondPoster)).statusCode(HttpStatus.NO_CONTENT.value());
        assertThat(posterStatus(firstPoster)).isEqualTo(UploadedObjectStatus.RELEASED);
        assertThat(posterStatus(secondPoster)).isEqualTo(UploadedObjectStatus.ACTIVE);

        patchEvent(eventId, Map.of("isPublic", false)).statusCode(HttpStatus.NO_CONTENT.value());
        assertThat(posterStatus(secondPoster)).isEqualTo(UploadedObjectStatus.ACTIVE);

        RestAssured.given().header(HttpHeaders.AUTHORIZATION, leaderToken)
                .when().delete("/api/v1/clubs/" + clubId + "/events/" + eventId)
                .then().statusCode(HttpStatus.NO_CONTENT.value());
        assertThat(posterStatus(secondPoster)).isEqualTo(UploadedObjectStatus.RELEASED);
    }

    @Test
    @DisplayName("동아리를 폐쇄하면 그 동아리 행사의 포스터 파일을 놓는다")
    void closureReleasesPosters() {
        String posterUrl = uploadPoster();
        createEvent(publicEventBody("정기공연", kstDay(3), kstDay(3).plusHours(2), posterUrl));

        clubEventService.removeAllOnClubClosure(clubId);

        assertThat(posterStatus(posterUrl)).isEqualTo(UploadedObjectStatus.RELEASED);
    }
}
