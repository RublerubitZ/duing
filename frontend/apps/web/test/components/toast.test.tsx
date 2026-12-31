import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, act, fireEvent } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import { ToastProvider, measureBottomInset, useToast } from '@/app/_components/toast/ToastProvider';
import { Dialog, DialogContent, DialogTitle } from '@/components/ui/dialog';
import { Sheet, SheetContent, SheetTitle } from '@/components/ui/sheet';

function Trigger({ message, durationMs }: { message: string; durationMs?: number }) {
  const { addToast } = useToast();
  return (
    <button type="button" onClick={() => addToast(message, { variant: 'error', durationMs })}>
      띄우기
    </button>
  );
}

describe('ToastProvider', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it('addToast 로 띄운 메시지를 화면에 보여준다', async () => {
    const user = userEvent.setup();
    render(
      <ToastProvider>
        <Trigger message="저장됐어요" />
      </ToastProvider>,
    );

    await user.click(screen.getByRole('button', { name: '띄우기' }));
    expect(screen.getByText('저장됐어요')).toBeInTheDocument();
  });

  it('닫기 버튼을 누르면 퇴장 전이를 거쳐 토스트가 사라진다', () => {
    vi.useFakeTimers();
    render(
      <ToastProvider>
        <Trigger message="안내 메시지" />
      </ToastProvider>,
    );

    act(() => {
      screen.getByRole('button', { name: '띄우기' }).click();
    });
    act(() => {
      screen.getByRole('button', { name: '알림 닫기' }).click();
    });

    // 즉시 언마운트하지 않고 퇴장 표시만 켠다 — CSS 가 200ms 전이를 끝낼 시간을 준다.
    expect(screen.getByRole('alert')).toHaveAttribute('data-exiting', 'true');

    act(() => {
      vi.advanceTimersByTime(200);
    });
    expect(screen.queryByText('안내 메시지')).not.toBeInTheDocument();
  });

  it('durationMs 가 지나면 자동으로 사라진다', () => {
    vi.useFakeTimers();
    render(
      <ToastProvider>
        <Trigger message="잠깐 알림" durationMs={3000} />
      </ToastProvider>,
    );

    act(() => {
      screen.getByRole('button', { name: '띄우기' }).click();
    });
    expect(screen.getByText('잠깐 알림')).toBeInTheDocument();

    act(() => {
      vi.advanceTimersByTime(3000);
    });
    expect(screen.getByRole('alert')).toHaveAttribute('data-exiting', 'true');

    act(() => {
      vi.advanceTimersByTime(200);
    });
    expect(screen.queryByText('잠깐 알림')).not.toBeInTheDocument();
  });

  it('동일 문구+variant 토스트가 이미 떠 있으면 다시 addToast 해도 추가되지 않는다(dedupe)', async () => {
    const user = userEvent.setup();
    render(
      <ToastProvider>
        <Trigger message="인터넷 연결을 확인해주세요." />
      </ToastProvider>,
    );

    await user.click(screen.getByRole('button', { name: '띄우기' }));
    await user.click(screen.getByRole('button', { name: '띄우기' }));

    expect(screen.getAllByText('인터넷 연결을 확인해주세요.')).toHaveLength(1);
  });

  it('문구가 다르면 dedupe 되지 않고 각각 표시된다', async () => {
    function TwoTriggers() {
      const { addToast } = useToast();
      return (
        <>
          <button type="button" onClick={() => addToast('안내 A', { variant: 'error' })}>
            A 띄우기
          </button>
          <button type="button" onClick={() => addToast('안내 B', { variant: 'error' })}>
            B 띄우기
          </button>
        </>
      );
    }
    const user = userEvent.setup();
    render(
      <ToastProvider>
        <TwoTriggers />
      </ToastProvider>,
    );

    await user.click(screen.getByRole('button', { name: 'A 띄우기' }));
    await user.click(screen.getByRole('button', { name: 'B 띄우기' }));

    expect(screen.getByText('안내 A')).toBeInTheDocument();
    expect(screen.getByText('안내 B')).toBeInTheDocument();
  });

  it('dedupe 로 스킵된 호출은 새 타이머를 걸지 않아 기존 토스트가 원래 durationMs 대로만 닫힌다', () => {
    vi.useFakeTimers();
    render(
      <ToastProvider>
        <Trigger message="잠깐 알림" durationMs={3000} />
      </ToastProvider>,
    );

    act(() => {
      screen.getByRole('button', { name: '띄우기' }).click();
    });
    act(() => {
      vi.advanceTimersByTime(2000);
    });
    // 2초 시점에 동일 문구로 재클릭 — dedupe 로 스킵되어야 하며, 스킵된 호출이 새 타이머를
    // 걸었다면(예: 재클릭 시점부터 다시 3000ms) 원래 타이머(총 3000ms)보다 늦게 사라진다.
    act(() => {
      screen.getByRole('button', { name: '띄우기' }).click();
    });
    act(() => {
      vi.advanceTimersByTime(999);
    });
    expect(screen.getByText('잠깐 알림')).toBeInTheDocument();

    act(() => {
      vi.advanceTimersByTime(1);
    });
    // 3000ms 시점 — 원래 타이머가 제때 퇴장을 시작했다.
    expect(screen.getByRole('alert')).toHaveAttribute('data-exiting', 'true');

    act(() => {
      vi.advanceTimersByTime(200);
    });
    expect(screen.queryByText('잠깐 알림')).not.toBeInTheDocument();
  });

  it('퇴장 중인 토스트와 같은 문구를 다시 띄우면 새 토스트가 뜬다', () => {
    vi.useFakeTimers();
    render(
      <ToastProvider>
        <Trigger message="인터넷 연결을 확인해주세요." />
      </ToastProvider>,
    );

    act(() => {
      screen.getByRole('button', { name: '띄우기' }).click();
    });
    act(() => {
      screen.getByRole('button', { name: '알림 닫기' }).click();
    });
    // 퇴장 애니메이션이 끝나기 전(200ms 이내) 같은 문구를 다시 요청 — dedupe 대상이 아니다.
    act(() => {
      screen.getByRole('button', { name: '띄우기' }).click();
    });

    const alerts = screen.getAllByRole('alert');
    expect(alerts).toHaveLength(2);
    expect(alerts.filter((alert) => alert.getAttribute('data-exiting') === 'true')).toHaveLength(1);
  });
});

