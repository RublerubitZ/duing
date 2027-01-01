import type { ClubSummary } from './club';

export type ClubInterest =
  | 'SPORTS'
  | 'MUSIC_DANCE'
  | 'ART_MEDIA'
  | 'DEV_GAME'
  | 'BOOK_DISCUSSION'
  | 'LANGUAGE_EXCHANGE'
  | 'VOLUNTEER'
  | 'STUDY_CAREER'
  | 'SOCIAL_HOBBY';
export type RecommendationGoal = 'FRIENDS' | 'SKILL';
export type RecommendationExperience = 'BEGINNER' | 'EXPERIENCED';

export type ClubRecommendationChoices = {
  /** 1~3개. */
  interests: ClubInterest[];
  /** null 은 "둘 다 좋아요". */
  goal: RecommendationGoal | null;
  /** null 은 "상관없어요". */
  experience: RecommendationExperience | null;
  /** 서버는 고르지 않은 SPORTS·VOLUNTEER 만 받는다. */
  avoids: ClubInterest[];
};

/** 고른 답과 적은 문장 가운데 하나만 보낸다. */
export type CreateClubRecommendationPayload =
  | { choices: ClubRecommendationChoices }
  | { wish: string };

export type RecommendedClub = {
  club: ClubSummary;
  /** 동아리 소개에 그대로 있는 문장. 근거로 쓸 문장이 없으면 null. */
  quote: string | null;
};

/** 모집 중인 곳이 먼저 온다. 묶음은 club.activeRecruitment.displayStatus 로 나눈다. */
export type ClubRecommendation = {
  recommendations: RecommendedClub[];
  remainingToday: number;
};
