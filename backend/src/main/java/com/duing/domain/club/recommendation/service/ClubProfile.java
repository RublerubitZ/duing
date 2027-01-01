package com.duing.domain.club.recommendation.service;

import com.duing.domain.club.entity.Club;
import com.duing.domain.club.entity.ClubCategory;
import com.duing.domain.user.entity.College;
import com.duing.global.ai.ContactRemover;
import java.util.Objects;
import java.util.regex.Pattern;
import java.util.stream.Collectors;
import java.util.stream.Stream;
import org.jsoup.Jsoup;

/**
 * 추천에 쓰는 동아리 한 곳. {@code document} 는 이름·분류·분과·학과·한 줄 소개·태그·강조점·소개글을 이은 글(1,000자까지)로,
 * 벡터와 한정 판정에 쓴다. 모델에는 앞부분({@link #intro()})만 보낸다. 회장·연락처는 싣지 않는다.
 */
record ClubProfile(Long clubId, String name, ClubCategory category, College college, String department,
                   boolean isRestricted, String heading, String document) {

    private static final int MAX_DOCUMENT_LENGTH = 1000;
    private static final int INTRO_LENGTH = 220;
    private static final Pattern ACCOUNT_HANDLE = Pattern.compile("@[\\w.]+");

    static ClubProfile of(Club club) {
        // 이름·분류·분과·학과 — 이 안에만 있는 인용은 이유가 되지 못한다.
        String heading = clean(join(Stream.of(
                club.getName(), labelOf(club.getCategory()), club.getDivision(), club.getDepartment())));
        String document = clean(join(Stream.of(heading, club.getTagline(), String.join(" ", club.getTags()),
                String.join(" ", club.getHighlights()),
                // 소개글은 에디터가 만든 HTML 이다. 나머지는 평문이라 태그 제거를 거치지 않는다.
                club.getDescription() == null ? null : shorten(Jsoup.parse(club.getDescription()).text()))));
        String limitedDocument = cut(document, MAX_DOCUMENT_LENGTH);
        return new ClubProfile(club.getId(), club.getName(), club.getCategory(), club.getCollege(), club.getDepartment(),
                !club.isCentralClub() && ClubEligibility.isRestrictedToDepartment(limitedDocument),
                heading, limitedDocument);
    }

    String intro() {
        return cut(document, INTRO_LENGTH);
    }

    String categoryLabel() {
        return labelOf(category);
    }

    /** 앞에서부터 자른다. 그림 문자의 한가운데에서 자르면 응답을 JSON 으로 쓸 때 실패하므로 한 글자 앞에서 자른다. */
    static String cut(String text, int maxLength) {
        if (text.length() <= maxLength) {
            return text;
        }
        return text.substring(0, Character.isHighSurrogate(text.charAt(maxLength - 1)) ? maxLength - 1 : maxLength);
    }

    private static String join(Stream<String> parts) {
        return parts.filter(Objects::nonNull).filter(part -> !part.isBlank()).collect(Collectors.joining(". "));
    }

    /** 아주 긴 소개글만 잇기 전에 줄인다 — 이은 글에서 줄이면 이름·한 줄 소개까지 잘려 나갈 수 있다. */
    private static String shorten(String description) {
        return description.length() <= ContactRemover.MAX_SCANNED_CHARS
                ? description : ContactRemover.removeFromLongText(description);
    }

    private static String clean(String text) {
        return ACCOUNT_HANDLE.matcher(ContactRemover.remove(text)).replaceAll("").replaceAll("[\\s\\u00a0]+", " ").strip();
    }

    private static String labelOf(ClubCategory category) {
        return switch (category) {
            case ACADEMIC -> "학술";
            case CREATION -> "창작";
            case ART -> "예술";
            case SPORTS -> "운동";
            case VOLUNTEER -> "봉사";
            case RELIGION -> "종교";
            case HOBBY -> "취미";
            case OTHER -> "기타";
        };
    }
}