// 토스트는 창의 React 트리 밖이라, 누름이 document 까지 올라가면 Radix 가 바깥 누름으로 보고 창을 닫는다.
describe('열린 창 위의 토스트를 눌러도 창이 닫히지 않는다', () => {
  const layers = {
    창: [Dialog, DialogContent, DialogTitle],
    시트: [Sheet, SheetContent, SheetTitle],
  } as const;

  async function openWithToast(layer: keyof typeof layers) {
    const [Root, Content, Title] = layers[layer];
    const onOpenChange = vi.fn();
    render(
      <ToastProvider>
        <Trigger message="저장하지 못했어요" />
        <Root open onOpenChange={onOpenChange}>
          <Content aria-describedby={undefined}>
            <Title>슬롯 추가</Title>
            <input aria-label="장소" />
          </Content>
        </Root>
      </ToastProvider>,
    );
    fireEvent.click(screen.getByText('띄우기'));
    // Radix 는 바깥 감지 리스너를 setTimeout(0) 안에서 등록한다 — 한 틱을 흘려야 실제 경로를 탄다.
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 1));
    });
    return onOpenChange;
  }

  const press = (element: HTMLElement, pointerType: 'touch' | 'mouse') => {
    fireEvent.pointerDown(element, { pointerType, button: 0 });
    fireEvent.click(element);
  };

  it.each([
    ['창', 'touch'],
    ['창', 'mouse'],
    ['시트', 'touch'],
    ['시트', 'mouse'],
  ] as const)('%s — %s', async (layer, pointerType) => {
    const onOpenChange = await openWithToast(layer);

    // 창이 열려 있는 동안 토스트는 접근성 트리에서 가려져 있어 라벨로 찾는다.
    press(screen.getByLabelText('알림 닫기'), pointerType);
    const exitingToast = screen.getByText('저장하지 못했어요').parentElement;
    expect(exitingToast).toHaveAttribute('data-exiting', 'true');
    // 카드가 누름을 흘리면 두 번째 탭이 뒤의 창 바깥에 떨어진다(jsdom 은 pointer-events 를 따르지 않아 클래스로 본다).
    expect(exitingToast).not.toHaveClass('pointer-events-none');
    // 사라지는 카드를 연달아 누른 두 번째 탭
    press(screen.getByText('저장하지 못했어요'), pointerType);
    expect(onOpenChange).not.toHaveBeenCalled();

    press(document.body, pointerType);
    expect(onOpenChange).toHaveBeenCalledWith(false);
  });

  it('적던 칸에 이어서 쓸 수 있다', async () => {
    await openWithToast('창');
    // 모달 창은 body 의 누름을 막아 둔다 — 토스트 카드는 클래스로 다시 켜지만 jsdom 에는 CSS 가 없다.
    const user = userEvent.setup({ pointerEventsCheck: 0 });
    const placeInput = screen.getByLabelText('장소');
    await user.type(placeInput, '공학관');
    await user.click(screen.getByLabelText('알림 닫기'));
    await user.keyboard(' 2201호');

    expect(placeInput).toHaveValue('공학관 2201호');
  });

  it('닫기를 연달아 눌러 둘째 누름이 사라지는 카드에 떨어져도 쓰던 칸의 초점이 남는다', async () => {
    await openWithToast('창');
    const user = userEvent.setup({ pointerEventsCheck: 0 });
    const placeInput = screen.getByLabelText('장소');
    await user.type(placeInput, '공학관');
    await user.click(screen.getByLabelText('알림 닫기'));
    await user.click(screen.getByText('저장하지 못했어요'));
    await user.keyboard(' 2201호');

    expect(placeInput).toHaveValue('공학관 2201호');
  });

  it('창 바깥을 끌다 만 터치가 남아 있어도 닫히지 않는다', async () => {
    const onOpenChange = await openWithToast('시트');

    fireEvent.pointerDown(document.body, { pointerType: 'touch', button: 0 }); // click 없이 끝난 끌기
    press(screen.getByLabelText('알림 닫기'), 'touch');

    expect(onOpenChange).not.toHaveBeenCalled();
  });
});

