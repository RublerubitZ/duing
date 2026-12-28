import { expect, test } from '@playwright/test';

import {
  API_BASE_URL,
  ROUTE_TIMEOUT_MS,
  collectPageErrors,
  expectNoHorizontalOverflow,
  field,
  installReadOnlyGuard,
  list,
  login,
  num,
  pageHeading,
  str,
} from './dashboard-home.helpers';

/**
 * 공개 행사 스모크 — vitest(API 목)가 못 보는 것만 본다: 로그인 없이 목록·상세가 열리는지, 상세 서버 HTML 에 제목과 포스터
 * 미리보기가 들어 있는지, 목록 화면이 390·768·1280 폭에서 가로로 넘치지 않는지, 총동연 목록이 실제 API 로 그려지는지. 읽기 전용이다.
 *
 * <p>실행(apps/web): PLAYWRIGHT_NO_COPY_PROMPT=1 E2E_BASE_URL=http://localhost:3000 E2E_API_BASE_URL=http://localhost:8080/api/v1 \
 *   pnpm exec playwright test e2e/public-events.smoke.spec.ts --project=desktop
 * 총동연 계정은 E2E_ADMIN_STUDENT_ID·E2E_ADMIN_PASSWORD 로만 받는다 — 없으면 그 테스트만 건너뛴다.
 *
 * <p>실패 기록(test-results/ 의 error-context.md)에 남는 것과 뒤처리는 dashboard-home.helpers.ts 머리말을 본다.
 */
test.use({ trace: 'off', screenshot: 'off' });

const ADMIN_STUDENT_ID = process.env.E2E_ADMIN_STUDENT_ID;
const ADMIN_PASSWORD = process.env.E2E_ADMIN_PASSWORD;

let writes: string[] = [];
let pageErrors: string[] = [];
test.beforeEach(async ({ page }) => {
  writes = await installReadOnlyGuard(page);
  pageErrors = collectPageErrors(page);
});
test.afterEach(() => {
  expect(writes, '읽기 전용이어야 한다').toEqual([]);
  expect(pageErrors).toEqual([]);
});

for (const width of [390, 768, 1280]) {
  test(`로그인 없이 행사 목록이 열리고 ${width}px 에서 넘치지 않는다`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.goto('/events');
    await expect(pageHeading(page, '행사')).toBeVisible({ timeout: ROUTE_TIMEOUT_MS });
    await expect(page.getByRole('status', { name: '행사 불러오는 중' })).toHaveCount(0, { timeout: ROUTE_TIMEOUT_MS });
    await expect(page.getByRole('main').getByRole('alert')).toHaveCount(0);
    // 받은 행사를 그리다 터지면 alert 없는 오류 화면이 된다 — 그려진 것까지 본다.
    await expect(page.getByRole('heading', { level: 2, name: '다가오는 행사' })).toBeVisible();
    await expectNoHorizontalOverflow(page);
  });
}

test('상세 서버 HTML 에 제목·포스터 미리보기가 있고 날짜 배지는 없다', async ({ page }) => {
  const listResponse = await page.request.get(`${API_BASE_URL}/public-events`);
  expect(listResponse.status()).toBe(200);
  const events = list(field(await listResponse.json(), 'data'));
  test.skip(events.length === 0, '개발 DB 에 공개 행사가 없다 — 먼저 하나 올린다');
  const event = events[0];
  const eventPath = `/events/${num(field(event, 'id'))}`;

  const html = await (await page.request.get(eventPath)).text();
  // 제목 글자만 찾으면 본문이 안 그려져도 <title> 과 시드 데이터에 걸리고, og:image 만 찾으면 루트의 기본 이미지에 걸린다.
  expect(html).toContain(`>${str(field(event, 'title'))}</h1>`);
  expect(html).toContain(`property="og:image" content="${str(field(event, 'posterImageUrl'))}"`);
  expect(html).not.toMatch(/>(진행 중|오늘|D-\d+|종료)</);

  await page.goto(eventPath);
  await expect(pageHeading(page, str(field(event, 'title')))).toBeVisible({ timeout: ROUTE_TIMEOUT_MS });
  // 배지는 하이드레이션 뒤에만 그려진다 — 서버 HTML 에 없다는 위 단언의 짝이다.
  await expect(page.getByRole('main').getByText(/^(진행 중|오늘|D-\d+|종료)$/)).toBeVisible({ timeout: ROUTE_TIMEOUT_MS });
  await expectNoHorizontalOverflow(page);
});

test('총동연 — 동아리 행사 화면이 열린다', async ({ page }) => {
  if (!ADMIN_STUDENT_ID || !ADMIN_PASSWORD) {
    test.skip(true, 'E2E_ADMIN_STUDENT_ID·E2E_ADMIN_PASSWORD 가 없다');
    return;
  }
  await login(page, ADMIN_STUDENT_ID, ADMIN_PASSWORD, '/admin/public-events');
  await expect(pageHeading(page, '동아리 행사')).toBeVisible({ timeout: ROUTE_TIMEOUT_MS });
  // 받기가 끝난 뒤에 본다 — 불러오는 동안에는 오류 문구가 늘 없다.
  await expect(page.getByRole('status', { name: '동아리 행사 불러오는 중' })).toHaveCount(0, { timeout: ROUTE_TIMEOUT_MS });
  await expect(page.getByText('목록을 불러오지 못했습니다.')).toHaveCount(0);
  await expect(page.getByRole('table').or(page.getByText('조건에 맞는 행사가 없습니다.'))).toBeVisible();
});
