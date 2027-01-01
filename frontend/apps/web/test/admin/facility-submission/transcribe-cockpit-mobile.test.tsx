import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ReactNode } from 'react';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { setupServer } from 'msw/node';
import { http, HttpResponse } from 'msw';

import type { SubmissionBatchSummary, SubmissionCandidateBooking } from '@duing/types';
import { createApiClient } from '@duing/api';
import { ApiClientProvider } from '@duing/hooks';

import { TranscribeCockpitPage } from '@/app/admin/facility-bookings/submission/[batchId]/transcribe/_pages/TranscribeCockpitPage';
import { ToastProvider } from '@/app/_components/toast/ToastProvider';

const replace = vi.fn();
const downloadBlobFile = vi.fn();
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn(), replace }),
}));
vi.mock('next/link', () => ({
  default: ({ href, children, ...rest }: { href: string; children: ReactNode; [key: string]: unknown }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));
vi.mock('@/app/_lib/downloadFile', () => ({
  downloadBlobFile: (...args: unknown[]) => downloadBlobFile(...args),
}));

/** 제출 정보 보기의 모바일(768px 미만) 모양 — 맨 위 칸·건 고르기 시트·아래 고정 바. 데스크탑은 transcribe-cockpit.test.tsx. */
const NOW = new Date('2026-12-28T12:00:00+09:00');
const SUBMISSION_NO = 'SUB-20261226-001';
const STORAGE_KEY = 'duing:transcribe:7';
const PURPOSE = '신입 부원 교육과 정기 모임, 그리고 겨울 공연을 앞둔 합주 연습까지 이어서 진행합니다';
const apiClient = createApiClient({ baseUrl: 'http://localhost:8080/api/v1' });
const json = (data: unknown) => HttpResponse.json({ ok: true, message: null, data });
const failure = (message: string, status = 409) => HttpResponse.json({ ok: false, message, data: null }, { status });

// 값의 모양은 백엔드 SubmissionBatchDetailResponse·SubmissionCandidatesResponse.Booking 과 getDetail 의 조합을 따른다.
function booking(bookingId: number, overrides: Partial<SubmissionCandidateBooking> = {}): SubmissionCandidateBooking {
  return {
    bookingId, facilityId: 10, facilityName: '커뮤니티룸(1)', clubId: 100, clubName: '들꽃',
    applicantName: '홍길동', contactPhone: '010-1234-5678', reservationDate: '2027-01-05',
    startTime: '18:00:00', endTime: '20:00:00', purpose: PURPOSE, attendeeCount: 15,
    status: 'APPROVED', submitted: true, selectable: false, submissionNo: SUBMISSION_NO, submissionBatchId: 7,
    decidedByName: '박도현', decidedAt: '2026-12-24T03:00:00Z', ...overrides,
  };
}
const batchSummary: SubmissionBatchSummary = {
  batchId: 7, submissionNo: SUBMISSION_NO, facilityId: null, facilityName: null,
  facilityNames: ['공동연습실(1)', '커뮤니티룸(1)'], bookingCount: 3, clubNames: ['들꽃'],
  submittedAt: '2026-12-26T03:00:00Z', submittedByName: '박도현', memo: '1월 1주차 · 들꽃',
  cancelled: false, cancelledAt: null, completed: false, completedAt: null,
};

let batch = batchSummary;
let bookings: SubmissionCandidateBooking[] = [];
let isDetailFailing = false;
let completeCount = 0;
let isDesktop = false;
const widthListeners = new Set<() => void>();
const server = setupServer(
  http.get('*/admin/facility-bookings/submission/7', () =>
    isDetailFailing ? failure('서버 오류', 500) : json({ batch, bookings, audits: [] }),
  ),
  http.get('*/admin/facility-bookings/submission/7/csv', () =>
    new HttpResponse('csv', { headers: { 'Content-Type': 'text/csv' } }),
  ),
  // 완료는 승인 상태가 아닌 예약을 건너뛴다(GeneralFacilitySubmissionService.complete).
  http.post('*/admin/facility-bookings/submission/7/complete', () => {
    completeCount += 1;
    const completedAt = '2026-12-28T03:00:00Z';
    const skipped = bookings.filter((each) => each.status !== 'APPROVED');
    batch = { ...batch, completed: true, completedAt };
    bookings = bookings.map((each) =>
      each.status === 'APPROVED'
        ? { ...each, status: 'CONFIRMED' }
        : { ...each, submitted: false, submissionNo: null, submissionBatchId: null },
    );
    return json({
      totalCount: bookings.length,
      confirmedCount: bookings.length - skipped.length,
      skippedCount: skipped.length,
      completedAt,
      skippedBookings: skipped.map(({ bookingId, status }) => ({ bookingId, status, reason: '취소됨' })),
    });
  }),
);

beforeAll(() => server.listen({ onUnhandledRequest: 'error' }));
beforeEach(() => {
  // 시트와 확인 창은 열린 직후의 누름을 흘려보낸다 — 시계만 가짜로 두고 넘긴다(타이머까지 바꾸면 msw 가 멈춘다).
  vi.useFakeTimers({ toFake: ['Date'], now: NOW });
  window.sessionStorage.clear();
  replace.mockReset();
  downloadBlobFile.mockReset();
  batch = batchSummary;
  bookings = [
    booking(1),
    booking(2, { facilityId: 20, facilityName: '공동연습실(1)', reservationDate: '2027-01-08', startTime: '19:00:00', endTime: '21:00:00' }),
    booking(3, { reservationDate: '2027-01-12' }),
  ];
  isDetailFailing = false;
  completeCount = 0;
  isDesktop = false;
  vi.stubGlobal('matchMedia', (query: string) => ({
    matches: query.includes('min-width') && isDesktop,
    media: query,
    addEventListener: (_type: string, listener: () => void) => widthListeners.add(listener),
    removeEventListener: (_type: string, listener: () => void) => widthListeners.delete(listener),
  }));
});
afterEach(() => {
  // 시트를 연 뒤 아무것도 누르지 않은 테스트의 누름 막기가 남아, 같은 시각으로 시작하는 다음 테스트의 첫 누름을 삼킨다.
  passDoubleTapWindow();
  fireEvent.click(window);
  server.resetHandlers();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});
afterAll(() => server.close());

const passDoubleTapWindow = () => vi.setSystemTime(Date.now() + 400);
const bar = () => screen.getByRole('region', { name: '작성 진행' });
const recordCell = () => screen.getByRole('button', { name: /^건 고르기/ });
const savedProgress = () => JSON.parse(window.sessionStorage.getItem(STORAGE_KEY) ?? '[]');
const press = (container: HTMLElement, name: string | RegExp) =>
  userEvent.click(within(container).getByRole('button', { name }));

function setDesktop(next: boolean) {
  isDesktop = next;
  act(() => widthListeners.forEach((notify) => notify()));
}

function stubClipboard(writeText = vi.fn().mockResolvedValue(undefined)) {
  vi.stubGlobal('navigator', Object.create(window.navigator, { clipboard: { value: { writeText } } }));
  return writeText;
}

async function renderPage(ready: RegExp = /^건 고르기/) {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  render(
    <ApiClientProvider client={apiClient}>
      <QueryClientProvider client={queryClient}>
        <ToastProvider>
          <TranscribeCockpitPage batchId={7} />
        </ToastProvider>
      </QueryClientProvider>
    </ApiClientProvider>,
  );
  await screen.findByRole('button', { name: ready });
  return queryClient;
}

async function openPicker() {
  await userEvent.click(recordCell());
  const sheet = await screen.findByRole('dialog', { name: '건 고르기' });
  passDoubleTapWindow();
  return sheet;
}

async function openManage() {
  await press(bar(), '제출 목록 관리');
  const sheet = await screen.findByRole('dialog', { name: '제출 목록 관리' });
  passDoubleTapWindow();
  return sheet;
}

async function openCompleteConfirm(sheet: HTMLElement) {
  await press(sheet, /^완료 처리/);
  const confirm = await screen.findByRole('dialog', { name: '학교 제출을 완료하시겠습니까?' });
  passDoubleTapWindow();
  return confirm;
}

describe('제출 정보 보기 — 모바일', () => {
  it('맨 위 칸에 시설·몇 번째 건·동아리·작성 상태·전체 진행을 적고, 버튼은 아래 바로 모은다', async () => {
    await renderPage();

    expect(recordCell()).toHaveTextContent('커뮤니티룸(1) · 1 / 2건');
    expect(recordCell()).toHaveTextContent('들꽃');
    expect(recordCell()).toHaveTextContent('작성 대기');
    expect(recordCell()).toHaveTextContent('전체 0/3건 작성 완료');
    expect(within(bar()).getAllByRole('button').map((button) => button.getAttribute('aria-label') ?? button.textContent)).toEqual([
      '제출 목록 관리', '이전', '작성완료 · 다음',
    ]);
    // 시트로 옮긴 것은 화면에 두 번 나오지 않는다.
    for (const name of [/^CSV/, /완료 처리/, /한 줄 복사/, /전체 양식 복사/]) {
      expect(screen.queryByRole('button', { name })).not.toBeInTheDocument();
    }
    expect(screen.queryByText('시설 선택')).not.toBeInTheDocument();
  });

  it('값을 줄바꿈해 끝까지 보이고, 누르면 그 값을 그대로 복사한다', async () => {
    const writeText = stubClipboard();
    await renderPage();

    // jsdom 에는 CSS 가 없어 잘림이 풀렸는지는 클래스로 본다(실제 화면은 브라우저 확인).
    expect(screen.getByText(PURPOSE)).toHaveClass('max-md:whitespace-normal');
    await userEvent.click(screen.getByRole('button', { name: `사용 목적 복사: ${PURPOSE}` }));
    expect(writeText).toHaveBeenCalledWith(PURPOSE);
  });

  it('작성완료 · 다음은 같은 시설의 다음 건으로 가고, 이미 한 건에서는 다음 건이 된다', async () => {
    await renderPage();

    await press(bar(), '작성완료 · 다음');
    expect(recordCell()).toHaveTextContent('2 / 2건');
    expect(recordCell()).toHaveTextContent('전체 1/3건 작성 완료');
    expect(savedProgress()).toEqual([1]);

    await press(bar(), '이전');
    expect(recordCell()).toHaveTextContent('1 / 2건');
    expect(recordCell()).toHaveTextContent('들꽃 작성 완료');
    await press(bar(), '다음 건');
    expect(recordCell()).toHaveTextContent('2 / 2건');
    expect(savedProgress()).toEqual([1]);
  });

  it('작성완료 · 다음을 두 번 두드려도 한 건만 완료한다', async () => {
    bookings = [booking(1), booking(2, { reservationDate: '2027-01-08' }), booking(3, { reservationDate: '2027-01-12' })];
    await renderPage();

    await press(bar(), '작성완료 · 다음');
    await press(bar(), '작성완료 · 다음');
    expect(savedProgress()).toEqual([1]);
    expect(recordCell()).toHaveTextContent('2 / 3건');

    passDoubleTapWindow();
    await press(bar(), '작성완료 · 다음');
    expect(savedProgress()).toEqual([1, 2]);
  });

  it('다시 받기에 실패하면 아래 바가 사라지고 CSV·완료 처리는 머리글로 돌아온다', async () => {
    const queryClient = await renderPage();
    const sheet = await openManage();
    isDetailFailing = true;
    await act(() => queryClient.invalidateQueries());

    expect(await screen.findByRole('alert')).toHaveTextContent('제출 목록을 불러오지 못했어요.');
    expect(sheet).not.toBeInTheDocument();
    expect(screen.queryByRole('region', { name: '작성 진행' })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'CSV' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '완료 처리' })).toBeInTheDocument();
  });
});

