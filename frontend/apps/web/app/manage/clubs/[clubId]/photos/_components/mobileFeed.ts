/** 활동 피드의 두 목록(대표 활동·전체 활동 사진)이 768px 미만에서 함께 쓰는 값. */

/** 잠깐 누르고 있어야 끌린다 — 손잡이가 44px 라, 없으면 화면을 넘기려던 손가락이 닿기만 해도 순서가 바뀌어 저장된다. */
export const MOBILE_DRAG_START = { activationConstraint: { delay: 150, tolerance: 8 } };

/** 목록 맨 위의 실패 안내를 헤더(56px) 아래에 붙여 둔다 — 한 줄에 하나씩이라 아래쪽 카드에서 실패하면 화면 밖에 뜬다. */
export const MOBILE_STICKY_ERROR_CLASS =
  'max-md:sticky max-md:top-16 max-md:z-10 max-md:rounded-md max-md:border max-md:border-line max-md:bg-white max-md:px-3 max-md:py-2 max-md:text-[13px]';
