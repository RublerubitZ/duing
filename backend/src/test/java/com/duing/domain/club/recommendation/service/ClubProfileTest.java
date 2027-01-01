package com.duing.domain.club.recommendation.service;

import static org.assertj.core.api.Assertions.assertThat;

import com.duing.domain.club.entity.Club;
import com.duing.domain.club.entity.ClubCategory;
import com.duing.domain.user.entity.College;
import java.util.List;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.test.util.ReflectionTestUtils;

class ClubProfileTest {

    @Test
    @DisplayName("동아리 글은 이름·분류·분과·학과·한 줄 소개·태그·강조점·소개글 순서로 잇고 HTML 과 연락처를 뺀다")
    void joinsPublicTextsInOrder() {
        Club club = Club.create("별무리", ClubCategory.ACADEMIC, "학술분과", "<p>별을  봐요.</p><p>문의 010-1234-5678 @byul_muri</p>", null);
        ReflectionTestUtils.setField(club, "department", "천문학과");
        ReflectionTestUtils.setField(club, "tagline", "밤하늘 관측");
        ReflectionTestUtils.setField(club, "tags", new String[] {"관측", "사진"});
        ReflectionTestUtils.setField(club, "highlights", List.of("장비 대여", "초보 환영"));

        ClubProfile profile = ClubProfile.of(club);

        assertThat(profile.document())
                .isEqualTo("별무리. 학술. 학술분과. 천문학과. 밤하늘 관측. 관측 사진. 장비 대여 초보 환영. 별을 봐요. 문의");
        assertThat(profile.heading()).isEqualTo("별무리. 학술. 학술분과. 천문학과");
    }

    @Test
    @DisplayName("비어 있는 항목은 건너뛰고, 글은 1,000자 · 모델에 보내는 앞부분은 220자까지다")
    void limitsLength() {
        assertThat(ClubProfiles.profile(1L, "별무리", null).document()).isEqualTo("별무리. 취미");

        ClubProfile longProfile = ClubProfiles.profile(1L, "별무리", "가".repeat(3000));
        assertThat(longProfile.document()).hasSize(1000);
        assertThat(longProfile.intro()).hasSize(220).isEqualTo(longProfile.document().substring(0, 220));
    }

    @Test
    @DisplayName("아주 긴 소개글은 앞부분만 훑는다 — 긴 주소가 지워져도 그 뒤의 글이 당겨져 실리지 않는다")
    void hugeDescriptionIsScannedOnlyAtTheFront() {
        String description = "별을 봐요 ".repeat(100) + "https://" + "x".repeat(10_000) + " 뒤쪽 글";

        assertThat(ClubProfiles.profile(1L, "별무리", description).document())
                .startsWith("별무리. 취미. 별을 봐요").doesNotContain("뒤쪽 글");
    }

    @Test
    @DisplayName("아주 긴 소개글이 주소로 가득해도 이름·한 줄 소개는 남고 학과 한정 판정이 유지된다")
    void hugeDescriptionFullOfLinksKeepsOtherTexts() {
        Club club = ClubProfiles.club(1L, "별무리", "https://a.com/x ".repeat(1_000));
        ReflectionTestUtils.setField(club, "college", College.NURSING);
        ReflectionTestUtils.setField(club, "department", "간호학과");
        ReflectionTestUtils.setField(club, "tagline", "간호학과 학생만 가입할 수 있어요");

        ClubProfile profile = ClubProfile.of(club);

        assertThat(profile.document()).isEqualTo("별무리. 취미. 간호학과. 간호학과 학생만 가입할 수 있어요");
        assertThat(profile.isRestricted()).isTrue();
    }

    @Test
    @DisplayName("소개글이 연락처뿐이어도 앞의 글은 그대로다")
    void contactOnlyDescriptionKeepsOtherTexts() {
        assertThat(ClubProfiles.profile(1L, "별무리", "https://a.com/x").document()).isEqualTo("별무리. 취미.");
    }

    @Test
    @DisplayName("그림 문자를 반으로 자르지 않는다")
    void doesNotSplitSurrogatePair() {
        assertThat(ClubProfile.cut("가나😀", 3)).isEqualTo("가나");
        assertThat(ClubProfile.cut("가나😀", 4)).isEqualTo("가나😀");
    }

    @Test
    @DisplayName("중앙동아리는 글에 학과가 적혀 있어도 한정으로 보지 않는다")
    void centralClubIsNeverRestricted() {
        Club club = ClubProfiles.club(1L, "한울림", "특수교육과 학생이라면 가입할 수 있어요");
        ReflectionTestUtils.setField(club, "college", College.EDUCATION);
        assertThat(ClubProfile.of(club).isRestricted()).isTrue();

        ReflectionTestUtils.setField(club, "centralClub", true);
        assertThat(ClubProfile.of(club).isRestricted()).isFalse();
    }
}
