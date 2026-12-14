import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import { hasPendingSelfTraversal } from '@/app/_lib/backDismiss';
import { ApplyProgressPanel } from '@/app/apply/[recruitmentId]/_components/ApplyProgressPanel';
import type { DraftAnswer, RecruitmentQuestionItem } from '@duing/types';

const QUESTIONS: RecruitmentQuestionItem[] = [
  { id: 'q1', text: '지원 동기는?', type: 'TEXT', required: true, choices: [] },
  { id: 'q2', text: '주 활동 요일은?', type: 'SINGLE_CHOICE', required: true, choices: [{ id: 'mon', label: '월요일' }] },
  { id: 'q3', text: '하고 싶은 말', type: 'TEXT', required: false, choices: [] },
];

type RenderPanelOptions = {
  questions?: RecruitmentQuestionItem[];
  answers?: DraftAnswer[];
  fieldErrorQuestionIds?: ReadonlySet<string>;
  closedLabel?: string | null;
  submitDisabled?: boolean;
  onJump?: (id: string) => void;
};

function renderPanel(overrides: RenderPanelOptions = {}) {
  const onJump = overrides.onJump ?? vi.fn();
  const view = render(
    <>
      <form id="apply-form" onSubmit={(event) => event.preventDefault()} />
      <button type="button" id="q-q2" tabIndex={-1}>
        주 활동 요일 그룹
      </button>
      <ApplyProgressPanel
        questions={overrides.questions ?? QUESTIONS}
        answers={overrides.answers ?? [{ questionId: 'q1', values: ['열정'] }]}
        fieldErrorQuestionIds={overrides.fieldErrorQuestionIds ?? new Set()}
        closedLabel={overrides.closedLabel ?? null}
        formId="apply-form"
        submitDisabled={overrides.submitDisabled ?? false}
        isSubmitting={false}
        onJumpToQuestion={onJump}
      />
    </>,
  );
  return { onJump, unmount: view.unmount };
}

const DESKTOP_QUERY = '(min-width: 1024px)';

type MediaChangeListener = (event: { matches: boolean }) => void;

/** jsdom 에는 matchMedia 가 없다 — 1024px 이상 여부를 바꾸며 change 를 보낼 수 있게 스텁한다(afterEach 가 걷는다). */
function stubDesktopMediaQuery() {
  let desktopMatches = false;
  const changeListeners = new Set<MediaChangeListener>();
  Object.defineProperty(window, 'matchMedia', {
    configurable: true,
    writable: true,
    value: (query: string) => ({
      get matches() {
        return query === DESKTOP_QUERY && desktopMatches;
      },
      media: query,
      onchange: null,
      addListener: () => undefined,
      removeListener: () => undefined,
      addEventListener: (_type: string, listener: MediaChangeListener) => {
        if (query === DESKTOP_QUERY) changeListeners.add(listener);
      },
      removeEventListener: (_type: string, listener: MediaChangeListener) => {
        changeListeners.delete(listener);
      },
      dispatchEvent: () => false,
    }),
  });
  return {
    changeDesktop(nextMatches: boolean) {
      desktopMatches = nextMatches;
      act(() => {
        changeListeners.forEach((listener) => listener({ matches: nextMatches }));
      });
    },
  };
}

// 시트 닫힘의 회수 history.back() 을 붙잡아 popstate 가 오지 않는 닫힘을 만든다. 붙잡은 back 은 backDismiss 에
// 자기 유발 이동 수(selfTraversals) 하나와 회수 못 한 히스토리 엔트리를 남긴다 — 놓아(진짜 back) 둘 다 비운다.
// 이 파일의 목 테스트는 시트를 한 번만 닫는다(붙잡는 back 은 하나).
let reclaimBackHeld = false;

function holdReclaimBack() {
  vi.spyOn(window.history, 'back').mockImplementation(() => {
    // 붙잡은 back 이 둘이면 afterEach 는 하나만 놓는다 — 두 번째 붙잡기는 여기서 바로 실패시킨다.
    expect(reclaimBackHeld).toBe(false);
    reclaimBackHeld = true;
  });
}

function releaseReclaimBack() {
  reclaimBackHeld = false;
  History.prototype.back.call(window.history);
}

// 회수 history.back() 은 닫힘 정리가 건 마이크로태스크에서 나간다 — 브라우저는 Radix 닫힘 포커스(setTimeout(0))보다 먼저 돌리지만,
// 동기 테스트에서는 테스트가 끝날 때까지 밀린다. 고른 직후 흘려 보내 브라우저 순서(회수 back → 닫힘 포커스)를 만든다.
async function flushReclaimBack() {
  await act(async () => {});
}