describe('건 고르기 시트', () => {
  it('시설을 바꾸고 건을 고르면 그 건으로 가면서 시트가 닫히고, 초점은 맨 위 칸으로 돌아온다', async () => {
    window.sessionStorage.setItem(STORAGE_KEY, '[1]');
    await renderPage();
    const sheet = await openPicker();
    expect(sheet).toHaveTextContent('1월 1주차 · 들꽃 · 전체 1/3건 작성 완료');
    expect(within(sheet).getByRole('button', { name: '커뮤니티룸(1) 1/2' })).toHaveAttribute('aria-pressed', 'true');

    await press(sheet, '공동연습실(1) 0/1');
    expect(sheet).toBeInTheDocument();
    expect(within(sheet).getAllByRole('listitem')).toHaveLength(1);
    // 시트 높이가 바뀌어 둘째 탭이 체크에 떨어져도 완료로 바뀌지 않는다.
    fireEvent.click(within(sheet).getByRole('checkbox'));
    expect(savedProgress()).toEqual([1]);
    passDoubleTapWindow();
    await press(sheet, /1월 8일 \(금\) 19:00~21:00/);

    await waitFor(() => expect(sheet).not.toBeInTheDocument());
    expect(recordCell()).toHaveTextContent('공동연습실(1) · 1 / 1건');
    await waitFor(() => expect(recordCell()).toHaveFocus());
  });

  it('이미 고른 시설을 다시 눌러도 보던 건이 그대로다', async () => {
    await renderPage();
    await press(await openPicker(), /1월 12일/);
    await waitFor(() => expect(recordCell()).toHaveTextContent('2 / 2건'));
    passDoubleTapWindow();

    const sheet = await openPicker();
    await press(sheet, '커뮤니티룸(1) 0/2');
    expect(within(sheet).getByRole('button', { name: /1월 12일/ })).toHaveAttribute('aria-current', 'true');
    expect(within(sheet).getByRole('button', { name: /1월 5일/ })).not.toHaveAttribute('aria-current');
  });

  it('작성 완료 체크는 시트를 둔 채 바뀌고 진행 수에 바로 반영된다', async () => {
    await renderPage();
    const sheet = await openPicker();
    const check = within(sheet).getByRole('checkbox', { name: '1월 12일 (화) 18:00~20:00 작성 완료' });

    await userEvent.click(check);
    expect(check).toBeChecked();
    expect(sheet).toHaveTextContent('전체 1/3건 작성 완료');
    expect(within(sheet).getByRole('button', { name: '커뮤니티룸(1) 1/2' })).toBeInTheDocument();
    expect(savedProgress()).toEqual([3]);

    await userEvent.click(check);
    expect(check).not.toBeChecked();
    expect(savedProgress()).toEqual([]);
  });
});

