import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import type { MyApplicationDetail } from '@duing/types';

import { ToastProvider } from '@/app/_components/toast/ToastProvider';
import { ApplyDetailModal } from '@/app/me/applications/_components/ApplyDetailModal';
import type { App } from '@/app/me/applications/_constants/data';

// 실제 훅 모듈을 그대로 들이면 ApiClientProvider 를 요구한다 — 날짜 헬퍼만 진짜를 쓰고 훅은 대체한다.
vi.mock('@duing/hooks', async () => ({
  ...(await import('@duing/hooks/datetime')),
  useMyInterviewQuery: () => ({ data: undefined, isLoading: false }),
  useWithdrawApplicationMutation: () => ({ mutate: vi.fn(), isPending: false }),
}) satisfies Partial<Record<keyof typeof import('@duing/hooks'), unknown>>);

const app: App = {
  id: '42',
  name: '두잉',
  cat: '취미',
  tag: '봄 신입 모집',
  appliedDate: '2026.06.01',
  appliedAt: '2026.06.01 (월) 10:00',
  division: '-',
  department: '-',
  files: [],
  memo: '',
  steps: [],
  status: 'applied',
  right: null,
  logo: { kind: 'wordmark', text: '두', bg: '#2A3828', fg: '#E8EEE8' },
};

const LONG_URL = `https://example.com/${'a'.repeat(300)}`;

const detail: MyApplicationDetail = {
  id: 42,
  recruitmentId: 7,
  recruitmentTitle: '봄 신입 모집',
  recruitmentStatus: 'OPEN',
  clubId: 3,
  clubName: '두잉',
  questions: ['자기소개를 해 주세요', '포트폴리오 링크'],
  answers: ['줄1\n줄2', LONG_URL],
  status: 'SUBMITTED',
  interview: null,
  submittedAt: '2026-06-01T01:00:00Z',
  interviewAvailabilityCount: 0,
  availabilityDeadline: null,
  useInterview: false,
};

describe('ApplyDetailModal — 지원서 답변 표시', () => {
  it('주관식 답변의 줄바꿈을 보존하고 공백 없는 긴 URL 은 줄 안에서 접는다', () => {
    render(
      <ToastProvider>
        <ApplyDetailModal app={app} detail={detail} onClose={vi.fn()} />
      </ToastProvider>,
    );

    // 원문 \n 확인은 수정 전에도 통과한다(React 가 \n 을 DOM 에 그대로 둠) — 화면 줄바꿈의 실제 가드는 아래 whitespace-pre-wrap 단언이다.
    const multilineAnswer = screen.getByText('줄1 줄2');
    expect(multilineAnswer.textContent).toBe('줄1\n줄2');
    expect(multilineAnswer).toHaveClass('whitespace-pre-wrap', '[overflow-wrap:anywhere]');
    expect(screen.getByText(LONG_URL)).toHaveClass('whitespace-pre-wrap', '[overflow-wrap:anywhere]');
    expect(screen.getByText('Q2. 포트폴리오 링크')).toHaveClass('[overflow-wrap:anywhere]');
    // 한 줄 행(지원일)은 그대로 둔다.
    expect(screen.getByText(app.appliedAt)).not.toHaveClass('whitespace-pre-wrap');
  });
});