describe('measureBottomInset', () => {
  afterEach(() => {
    document.body.innerHTML = '';
    vi.unstubAllGlobals();
  });

  // jsdom 은 레이아웃을 계산하지 않아 getBoundingClientRect 가 항상 0 이다 — 실제 값을 심어 검증한다.
  function addBar(top: number, height: number) {
    const bar = document.createElement('div');
    bar.setAttribute('data-bottom-bar', '');
    bar.getBoundingClientRect = () => ({ top, height, bottom: top + height }) as DOMRect;
    document.body.appendChild(bar);
    return bar;
  }

  it('하단 바가 없으면 0 이다', () => {
    vi.stubGlobal('innerHeight', 800);
    expect(measureBottomInset()).toBe(0);
  });

  it('하단 바 중 가장 위에 있는 것을 기준으로 삼는다', () => {
    vi.stubGlobal('innerHeight', 800);
    addBar(744, 56); // 탭바
    addBar(600, 144); // 그 위에 겹쳐 뜬 예약 액션 바
    expect(measureBottomInset()).toBe(200);
  });

  it('화면에 그려지지 않은 바(높이 0)는 무시한다', () => {
    vi.stubGlobal('innerHeight', 800);
    addBar(744, 56);
    addBar(0, 0); // md:hidden 등으로 꺼진 바
    expect(measureBottomInset()).toBe(56);
  });

  it('닫히는 중인 창은 무시한다 — 결과 토스트가 창 위에 떴다가 아래로 떨어지지 않게', () => {
    vi.stubGlobal('innerHeight', 800);
    addBar(744, 56);
    addBar(300, 200).setAttribute('data-state', 'closed');
    expect(measureBottomInset()).toBe(56);
  });

  it('키보드가 하단 바보다 많이 가리면 키보드 높이를 쓴다', () => {
    vi.stubGlobal('innerHeight', 800);
    addBar(744, 56);
    vi.stubGlobal('visualViewport', { height: 500, offsetTop: 0 });
    expect(measureBottomInset()).toBe(300);
  });

  it('visualViewport 가 없는 환경에서도 하단 바 측정은 동작한다', () => {
    vi.stubGlobal('innerHeight', 800);
    vi.stubGlobal('visualViewport', undefined);
    addBar(724, 76);
    expect(measureBottomInset()).toBe(76);
  });
});