describe('제출 목록 관리 시트', () => {
  it.each([
    ['한 줄 복사', `커뮤니티룸(1)\t2027-01-05 18:00:00~20:00:00\t들꽃\t15명\t${PURPOSE}\t들꽃\t홍길동\t010-1234-5678`],
    ['전체 양식 복사', expect.stringContaining(`사용 목적: ${PURPOSE}\n신청자 소속: 들꽃`)],
  ])('%s를 마치면 시트를 닫고 초점은 ⋯ 로 돌아온다', async (name, copied) => {
    const writeText = stubClipboard();
    await renderPage();
    const sheet = await openManage();
    await press(sheet, new RegExp(`^${name}`));

    expect(writeText).toHaveBeenCalledWith(copied);
    await waitFor(() => expect(sheet).not.toBeInTheDocument());
    await waitFor(() => expect(within(bar()).getByRole('button', { name: '제출 목록 관리' })).toHaveFocus());
  });

  it('복사하지 못하면 시트를 닫지 않고 알린다', async () => {
    const writeText = stubClipboard(vi.fn().mockRejectedValue(new Error('denied')));
    await renderPage();
    const sheet = await openManage();
    await press(sheet, /^한 줄 복사/);
    expect(await within(sheet).findByRole('alert')).toHaveTextContent('복사하지 못했어요');
    expect(writeText).toHaveBeenCalledTimes(1);
  });

  it('CSV 는 받는 동안 시트를 두고 항목을 잠그고, 다 받으면 닫는다', async () => {
    let release = () => {};
    const held = new Promise<void>((resolve) => {
      release = resolve;
    });
    let csvRequests = 0;
    server.use(
      http.get('*/admin/facility-bookings/submission/7/csv', async () => {
        csvRequests += 1;
        await held;
        return new HttpResponse('csv', { headers: { 'Content-Type': 'text/csv' } });
      }),
    );
    await renderPage();
    const sheet = await openManage();
    await press(sheet, /^CSV/);

    await waitFor(() => expect(sheet).toHaveAttribute('aria-busy', 'true'));
    expect(within(sheet).getByRole('button', { name: /^CSV/ })).toHaveTextContent('내려받는 중입니다');
    await press(sheet, /^CSV/);
    await press(sheet, /^완료 처리/);
    await userEvent.keyboard('{Escape}');
    expect(screen.getAllByRole('dialog')).toEqual([sheet]);

    release();
    await waitFor(() => expect(sheet).not.toBeInTheDocument());
    expect(csvRequests).toBe(1);
    expect(downloadBlobFile).toHaveBeenCalledWith(`facility-submission-${SUBMISSION_NO}.csv`, expect.any(Blob));
  });

  it('CSV 를 받지 못하면 시트를 닫고 까닭을 알린다', async () => {
    server.use(http.get('*/admin/facility-bookings/submission/7/csv', () => failure('서버 오류', 500)));
    await renderPage();
    const sheet = await openManage();
    await press(sheet, /^CSV/);
    expect(await screen.findByText('CSV 다운로드에 실패했어요. 잠시 후 다시 시도해 주세요.')).toBeInTheDocument();
    await waitFor(() => expect(sheet).not.toBeInTheDocument());
    expect(downloadBlobFile).not.toHaveBeenCalled();
  });

  it('완료 처리는 확인 창을 거치고, 돌아가면 시트로, 마치면 둘 다 닫고 제출 이력으로 간다', async () => {
    await renderPage();
    const sheet = await openManage();
    const canceled = await openCompleteConfirm(sheet);
    await press(canceled, '돌아가기');
    await waitFor(() => expect(canceled).not.toBeInTheDocument());
    expect(sheet).toBeInTheDocument();
    expect(completeCount).toBe(0);
    passDoubleTapWindow();

    await press(await openCompleteConfirm(sheet), '완료 처리');
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(completeCount).toBe(1);
    expect(replace).toHaveBeenCalledWith('/admin/facility-bookings?tab=archive');
  });

  it('제외된 예약이 있으면 시트를 닫고 결과 창만 남긴다', async () => {
    bookings = bookings.map((each) => (each.bookingId === 3 ? { ...each, status: 'CANCELLED' } : each));
    await renderPage();
    await press(await openCompleteConfirm(await openManage()), '완료 처리');

    const result = await screen.findByRole('dialog', { name: '학교 제출 완료' });
    expect(result).toHaveTextContent('2027-01-12 들꽃 · 취소됨');
    // 창 뒤에 가려진 시트는 접근성 트리에서 빠지므로 hidden 까지 센다.
    await waitFor(() => expect(screen.getAllByRole('dialog', { hidden: true })).toEqual([result]));
    await waitFor(() => expect(result.contains(document.activeElement)).toBe(true));
    expect(replace).not.toHaveBeenCalled();
    passDoubleTapWindow();
    await press(result, '확인');
    expect(replace).toHaveBeenCalledWith('/admin/facility-bookings?tab=archive');
  });

  it('이미 완료한 제출 목록에는 완료 처리가 없고 CSV 는 남는다', async () => {
    batch = { ...batchSummary, completed: true, completedAt: '2026-12-27T03:00:00Z' };
    bookings = bookings.map((each) => ({ ...each, status: 'CONFIRMED' }));
    await renderPage();
    const sheet = await openManage();
    expect(within(sheet).getByRole('button', { name: /^CSV/ })).toBeInTheDocument();
    expect(within(sheet).queryByRole('button', { name: /^완료 처리/ })).not.toBeInTheDocument();
  });
});

