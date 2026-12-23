package com.duing.domain.club.recommendation.service.dto.command;

import lombok.Getter;
import lombok.RequiredArgsConstructor;

/** 활동 카드. 이름과 설명은 실제 동아리 글로 결과를 보며 정한 문구다 — 설명의 벡터로 후보를 뽑으므로 고치면 다시 확인한다. */
@Getter
@RequiredArgsConstructor
public enum ClubInterest {

    SPORTS("운동", "운동, 스포츠, 경기"),
    MUSIC_DANCE("음악·춤", "밴드, 노래, 악기 연주, 춤, 댄스, 공연"),
    ART_MEDIA("미술·영상", "그림, 디자인, 사진, 영상 제작"),
    DEV_GAME("개발·게임", "코딩, 프로그램 개발, 게임 제작"),
    BOOK_DISCUSSION("책·토론", "독서, 글쓰기, 토론"),
    LANGUAGE_EXCHANGE("언어·교류", "외국어 회화, 외국인 유학생 교류"),
    VOLUNTEER("봉사", "봉사 활동, 나눔"),
    STUDY_CAREER("공부·취업", "전공 스터디, 자격증, 취업 준비"),
    SOCIAL_HOBBY("친목·취미", "친목, 취미, 함께 놀기");

    private final String label;
    private final String description;
}
