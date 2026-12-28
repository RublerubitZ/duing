/** 긴 변을 이만큼으로 나눈 칸 하나가 모자이크 한 칸이다 — 번호만 크게 잘라 올려도 글자 모양이 남지 않게 크게 잡는다. */
const BLOCKS_PER_LONG_EDGE = 24;
/** 손가락 자국의 반지름(칸). */
const BRUSH_RADIUS_BLOCKS = 0.5;

type Point = { x: number; y: number };

/** 두 점 사이를 문지른 자리에 걸린 칸들(왼쪽 위 좌표). 빠르게 움직여도 끊기지 않게 반 칸마다 찍는다. */
export function mosaicBlocks(from: Point, to: Point, width: number, height: number): { size: number; blocks: Point[] } {
  const size = Math.max(8, Math.ceil(Math.max(width, height) / BLOCKS_PER_LONG_EDGE));
  const radius = size * BRUSH_RADIUS_BLOCKS;
  const steps = Math.max(1, Math.ceil(Math.hypot(to.x - from.x, to.y - from.y) / (size / 2)));
  const blocks = new Map<string, Point>();
  for (let step = 0; step <= steps; step += 1) {
    const x = from.x + ((to.x - from.x) * step) / steps;
    const y = from.y + ((to.y - from.y) * step) / steps;
    const lastColumn = Math.min(Math.ceil(width / size) - 1, Math.floor((x + radius) / size));
    const lastRow = Math.min(Math.ceil(height / size) - 1, Math.floor((y + radius) / size));
    for (let row = Math.max(0, Math.floor((y - radius) / size)); row <= lastRow; row += 1) {
      for (let column = Math.max(0, Math.floor((x - radius) / size)); column <= lastColumn; column += 1) {
        blocks.set(`${column}:${row}`, { x: column * size, y: row * size });
      }
    }
  }
  return { size, blocks: [...blocks.values()] };
}

/** 칸마다 평균색 한 가지로 덮어쓴다 — 흐리게 하는 것과 달리 칸 안의 글자 모양이 남지 않는다. */
export function paintMosaic(context: CanvasRenderingContext2D, from: Point, to: Point): void {
  const { width, height } = context.canvas;
  const { size, blocks } = mosaicBlocks(from, to, width, height);
  for (const { x, y } of blocks) {
    const blockWidth = Math.min(size, width - x);
    const blockHeight = Math.min(size, height - y);
    const { data: pixels } = context.getImageData(x, y, blockWidth, blockHeight);
    const sums = [0, 0, 0];
    for (let index = 0; index < pixels.length; index += 4) {
      for (let channel = 0; channel < 3; channel += 1) sums[channel]! += pixels[index + channel]!;
    }
    const [red, green, blue] = sums.map((sum) => Math.round(sum / (pixels.length / 4)));
    context.fillStyle = `rgb(${red}, ${green}, ${blue})`;
    context.fillRect(x, y, blockWidth, blockHeight);
  }
}
