import { describe, expect, it, vi } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import { FOCUS_SCROLL_MARGIN_CLASS as APPLY_FOCUS_SCROLL_MARGIN_CLASS } from '@/app/apply/[recruitmentId]/_components/ApplyAnswersStep';
import { FOCUS_SCROLL_MARGIN_CLASS, ProgressRail } from '@/components/progress/ProgressRail';
import type { ProgressRailItem, ProgressRailItemStatus } from '@/components/progress/ProgressRail';

const STATUS_LABELS: Record<ProgressRailItemStatus, string> = {
  error: '확인 필요',
  done: '다 채움',
  next: '다음에 채울 섹션',
  todo: '아직 안 채움',
};

const ITEMS: ProgressRailItem[] = [
  { id: 'basic', label: '기본 정보', status: 'done', trailing: '완료' },
  { id: 'review', label: '심사 자료', status: 'next', trailing: '3개 남음' },
];

type RenderRailOptions = { blockedMessage?: string | null; onJumpToItem?: (itemId: string) => void };

function renderRail({ blockedMessage = null, onJumpToItem = vi.fn() }: RenderRailOptions = {}) {
  render(
    <>
      <form id="registration-form" onSubmit={(event) => event.preventDefault()} />
      <ProgressRail
        items={ITEMS}
        statusLabels={STATUS_LABELS}
        doneCount={1}
        countSuffix="완료"
        progressLabel="완료한 섹션"
        progressSpeech="2개 섹션 중 1개 완료"
        guidance={{ long: '남은 섹션 1개를 채워 주세요', short: '1개 섹션 남음', tone: 'pending' }}
        blockedMessage={blockedMessage}
        formId="registration-form"
        submitLabel="신청서 제출"
        submitDisabled={false}
        isSubmitting={false}
        onJumpToItem={onJumpToItem}
      />
    </>,
  );
  return { onJumpToItem };
}

describe('ProgressRail — 항목 일반화', () => {
  it('항목 꼬리 글을 보이고, 접근 이름에서는 상태 뒤에 쉼표로 이어 읽힌다', () => {
    renderRail();
    expect(screen.getByRole('button', { name: /^기본 정보/ })).toHaveAccessibleName(/^기본 정보, 다 채움, ?완료$/);
    expect(screen.getByRole('button', { name: /^심사 자료/ })).toHaveAccessibleName(/^심사 자료, 다음에 채울 섹션, ?3개 남음$/);
  });

  it('진행 막대·진행 수·제출 문구를 props 로 그린다', () => {
    renderRail();
    const panel = screen.getByRole('region', { name: '작성 현황' });
    const bar = within(panel).getByRole('progressbar', { name: '완료한 섹션' });
    expect(bar).toHaveAttribute('aria-valuenow', '1');
    expect(bar).toHaveAttribute('aria-valuemax', '2');
    expect(bar).toHaveAttribute('aria-valuetext', '2개 섹션 중 1개 완료');
    expect(within(panel).getAllByText('2개 섹션 중 1개 완료')).toHaveLength(2);
    const submit = screen.getByRole('button', { name: '신청서 제출' });
    expect(submit).toHaveAttribute('type', 'submit');
    expect(submit).toHaveAttribute('form', 'registration-form');
    expect(submit).not.toHaveAttribute('aria-disabled');
    expect(within(panel).getByText('남은 섹션 1개를 채워 주세요')).toBeInTheDocument();
    expect(within(panel).getByText('1개 섹션 남음')).toBeInTheDocument();
  });

  it('제출할 수 없는 사유가 있으면 안내 줄을 그 문장으로 바꾸고 모바일 요약의 둘째 줄을 숨긴다', () => {
    renderRail({ blockedMessage: '지금은 신청할 수 없어요' });
    expect(screen.getByText('지금은 신청할 수 없어요')).toHaveClass('text-coral-deep');
    expect(screen.queryByText('1개 섹션 남음')).toBeNull();
    expect(screen.queryByText('남은 섹션 1개를 채워 주세요')).toBeNull();
  });

  it('항목 이름은 두 줄까지 보이고 긴 영문·주소도 줄을 바꾼다 — 앞부분이 같은 긴 문항을 구분하게', () => {
    renderRail();
    const label = within(screen.getByRole('button', { name: /^기본 정보/ })).getByText('기본 정보');
    expect(label).toHaveClass('line-clamp-2', 'break-keep', '[overflow-wrap:anywhere]', 'min-w-0', 'flex-1');
    expect(label).not.toHaveClass('truncate');
  });

  it('레일 항목을 누르면 그 항목 id 로 이동을 요청한다', async () => {
    const user = userEvent.setup();
    const { onJumpToItem } = renderRail();
    await user.click(screen.getByRole('button', { name: /^심사 자료/ }));
    expect(onJumpToItem).toHaveBeenCalledWith('review');
  });
});

