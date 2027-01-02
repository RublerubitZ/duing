package com.duing.domain.clubevent;

import static org.hamcrest.Matchers.contains;
import static org.hamcrest.Matchers.containsInAnyOrder;
import static org.hamcrest.Matchers.empty;
import static org.hamcrest.Matchers.equalTo;
import static org.hamcrest.Matchers.startsWith;

import io.restassured.RestAssured;
import io.restassured.response.ValidatableResponse;
import java.time.LocalDateTime;
import java.util.Map;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpStatus;

/** 부원 전용 일정이 하나도 밖으로 새지 않는지가 이 테스트의 핵심이다. 모든 요청은 로그인 없이 보낸다. */
class PublicClubEventAcceptanceTest extends PublicClubEventTestBase {

    private ValidatableResponse list(String query) {
        return RestAssured.given().when().get("/api/v1/public-events" + query).then();
    }

    private ValidatableResponse detail(Long eventId) {
        return RestAssured.given().when().get("/api/v1/public-events/" + eventId).then();
    }

    private void assertNotPublic(Long eventId) {
        list("").statusCode(HttpStatus.OK.value()).body("data", empty());
        detail(eventId).statusCode(HttpStatus.NOT_FOUND.value());
    }

    @Test
    @DisplayName("로그인하지 않아도 공개 행사의 목록과 상세를 보고, 작성자 정보는 받지 않는다")
    void anonymousReadsPublicEvent() {
        jdbcTemplate.update("UPDATE club SET logo_url = '/logo.png', logo_thumbnail_url = '/logo-thumb.png' WHERE id = ?",
                clubId);
        String posterUrl = uploadPoster();
        LocalDateTime startAt = kstDay(3);
        Map<String, Object> body = publicEventBody("정기공연", startAt, startAt.plusHours(2), posterUrl);
        body.put("linkUrl", "https://example.com/ticket");
        Long eventId = createEvent(body);

        list("").statusCode(HttpStatus.OK.value())
                .body("data.id", contains(eventId.intValue()))
                .body("data[0].clubId", equalTo(clubId.intValue()))
                .body("data[0].clubName", equalTo("공연동아리"))
                .body("data[0].clubLogoUrl", equalTo("/logo.png"))
                .body("data[0].clubLogoThumbnailUrl", equalTo("/logo-thumb.png"))
                .body("data[0].title", equalTo("정기공연"))
                .body("data[0].startAt", startsWith(startAt.toString()))
                .body("data[0].endAt", startsWith(startAt.plusHours(2).toString()))
                .body("data[0].location", equalTo("대강당"))
                .body("data[0].posterImageUrl", equalTo(posterUrl))
                .body("data[0].keySet()", containsInAnyOrder("id", "clubId", "clubName", "clubLogoUrl",
                        "clubLogoThumbnailUrl", "title", "startAt", "endAt", "location", "posterImageUrl"));
        detail(eventId).statusCode(HttpStatus.OK.value())
                .body("data.title", equalTo("정기공연"))
                .body("data.description", equalTo("누구나 오세요"))
                .body("data.location", equalTo("대강당"))
                .body("data.linkUrl", equalTo("https://example.com/ticket"))
                .body("data.keySet()", containsInAnyOrder("id", "clubId", "clubName", "clubLogoUrl",
                        "clubLogoThumbnailUrl", "title", "description", "startAt", "endAt", "location",
                        "posterImageUrl", "linkUrl"));
    }

    @Test
    @DisplayName("부원 전용 일정은 목록에 없고 상세는 404 다")
    void privateEventIsInvisible() {
        assertNotPublic(createEvent(Map.of("title", "부원 회의",
                "startAt", kstDay(3).toString(), "endAt", kstDay(3).plusHours(1).toString())));
    }

    @Test
    @DisplayName("총동연이 내린 행사는 목록에 없고 상세는 404 다")
    void hiddenEventIsInvisible() {
        Long eventId = createPublicEvent("내린 공연");
        jdbcTemplate.update("UPDATE club_event SET public_hidden_at = NOW() WHERE id = ?", eventId);

        assertNotPublic(eventId);
    }

    @Test
    @DisplayName("지운 행사는 목록에 없고 상세는 404 다")
    void deletedEventIsInvisible() {
        Long eventId = createPublicEvent("지운 공연");
        jdbcTemplate.update("UPDATE club_event SET deleted_at = NOW() WHERE id = ?", eventId);

        assertNotPublic(eventId);
    }

    @Test
    @DisplayName("운영 중단된 동아리의 공개 행사는 목록에 없고 상세는 404 다")
    void inactiveClubEventIsInvisible() {
        Long eventId = createPublicEvent("중단된 동아리 공연");
        setClubStatus("INACTIVE");

        assertNotPublic(eventId);
    }

    @Test
    @DisplayName("폐쇄된 동아리의 공개 행사는 행사 행이 남아 있어도 목록에 없고 상세는 404 다")
    void closedClubEventIsInvisible() {
        Long eventId = createPublicEvent("폐쇄된 동아리 공연");
        jdbcTemplate.update("UPDATE club SET deleted_at = NOW() WHERE id = ?", clubId);

        assertNotPublic(eventId);
    }

    @Test
    @DisplayName("며칠 이어지는 행사는 창 시작 전에 시작했어도 아직 끝나지 않았으면 나오고, 창 전에 끝난 행사는 빠진다")
    void windowUsesOverlap() {
        Long ongoingId = createEvent(publicEventBody("전시", kstDay(-2), kstDay(2), uploadPoster()));
        createEvent(publicEventBody("끝난 공연", kstDay(-3), kstDay(-3).plusHours(2), uploadPoster()));
        createEvent(publicEventBody("먼 공연", kstDay(30), kstDay(30).plusHours(2), uploadPoster()));

        list("?from=" + kstDay(0).toLocalDate() + "&to=" + kstDay(7).toLocalDate())
                .statusCode(HttpStatus.OK.value())
                .body("data.id", contains(ongoingId.intValue()));
    }

    @Test
    @DisplayName("기간을 주지 않으면 지난 180일부터 앞으로 180일까지의 행사를 준다")
    void defaultWindowCoversHalfYearBothWays() {
        Long pastId = createEvent(publicEventBody("봄 공연", kstDay(-150), kstDay(-150).plusHours(2), uploadPoster()));
        Long futureId = createEvent(publicEventBody("다음 공연", kstDay(150), kstDay(150).plusHours(2), uploadPoster()));
        createEvent(publicEventBody("작년 공연", kstDay(-200), kstDay(-200).plusHours(2), uploadPoster()));

        list("").statusCode(HttpStatus.OK.value())
                .body("data.id", containsInAnyOrder(pastId.intValue(), futureId.intValue()));
    }

    @Test
    @DisplayName("400일을 넘는 기간은 400 이다")
    void rejectsTooLongWindow() {
        list("?from=" + kstDay(0).toLocalDate() + "&to=" + kstDay(401).toLocalDate())
                .statusCode(HttpStatus.BAD_REQUEST.value());
    }
}