describe('Enter 단축키와 시트', () => {
  it.each([
    ['건 고르기', openPicker],
    ['제출 목록 관리', openManage],
  ])('%s 시트가 열린 동안에는 멈추고, 닫으면 다시 듣는다', async (_name, open) => {
    await renderPage();
    const sheet = await open();
    // 버튼이 아닌 시트 본문에서 눌러도 배경의 건이 작성 완료로 바뀌면 안 된다.
    fireEvent.keyDown(sheet, { key: 'Enter' });
    expect(savedProgress()).toEqual([]);

    await press(sheet, '창 닫기');
    await waitFor(() => expect(sheet).not.toBeInTheDocument());
    fireEvent.keyDown(document.body, { key: 'Enter' });
    expect(savedProgress()).toEqual([1]);
  });
});

describe('화면 폭이 바뀔 때', () => {
  it('넓히면 시트와 바가 사라지고 데스크탑 모양이 되며, 다시 좁혀도 시트가 저절로 열리지 않는다', async () => {
    await renderPage();
    await press(await openPicker(), /1월 12일/);
    passDoubleTapWindow();
    await openManage();

    setDesktop(true);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(screen.queryByRole('region', { name: '작성 진행' })).not.toBeInTheDocument();
    // 보던 건은 그대로 이어진다.
    expect(screen.getByText('커뮤니티룸(1) · 2 / 2건')).toBeInTheDocument();
    for (const name of ['CSV', '완료 처리', '한 줄 복사', '전체 양식 복사']) {
      expect(screen.getByRole('button', { name })).toBeInTheDocument();
    }

    setDesktop(false);
    expect(recordCell()).toHaveTextContent('2 / 2건');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });
});