// 오버레이 마커 없는 페이지 엔트리로 돌아올 때까지 기다린다 — 회수·건너뛰기 popstate 가 다음 테스트에 닿지 않게.
async function waitForPageEntry() {
  await waitFor(() => expect(window.history.state?.__overlayToken).toBeUndefined(), { timeout: 5000 });
}

// '다시 열면' 테스트는 backDismiss 의 건너뛰기 예산(skipBudget, 상한 10)을 1씩 쓴다 — 이런 테스트가 10개를 넘으면 격리가 깨진다.
afterEach(async () => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  Reflect.deleteProperty(window, 'matchMedia');
  // 다시 연 시트가 그 위에 있으면 죽은 엔트리 건너뛰기 back 이 이어지고, 그 popstate 가 열린 시트도 닫는다.
  if (reclaimBackHeld) {
    releaseReclaimBack();
    await waitForPageEntry();
  }
  // 시트를 연 채 끝난 테스트는 언마운트가 회수 back 을 건다 — RTL 자동 cleanup 은 이 훅 뒤라 여기서 먼저 내리고 기다린다.
  cleanup();
  await waitForPageEntry();
}, 15_000); // 대기 두 번(각 5초)이 기본 훅 시간 10초에 걸리지 않게

describe('ApplyProgressPanel', () => {
  it('답한 수를 진행 막대와 글로 보여 주고, 남은 필수 안내를 띄운다', () => {
    renderPanel();
    const panel = screen.getByRole('region', { name: '작성 현황' });
    const bar = within(panel).getByRole('progressbar', { name: '답한 문항' });
    expect(bar).toHaveAttribute('aria-valuenow', '1');
    expect(bar).toHaveAttribute('aria-valuemax', '3');
    expect(bar).toHaveAttribute('aria-valuetext', '3문항 중 1문항 답함');
    expect(within(panel).getByText('필수 문항 1개가 남았어요')).toBeInTheDocument();
    expect(within(panel).getByText('필수 1개 남음')).toBeInTheDocument();
    // 요약 버튼의 두 줄은 접근 이름에서 쉼표로 나뉜다 — '답함필수' 처럼 붙지 않게.
    // 쉼표 뒤 공백은 선택: jsdom(dom-accessibility-api)은 요소 끝 공백을 잘라 낸다. 구분은 쉼표가 맡는다.
    expect(within(panel).getByRole('button', { name: /작성 현황 보기/ })).toHaveAccessibleName(
      /^작성 현황 보기, ?3문항 중 1문항 답함, ?필수 1개 남음$/,
    );
  });

  it('보이는 \'1 / 3 답함\' 은 보조기술에서 숨기고, 같은 자리(모바일 바·레일·시트 머리)에 문장으로 읽힐 글을 둔다', async () => {
    const user = userEvent.setup();
    renderPanel();
    const panel = screen.getByRole('region', { name: '작성 현황' });
    const expectSpokenAsSentence = (speech: HTMLElement) => {
      expect(speech).toHaveClass('sr-only');
      const visibleCount = speech.parentElement?.querySelector('[aria-hidden="true"]');
      expect(visibleCount).toHaveTextContent(/^1 \/ 3 답함$/);
    };
    // 모바일 바·레일 — 시트는 아직 닫혀 있다.
    const barAndRailSpeeches = within(panel).getAllByText('3문항 중 1문항 답함');
    expect(barAndRailSpeeches).toHaveLength(2);
    barAndRailSpeeches.forEach(expectSpokenAsSentence);

    await user.click(screen.getByRole('button', { name: /작성 현황 보기/ }));
    const sheet = await screen.findByRole('dialog', { name: '작성 현황' });
    expectSpokenAsSentence(within(sheet).getByText('3문항 중 1문항 답함'));
    expect(within(sheet).getByRole('progressbar', { name: '답한 문항' })).toHaveAttribute(
      'aria-valuetext',
      '3문항 중 1문항 답함',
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

  it('답한 문항도 오류에 걸렸으면(예: 글자 수 상한 초과) 답함이 아니라 확인 필요로 읽힌다', () => {
    renderPanel({ answers: [{ questionId: 'q1', values: ['열정'] }], fieldErrorQuestionIds: new Set(['q1']) });
    expect(screen.getByRole('button', { name: /^지원 동기는\?/ })).toHaveAccessibleName('지원 동기는?, 확인 필요');
  });

  it('필드 오류가 있으면 확인할 문항 수를 알린다', () => {
    renderPanel({ answers: [], fieldErrorQuestionIds: new Set(['q1', 'q2']) });
    expect(screen.getByText('확인이 필요한 문항이 2개 있어요')).toBeInTheDocument();
  });

  it('오류 문항은 레일·시트에서 \'!\' 표시와 \'확인 필요\' 로 바뀌고, 다음에 쓸 문항이어도 강조하지 않는다', async () => {
    const user = userEvent.setup();
    // q1 은 미답이라 순서상 '다음에 쓸 문항'이지만 오류가 우선한다.
    renderPanel({ answers: [], fieldErrorQuestionIds: new Set(['q1']) });
    const expectErrorRow = (row: HTMLElement) => {
      expect(row).toHaveAccessibleName('지원 동기는?, 확인 필요');
      expect(row).not.toHaveClass('bg-sage-tint');
      expect(row).not.toHaveClass('font-semibold');
      const mark = row.firstElementChild;
      expect(mark).toHaveAttribute('aria-hidden', 'true');
      expect(mark).toHaveTextContent(/^!$/);
      expect(mark).toHaveClass('size-[22px]', 'bg-coral-deep', 'text-paper', 'font-bold');
    };
    expectErrorRow(screen.getByRole('button', { name: /^지원 동기는\?/ }));
    expect(screen.getByRole('button', { name: /주 활동 요일은\?/ })).toHaveAccessibleName('주 활동 요일은?, 아직 안 씀');

    await user.click(screen.getByRole('button', { name: /작성 현황 보기/ }));
    const sheet = await screen.findByRole('dialog', { name: '작성 현황' });
    expectErrorRow(within(sheet).getByRole('button', { name: /^지원 동기는\?/ }));
  });

  it('마감이면 남은 문항 안내 대신 마감 사유를 두고, 모바일 요약의 둘째 줄은 숨긴다', () => {
    renderPanel({ closedLabel: '모집 마감' });
    expect(screen.getByText('모집 마감 — 임시저장과 제출을 할 수 없어요')).toBeInTheDocument();
    expect(screen.queryByText('필수 문항 1개가 남았어요')).not.toBeInTheDocument();
    expect(screen.queryByText('필수 1개 남음')).not.toBeInTheDocument();
  });

  it('시작 전이면 시작 전 사유를 둔다', () => {
    renderPanel({ closedLabel: '모집 시작 전' });
    expect(screen.getByText('모집 시작 전 — 임시저장과 제출을 할 수 없어요')).toBeInTheDocument();
  });

  it('마감이면 시트에도 남은 문항 안내 대신 마감 사유를 둔다', async () => {
    const user = userEvent.setup();
    renderPanel({ closedLabel: '모집 마감' });
    await user.click(screen.getByRole('button', { name: /작성 현황 보기/ }));
    const sheet = await screen.findByRole('dialog', { name: '작성 현황' });
    // 어절 단위 줄바꿈 — 좁은 시트에서 '없어/요' 처럼 한 음절만 넘어가지 않게.
    expect(within(sheet).getByText('모집 마감 — 임시저장과 제출을 할 수 없어요')).toHaveClass('break-keep');
    expect(within(sheet).queryByText('필수 문항 1개가 남았어요')).not.toBeInTheDocument();
  });

  it('시트 제목은 공용 SheetTitle 기본 크기를 쓴다', async () => {
    const user = userEvent.setup();
    renderPanel();
    await user.click(screen.getByRole('button', { name: /작성 현황 보기/ }));
    const sheet = await screen.findByRole('dialog', { name: '작성 현황' });
    const title = within(sheet).getByRole('heading', { name: '작성 현황' });
    expect(title).toHaveClass('flex-1', 'text-base', 'font-semibold');
    expect(title).not.toHaveClass('text-lg');
    expect(title).not.toHaveClass('font-bold');
  });

  // 400% 확대(320×256)·휴대폰 가로에서 고정 바 둘이 화면 절반을 덮는다 — 1024 미만 그리고 높이 400 이하에서만 흐름에 둔다.
  it('하단 바는 짧은 화면에서만 고정을 푼다', () => {
    renderPanel();
    expect(screen.getByRole('region', { name: '작성 현황' })).toHaveClass(
      'fixed',
      'lg:sticky',
      'max-lg:[@media(max-height:400px)]:static',
    );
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

  it('시트 머리(닫기 버튼·진행 막대)는 목록과 함께 스크롤되지 않게 sticky 감싸개 안에 있다', async () => {
    const user = userEvent.setup();
    renderPanel();
    await user.click(screen.getByRole('button', { name: /작성 현황 보기/ }));
    const sheet = await screen.findByRole('dialog', { name: '작성 현황' });
    const header = within(sheet).getByRole('button', { name: '닫기' }).closest('.sticky');
    expect(header).not.toBeNull();
    expect(header).toContainElement(within(sheet).getByRole('progressbar', { name: '답한 문항' }));
    expect(header).not.toContainElement(within(sheet).getByRole('list'));
  });

  it('시트를 닫기 버튼으로 닫으면 열기 버튼으로 포커스가 돌아간다', async () => {
    const user = userEvent.setup();
    const { onJump } = renderPanel();
    const openButton = screen.getByRole('button', { name: /작성 현황 보기/ });
    await user.click(openButton);
    const sheet = await screen.findByRole('dialog', { name: '작성 현황' });
    await user.click(within(sheet).getByRole('button', { name: '닫기' }));

    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    await waitFor(() => expect(openButton).toHaveFocus());
    expect(onJump).not.toHaveBeenCalled();
  });

  it('회수 popstate 가 오지 않으면 400ms 폴백 뒤 다음 프레임에 이동한다', async () => {
    // history.back 을 막아 popstate 가 오지 않는 닫힘을 만든다 — popstate 경로와 구별하려고 400ms 전에는 불리지 않았음을 본다.
    holdReclaimBack();
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'requestAnimationFrame', 'cancelAnimationFrame'] });
    const onJump = vi.fn();
    renderPanel({ onJump });

    fireEvent.click(screen.getByRole('button', { name: /작성 현황 보기/ }));
    const sheet = screen.getByRole('dialog', { name: '작성 현황' });
    fireEvent.click(within(sheet).getByRole('button', { name: /주 활동 요일은\?/ }));
    await flushReclaimBack();
    // Radix 는 닫힘 정리에서 setTimeout(0) 으로 onCloseAutoFocus 를 부른다.
    act(() => {
      vi.advanceTimersByTime(399);
    });
    expect(onJump).not.toHaveBeenCalled();
    act(() => {
      vi.advanceTimersByTime(50);
    });
    expect(onJump).toHaveBeenCalledWith('q2');
  });

  it('회수 popstate 가 오면 400ms 폴백을 기다리지 않고 그 다음 프레임에 고른 문항으로 포커스를 보낸다', async () => {
    // 회수 back 을 붙잡았다가 놓아 popstate 가 오는 때를 정한다(jsdom 의 이동 태스크도 가짜 setTimeout 을 탄다).
    holdReclaimBack();
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'requestAnimationFrame', 'cancelAnimationFrame'] });
    const onJump = vi.fn((questionId: string) => document.getElementById(`q-${questionId}`)?.focus());
    renderPanel({ onJump });

    fireEvent.click(screen.getByRole('button', { name: /작성 현황 보기/ }));
    const sheet = screen.getByRole('dialog', { name: '작성 현황' });
    fireEvent.click(within(sheet).getByRole('button', { name: /주 활동 요일은\?/ }));
    await flushReclaimBack();
    // 닫힘 포커스(Radix 의 setTimeout(0))는 지났지만 popstate 가 아직 없다 — 폴백을 기다리는 중이라 이동하지 않았다.
    act(() => {
      vi.advanceTimersByTime(50);
    });
    expect(onJump).not.toHaveBeenCalled();

    act(() => {
      releaseReclaimBack();
      vi.advanceTimersByTime(1);
    });
    // popstate 는 왔고, 스크롤 복원 뒤로 미루는 다음 프레임 전이다.
    expect(onJump).not.toHaveBeenCalled();
    act(() => {
      vi.advanceTimersByTime(16);
    });
    expect(onJump).toHaveBeenCalledWith('q2');
    expect(document.getElementById('q-q2')).toHaveFocus();
  });

  it('닫힘 애니메이션 중(회수 popstate 가 이미 지나간 뒤) 다른 문항을 고르면 400ms 를 기다리지 않고 다음 프레임에 그 문항으로 이동한다', async () => {
    // jsdom 에는 애니메이션이 없다 — 시트 내용의 animationName 을 열림·닫힘마다 다르게 돌려 Radix Presence 가 animationend 까지 시트를 남기게 한다.
    const realGetComputedStyle = window.getComputedStyle.bind(window);
    vi.spyOn(window, 'getComputedStyle').mockImplementation((element, pseudoElement) => {
      const styles = realGetComputedStyle(element, pseudoElement);
      if (element.getAttribute('role') !== 'dialog') return styles;
      return new Proxy(styles, {
        get(target, property) {
          if (property === 'animationName') return element.getAttribute('data-state') === 'closed' ? 'exit' : 'enter';
          const value: unknown = Reflect.get(target, property);
          return typeof value === 'function' ? value.bind(target) : value;
        },
      });
    });
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'requestAnimationFrame', 'cancelAnimationFrame'] });
    const onJump = vi.fn();
    renderPanel({ onJump });

    fireEvent.click(screen.getByRole('button', { name: /작성 현황 보기/ }));
    const sheet = screen.getByRole('dialog', { name: '작성 현황' });
    fireEvent.click(within(sheet).getByRole('button', { name: /주 활동 요일은\?/ }));
    await flushReclaimBack();
    expect(hasPendingSelfTraversal()).toBe(true);
    // 그 popstate 가 돌아온다(jsdom 의 이동 태스크도 가짜 setTimeout 을 탄다) — 시트는 아직 닫히는 중이다.
    act(() => {
      vi.advanceTimersByTime(1);
    });
    expect(hasPendingSelfTraversal()).toBe(false);
    expect(sheet).toHaveAttribute('data-state', 'closed');
    expect(sheet).toBeInTheDocument();

    fireEvent.click(within(sheet).getByRole('button', { name: /하고 싶은 말/ }));
    // jsdom 에는 AnimationEvent 가 없어 fireEvent.animationEnd 의 animationName 이 버려진다 — 이름을 직접 단다.
    const exitAnimationEnd = new Event('animationend');
    Object.defineProperty(exitAnimationEnd, 'animationName', { value: 'exit' });
    fireEvent(sheet, exitAnimationEnd);
    expect(sheet).not.toBeInTheDocument();
    // 닫힘 포커스(Radix 의 setTimeout(0)) 뒤 다음 프레임 — 기다릴 popstate 가 없어 폴백(400ms)을 타지 않는다.
    act(() => {
      vi.advanceTimersByTime(20);
    });
    expect(onJump).toHaveBeenCalledTimes(1);
    expect(onJump).toHaveBeenCalledWith('q3');
  });

  it('시트에서 고른 직후 패널이 언마운트되면 시간이 흘러도 이동하지 않는다', () => {
    holdReclaimBack();
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'requestAnimationFrame', 'cancelAnimationFrame'] });
    const onJump = vi.fn();
    const { unmount } = renderPanel({ onJump });

    fireEvent.click(screen.getByRole('button', { name: /작성 현황 보기/ }));
    const sheet = screen.getByRole('dialog', { name: '작성 현황' });
    fireEvent.click(within(sheet).getByRole('button', { name: /주 활동 요일은\?/ }));
    // Radix 의 setTimeout(0)(onCloseAutoFocus)이 돌기 전에 내린다 — 언마운트 정리 뒤에 대기가 새로 걸리는 순서.
    unmount();
    act(() => {
      vi.advanceTimersByTime(2000);
    });
    expect(onJump).not.toHaveBeenCalled();
  });

  it.each([
    ['폴백 타이머 대기 중', 100],
    ['폴백 뒤 다음 프레임 대기 중', 400],
  ])('%s에 패널이 언마운트되면 이동하지 않는다', async (_caseName, elapsedMs) => {
    // 언마운트 정리가 걸려 있는 리스너·타이머·프레임을 걷는지 본다(위 테스트는 고른 문항을 버리는 쪽만 본다).
    holdReclaimBack();
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'requestAnimationFrame', 'cancelAnimationFrame'] });
    const onJump = vi.fn();
    const { unmount } = renderPanel({ onJump });

    fireEvent.click(screen.getByRole('button', { name: /작성 현황 보기/ }));
    const sheet = screen.getByRole('dialog', { name: '작성 현황' });
    fireEvent.click(within(sheet).getByRole('button', { name: /주 활동 요일은\?/ }));
    await flushReclaimBack();
    act(() => {
      vi.advanceTimersByTime(elapsedMs);
    });
    unmount();
    act(() => {
      vi.advanceTimersByTime(2000);
    });
    expect(onJump).not.toHaveBeenCalled();
  });

  it('시트를 연 채 1024px 이상으로 넓어지면 시트를 닫고 레일 문항 목록의 첫 버튼으로 포커스를 보낸다', async () => {
    // 열기 버튼은 데스크톱에서 lg:hidden 이라 그리로 돌려보내면 포커스가 body 로 빠진다.
    const viewport = stubDesktopMediaQuery();
    const user = userEvent.setup();
    const { onJump } = renderPanel();
    await user.click(screen.getByRole('button', { name: /작성 현황 보기/ }));
    await screen.findByRole('dialog', { name: '작성 현황' });

    viewport.changeDesktop(true);

    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    const railList = within(screen.getByRole('region', { name: '작성 현황' })).getByRole('list');
    await waitFor(() => expect(within(railList).getAllByRole('button')[0]).toHaveFocus());
    expect(onJump).not.toHaveBeenCalled();
  });

  it('1024px 미만으로 좁아지는 change 는 시트를 닫지 않고, 닫기 버튼으로 닫으면 열기 버튼으로 돌아간다', async () => {
    const viewport = stubDesktopMediaQuery();
    const user = userEvent.setup();
    renderPanel();
    const openButton = screen.getByRole('button', { name: /작성 현황 보기/ });
    await user.click(openButton);
    const sheet = await screen.findByRole('dialog', { name: '작성 현황' });

    viewport.changeDesktop(false);
    expect(screen.getByRole('dialog', { name: '작성 현황' })).toBeInTheDocument();

    await user.click(within(sheet).getByRole('button', { name: '닫기' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    await waitFor(() => expect(openButton).toHaveFocus());
  });

  it('시트에서 문항을 고른 직후(이동 대기 중) 1024px 이상으로 넓어지면 고른 문항으로 포커스가 간다', () => {
    const viewport = stubDesktopMediaQuery();
    holdReclaimBack();
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'requestAnimationFrame', 'cancelAnimationFrame'] });
    const onJump = vi.fn((questionId: string) => document.getElementById(`q-${questionId}`)?.focus());
    renderPanel({ onJump });

    fireEvent.click(screen.getByRole('button', { name: /작성 현황 보기/ }));
    const sheet = screen.getByRole('dialog', { name: '작성 현황' });
    fireEvent.click(within(sheet).getByRole('button', { name: /주 활동 요일은\?/ }));
    // 닫힘 포커스(Radix 의 setTimeout(0))가 돌기 전에 넓어진다 — 그때 이미 데스크톱 폭이어도 대기 중 이동이 우선이다.
    viewport.changeDesktop(true);
    act(() => {
      vi.advanceTimersByTime(450);
    });

    expect(onJump).toHaveBeenCalledWith('q2');
    expect(document.getElementById('q-q2')).toHaveFocus();
  });

  it.each([
    ['닫힘 포커스 전(고른 문항만 대기)', 0],
    ['폴백 타이머 대기 중', 100],
    ['폴백 뒤 다음 프레임 대기 중', 400],
  ])('%s에 시트를 다시 열면 시간이 흘러도 앞서 고른 문항으로 이동하지 않는다', async (_caseName, elapsedMs) => {
    holdReclaimBack();
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'requestAnimationFrame', 'cancelAnimationFrame'] });
    const onJump = vi.fn();
    renderPanel({ onJump });

    fireEvent.click(screen.getByRole('button', { name: /작성 현황 보기/ }));
    fireEvent.click(within(screen.getByRole('dialog', { name: '작성 현황' })).getByRole('button', { name: /주 활동 요일은\?/ }));
    await flushReclaimBack();
    act(() => {
      vi.advanceTimersByTime(elapsedMs);
    });
    fireEvent.click(screen.getByRole('button', { name: /작성 현황 보기/ }));
    expect(screen.getByRole('dialog', { name: '작성 현황' })).toBeInTheDocument();
    act(() => {
      vi.advanceTimersByTime(2000);
    });
    expect(onJump).not.toHaveBeenCalled();
  });

  it('문항이 없으면 요약 버튼·진행 막대·문항 목록 없이 제출 버튼만 둔다', () => {
    renderPanel({ questions: [], answers: [] });
    expect(screen.queryByRole('button', { name: /작성 현황 보기/ })).not.toBeInTheDocument();
    expect(screen.queryByRole('progressbar')).not.toBeInTheDocument();
    expect(screen.queryByRole('list')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: '지원서 제출하기' })).toBeEnabled();
  });

  it('submitDisabled 면 제출 버튼이 비활성이다', () => {
    renderPanel({ submitDisabled: true });
    expect(screen.getByRole('button', { name: '지원서 제출하기' })).toBeDisabled();
  });
});
