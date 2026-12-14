import { describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import { ApplyProgressPanel } from '@/app/apply/[recruitmentId]/_components/ApplyProgressPanel';
import type { DraftAnswer, RecruitmentQuestionItem } from '@duing/types';

const QUESTIONS: RecruitmentQuestionItem[] = [
  { id: 'q1', text: '지원 동기는?', type: 'TEXT', required: true, choices: [] },
  { id: 'q2', text: '주 활동 요일은?', type: 'SINGLE_CHOICE', required: true, choices: [{ id: 'mon', label: '월요일' }] },
  { id: 'q3', text: '하고 싶은 말', type: 'TEXT', required: false, choices: [] },
];

function renderPanel(overrides: { answers?: DraftAnswer[]; fieldErrorCount?: number; isClosed?: boolean; onJump?: (id: string) => void } = {}) {
  const onJump = overrides.onJump ?? vi.fn();
  render(
    <>
      <form id="apply-form" onSubmit={(event) => event.preventDefault()} />
      <button type="button" id="q-q2" tabIndex={-1}>
        주 활동 요일 그룹
      </button>
      <ApplyProgressPanel
        questions={QUESTIONS}
        answers={overrides.answers ?? [{ questionId: 'q1', values: ['열정'] }]}
        fieldErrorCount={overrides.fieldErrorCount ?? 0}
        isClosed={overrides.isClosed ?? false}
        formId="apply-form"
        submitDisabled={false}
        isSubmitting={false}
        onJumpToQuestion={onJump}
      />
    </>,
  );
  return { onJump };
}

describe('ApplyProgressPanel', () => {
  it('답한 수를 진행 막대와 글로 보여 주고, 남은 필수 안내를 띄운다', () => {
    renderPanel();
    const panel = screen.getByRole('region', { name: '작성 현황' });
    const bar = within(panel).getByRole('progressbar', { name: '답한 문항' });
    expect(bar).toHaveAttribute('aria-valuenow', '1');
    expect(bar).toHaveAttribute('aria-valuemax', '3');
    expect(within(panel).getByText('필수 문항 1개가 남았어요')).toBeInTheDocument();
    expect(within(panel).getByText('필수 1개 남음')).toBeInTheDocument();
    // 요약 버튼의 두 줄은 접근 이름에서 쉼표로 나뉜다 — '답함필수' 처럼 붙지 않게.
    // 쉼표 뒤 공백은 선택: jsdom(dom-accessibility-api)은 요소 끝 공백을 잘라 낸다. 구분은 쉼표가 맡는다.
    expect(within(panel).getByRole('button', { name: /작성 현황 보기/ })).toHaveAccessibleName(
      /^작성 현황 보기, ?1 \/ 3 답함, ?필수 1개 남음$/,
    );
  });

  it('문항 목록은 질문 전문과 상태를 담고, 다음에 쓸 문항을 표시한다', () => {
    renderPanel();
    expect(screen.getByRole('button', { name: /지원 동기는\?, 답함/ })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /주 활동 요일은\?, 다음에 쓸 문항/ })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /하고 싶은 말, 아직 안 씀/ })).toBeInTheDocument();
    // 상태와 '선택' 표기는 접근 이름에서 쉼표로 나뉜다 — '아직 안 씀선택' 처럼 붙지 않게(쉼표 뒤 공백은 jsdom 이 잘라 낸다).
    expect(screen.getByRole('button', { name: /하고 싶은 말/ })).toHaveAccessibleName(/^하고 싶은 말, 아직 안 씀, ?선택$/);
    expect(screen.getByRole('button', { name: /지원 동기는\?/ })).toHaveAccessibleName('지원 동기는?, 답함');
  });

  it('필드 오류가 있으면 확인할 문항 수를 알린다', () => {
    renderPanel({ answers: [], fieldErrorCount: 2 });
    expect(screen.getByText('확인이 필요한 문항이 2개 있어요')).toBeInTheDocument();
  });

  it('마감이면 안내 줄을 숨긴다', () => {
    renderPanel({ isClosed: true });
    expect(screen.queryByText('필수 문항 1개가 남았어요')).not.toBeInTheDocument();
    expect(screen.queryByText('필수 1개 남음')).not.toBeInTheDocument();
  });

  it('레일 문항을 누르면 그 문항으로 이동을 요청한다', async () => {
    const user = userEvent.setup();
    const { onJump } = renderPanel();
    await user.click(screen.getByRole('button', { name: /주 활동 요일은\?, 다음에 쓸 문항/ }));
    expect(onJump).toHaveBeenCalledWith('q2');
  });

  it('제출 버튼은 하나뿐이고 바깥 form 에 연결된다', () => {
    renderPanel();
    const [submit, ...rest] = screen.getAllByRole('button', { name: '지원서 제출하기' });
    expect(rest).toHaveLength(0);
    expect(submit).toHaveAttribute('type', 'submit');
    expect(submit).toHaveAttribute('form', 'apply-form');
  });

  it('모바일 요약 버튼으로 시트를 열고, 문항을 고르면 시트가 닫힌 뒤 그 문항으로 포커스를 보낸다', async () => {
    const user = userEvent.setup();
    const onJump = vi.fn((questionId: string) => document.getElementById(`q-${questionId}`)?.focus());
    renderPanel({ onJump });

    await user.click(screen.getByRole('button', { name: /작성 현황 보기/ }));
    const sheet = await screen.findByRole('dialog', { name: '작성 현황' });
    await user.click(within(sheet).getByRole('button', { name: /주 활동 요일은\?/ }));

    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    // 이동은 회수 history.back() 의 popstate(또는 폴백) 뒤 다음 프레임에 일어난다.
    await waitFor(() => expect(document.getElementById('q-q2')).toHaveFocus());
    expect(onJump).toHaveBeenCalledWith('q2');
  });
});