describe('FOCUS_SCROLL_MARGIN_CLASS', () => {
  it('고정 바 포커스 여백을 공용으로 두고, 지원서는 같은 값을 그대로 쓴다', () => {
    expect(FOCUS_SCROLL_MARGIN_CLASS).toBe('scroll-mb-28 scroll-mt-28 max-lg:[@media(max-height:400px)]:scroll-m-0');
    expect(APPLY_FOCUS_SCROLL_MARGIN_CLASS).toBe(FOCUS_SCROLL_MARGIN_CLASS);
  });
});

describe('ProgressRail — 흐린 제출(submitAriaDisabled)', () => {
  it('누를 수는 있게 두고 aria-disabled 로만 알린다 — 눌러도 폼 제출이 일어나 첫 빈 곳으로 보낼 수 있다', async () => {
    const user = userEvent.setup();
    const handleSubmit = vi.fn((event: React.FormEvent<HTMLFormElement>) => event.preventDefault());
    render(
      <>
        <form id="registration-form" onSubmit={handleSubmit} />
        <ProgressRail
          items={ITEMS}
          statusLabels={STATUS_LABELS}
          doneCount={1}
          countSuffix="완료"
          progressLabel="완료한 섹션"
          progressSpeech="2개 섹션 중 1개 완료"
          guidance={{ long: '남은 섹션 1개를 채워 주세요', short: '1개 섹션 남음', tone: 'pending' }}
          blockedMessage={null}
          formId="registration-form"
          submitLabel="신청서 제출"
          submitDisabled={false}
          submitAriaDisabled
          isSubmitting={false}
          onJumpToItem={vi.fn()}
        />
      </>,
    );
    const submit = screen.getByRole('button', { name: '신청서 제출' });
    expect(submit).toHaveAttribute('aria-disabled', 'true');
    expect(submit).not.toBeDisabled();
    await user.click(submit);
    expect(handleSubmit).toHaveBeenCalledTimes(1);
  });

  it('disabled 와 aria-disabled 를 함께 달지 않는다 — 보내는 중(disabled)이면 흐린 제출 표시는 빼고 disabled 만 둔다', () => {
    render(
      <>
        <form id="registration-form" onSubmit={(event) => event.preventDefault()} />
        <ProgressRail
          items={ITEMS}
          statusLabels={STATUS_LABELS}
          doneCount={1}
          countSuffix="완료"
          progressLabel="완료한 섹션"
          progressSpeech="2개 섹션 중 1개 완료"
          guidance={{ long: '남은 섹션 1개를 채워 주세요', short: '1개 섹션 남음', tone: 'pending' }}
          blockedMessage={null}
          formId="registration-form"
          submitLabel="신청서 제출"
          submitDisabled
          submitAriaDisabled
          isSubmitting
          onJumpToItem={vi.fn()}
        />
      </>,
    );
    const submit = screen.getByRole('button', { name: '신청서 제출' });
    expect(submit).toBeDisabled();
    expect(submit).not.toHaveAttribute('aria-disabled');
  });
});
