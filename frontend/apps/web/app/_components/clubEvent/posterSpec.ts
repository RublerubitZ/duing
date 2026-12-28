const RECOMMENDED_RATIO = 3 / 4;
const RATIO_TOLERANCE = 0.1;
const MIN_WIDTH_PX = 720;

/** 목록 카드(3:4)에서 많이 잘리거나 흐리게 보일 이미지인가. A4 세로와 4:5 는 허용 범위 안이다. */
export function isPosterOffSpec(width: number, height: number): boolean {
  const ratioGap = Math.abs(width / height - RECOMMENDED_RATIO) / RECOMMENDED_RATIO;
  return ratioGap > RATIO_TOLERANCE || width < MIN_WIDTH_PX;
}
