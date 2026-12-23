import type {
  ClubInterest,
  ClubRecommendationChoices,
  RecommendationExperience,
  RecommendationGoal,
} from '@duing/types';

export type Side = 'left' | 'right' | 'neutral';

type ActivityCard = { interest: ClubInterest; label: string; hint: string; iconSrc: string };
type Answer<Value> = { label: string; iconSrc: string; value: Value | null };
type QuestionCard<Field extends string, Value> = {
  field: Field;
  title: string;
  answers: Record<Side, Answer<Value>>;
};
export type DeckCard =
  | ActivityCard
  | QuestionCard<'goal', RecommendationGoal>
  | QuestionCard<'experience', RecommendationExperience>;

export const MAX_LIKES = 3;

export const ACTIVITIES: readonly ActivityCard[] = [
  { interest: 'SPORTS', label: '운동', hint: '볼링, 풋살, 농구', iconSrc: '/tossface/u26BD.svg' },
  { interest: 'MUSIC_DANCE', label: '음악·춤', hint: '밴드, 댄스, 버스킹', iconSrc: '/tossface/u1F3B8.svg' },
  { interest: 'ART_MEDIA', label: '미술·사진·영상', hint: '그림, 사진, 영상 편집', iconSrc: '/tossface/u1F3A8.svg' },
  { interest: 'DEV_GAME', label: '개발·게임', hint: '게임 만들기, 코딩', iconSrc: '/tossface/u1F3AE.svg' },
  { interest: 'BOOK_DISCUSSION', label: '책·토론', hint: '독서, 글쓰기, 토론', iconSrc: '/tossface/u1F4DA.svg' },
  { interest: 'LANGUAGE_EXCHANGE', label: '외국인 교류', hint: '일본어, 유학생 친구', iconSrc: '/tossface/u1F30F.svg' },
  { interest: 'VOLUNTEER', label: '봉사', hint: '나눔, 교육 봉사', iconSrc: '/tossface/u1F91D.svg' },
  { interest: 'STUDY_CAREER', label: '공부·취업', hint: '자격증, 스터디', iconSrc: '/tossface/u1F4BC.svg' },
  { interest: 'SOCIAL_HOBBY', label: '친목·취미', hint: '카페, 캠핑, 원데이클래스', iconSrc: '/tossface/u26FA.svg' },
];

const QUESTIONS: readonly DeckCard[] = [
  {
    field: 'goal',
    title: '동아리에서 더 바라는 건?',
    answers: {
      left: { label: '새 친구', iconSrc: '/tossface/u1F44B.svg', value: 'FRIENDS' },
      right: { label: '실력', iconSrc: '/tossface/u1F4C8.svg', value: 'SKILL' },
      neutral: { label: '둘 다 좋아요', iconSrc: '/tossface/u1F64C.svg', value: null },
    },
  },
  {
    field: 'experience',
    title: '고른 활동, 해 봤어요?',
    answers: {
      left: { label: '처음이에요', iconSrc: '/tossface/u1F423.svg', value: 'BEGINNER' },
      right: { label: '해 봤어요', iconSrc: '/tossface/u1F425.svg', value: 'EXPERIENCED' },
      neutral: { label: '상관없어요', iconSrc: '/tossface/u1F914.svg', value: null },
    },
  },
];

export const FIRST_QUESTION = ACTIVITIES.length;
export const DECK_SIZE = ACTIVITIES.length + QUESTIONS.length;

/** 활동은 볼 때마다 섞는다 — 세 개가 차면 끝나므로 늘 앞에 나오는 활동이 유리해지지 않게. */
export function createDeck(): DeckCard[] {
  const shuffled = ACTIVITIES.map((activity) => ({ activity, order: Math.random() }))
    .sort((left, right) => left.order - right.order)
    .map(({ activity }) => activity);
  return [...shuffled, ...QUESTIONS];
}

export type DeckProgress = {
  /** 지금 맨 위에 있는 카드의 자리. DECK_SIZE 면 끝났다. */
  position: number;
  likes: ClubInterest[];
  dislikes: ClubInterest[];
  goal: RecommendationGoal | null;
  experience: RecommendationExperience | null;
};

export const START_PROGRESS: DeckProgress = {
  position: 0,
  likes: [],
  dislikes: [],
  goal: null,
  experience: null,
};

/** 활동을 하나도 고르지 않고 질문에 닿았는가 — 물을 것이 없어 첫 장으로 돌아간다. */
export const isEmptyHanded = ({ position, likes }: DeckProgress) => position === FIRST_QUESTION && likes.length === 0;

/** 카드 한 장을 넘긴 뒤의 진행. 활동은 오른쪽이 "끌려요"이고, 세 개가 차면 바로 질문으로 간다. */
export function advance(progress: DeckProgress, card: DeckCard, side: Side): DeckProgress {
  const nextPosition = progress.position + 1;
  if ('field' in card) {
    return { ...progress, position: nextPosition, [card.field]: card.answers[side].value };
  }
  if (side !== 'right') {
    return { ...progress, position: nextPosition, dislikes: [...progress.dislikes, card.interest] };
  }
  const likes = [...progress.likes, card.interest];
  return { ...progress, likes, position: likes.length === MAX_LIKES ? FIRST_QUESTION : nextPosition };
}

/** 왼쪽으로 민 활동 중 운동·봉사만 피할 것으로 보낸다 — 나머지는 "덜 끌림"일 뿐이다. */
export function toChoices({ likes, dislikes, goal, experience }: DeckProgress): ClubRecommendationChoices {
  return {
    interests: likes,
    goal,
    experience,
    avoids: dislikes.filter((interest) => interest === 'SPORTS' || interest === 'VOLUNTEER'),
  };
}
