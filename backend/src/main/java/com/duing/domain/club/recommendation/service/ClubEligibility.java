package com.duing.domain.club.recommendation.service;

import com.duing.domain.user.entity.College;
import java.util.List;
import java.util.regex.Pattern;
import java.util.stream.Stream;

/**
 * 그 학과·단과대 학생의 모임이라고 글에 적은 동아리를 가리고, 학생의 학과와 맞춘다. 규칙은 2026-12-22 동아리 164곳의 글로
 * 맞췄다(20곳이 한정). "간호학과 풋살 동아리입니다" 처럼 소속만 적은 곳은 한정이 아니다.
 */
final class ClubEligibility {

    /** 가입 대상을 못 박은 말 — "OO학과 학생이라면", "삼특 재학생들이 가입할 수 있는". */
    private static final Pattern EXPLICIT = Pattern.compile(
            "(?:학과|학부|교육과|전공|단과대|단과대학|삼특)\\s*(?:재학생|학생|학우)(?:들|분들|분)?\\s*"
                    + "(?:이라면|이면|이며|만|이 (?:가입|지원|참여)할 수 있)");
    /** 그 학과 학생의 모임이라고 적은 말 — "OO학과 학생들", "OO학부만 가입". */
    private static final Pattern DEPARTMENT_ONLY = Pattern.compile(
            "(?:[가-힣]{2,}(?:학과|학부|교육과|전공|행정)|삼특)\\s*(?:내\\s*)?(?:\\d[-~]?\\d?학년\\s*)?(?:재학생|학생|여?학우)(?:들|분)"
                    + "|(?:학과|학부|전공|단과대|대학(?!교|생)|(?<=[가-힣])(?<!대구)대학(?=생))[^.!?]{0,12}만\\s*(?:가입|지원|모집|받|참여)");
    private static final Pattern OPEN_TO_ALL = Pattern.compile(
            "누구나|누구라도|(?:학생|학우)들?을 중심으로|다양한 (?:학과|전공)"
                    + "|(?:전공|학과)(?!\\s*(?:재?학생|학우))[가-힣,·/ ]{0,10}(?:상관\\s*없|관계\\s*없|무관)");

    private static final Pattern NAME_SEPARATOR = Pattern.compile("[·()/\\s]+");
    private static final Pattern DEPARTMENT_SUFFIX = Pattern.compile("(?:학과|학부|전공|과|부)$");
    private static final Pattern SHORT_SUFFIX = Pattern.compile("[과부]$");
    private static final int MIN_NAME_LENGTH = 2;
    /** 앞부분이 같아도 이 말이 더 붙으면 다른 학과다 — 화학교육과와 화학과, 사회복지학과와 사회학과. */
    private static final Pattern DISTINCT_FIELD = Pattern.compile("^(?:교육|복지)");

    private ClubEligibility() {
    }

    static boolean isRestrictedToDepartment(String document) {
        return EXPLICIT.matcher(document).find()
                || DEPARTMENT_ONLY.matcher(document).find() && !OPEN_TO_ALL.matcher(document).find();
    }

    static boolean isAllowed(ClubProfile club, College studentCollege, String studentMajor) {
        if (!club.isRestricted()) {
            return true;
        }
        if (club.department() == null || club.department().isBlank()) {
            return club.college() != null && club.college() == studentCollege;
        }
        List<String> studentNames = namesOf(studentMajor);
        return namesOf(club.department()).stream().anyMatch(clubName -> studentNames.stream()
                .anyMatch(studentName -> isSameDepartment(clubName, studentName)));
    }

    /** 동아리 쪽은 "삼특(초등특수)" 처럼 줄여 적기도 해, 학생 쪽이 더 길면 남는 말을 따지지 않는다. */
    private static boolean isSameDepartment(String clubName, String studentName) {
        return studentName.startsWith(clubName) || clubName.startsWith(studentName)
                && !DISTINCT_FIELD.matcher(clubName.substring(studentName.length())).find();
    }

    /** "삼특(유아특수·초등특수·특수교육)" → [삼특, 유아특수, 초등특수, 특수교육], "법학부" → [법학]. */
    private static List<String> namesOf(String department) {
        return Stream.of(NAME_SEPARATOR.split(department))
                .map(part -> {
                    String name = DEPARTMENT_SUFFIX.matcher(part).replaceFirst("");
                    return name.length() < MIN_NAME_LENGTH ? SHORT_SUFFIX.matcher(part).replaceFirst("") : name;
                })
                .filter(name -> name.length() >= MIN_NAME_LENGTH)
                .toList();
    }
}
