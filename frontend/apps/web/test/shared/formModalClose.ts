import { act, fireEvent, screen } from '@testing-library/react';
import type { UserEvent } from '@testing-library/user-event';

export const unsavedConfirm = () => screen.queryByRole('dialog', { name: '저장하지 않은 변경이 있어요' });

/** 닫기 콜백·엔트리 다시 쌓기·죽은 엔트리 건너뛰기까지 흘려보낸다 — 테스트가 끝날 때도 불러 다음 테스트로 새지 않게 한다. */
export async function settleHistory() {
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 80));
  });
}

async function pressBack() {
  await act(async () => {
    const popped = new Promise<void>((resolve) => {
      window.addEventListener('popstate', () => resolve(), { once: true });
    });
    window.history.back();
    await popped;
  });
  await settleHistory();
}

/** 창을 닫는 다섯 경로. X 버튼 이름과 바깥 요소만 창마다 다르다(Radix 창의 바깥은 document.body). */
export const formModalClosers = (
  closeIconName: string,
  findOutside: () => Element,
): [string, (user: UserEvent) => Promise<void>][] => [
  ['취소 버튼', (user) => user.click(screen.getByRole('button', { name: '취소' }))],
  ['X 버튼', (user) => user.click(screen.getByRole('button', { name: closeIconName }))],
  [
    '바깥 클릭',
    async () => {
      // Radix 는 바깥 감지 리스너를 setTimeout(0) 안에서 등록한다.
      await settleHistory();
      fireEvent.pointerDown(findOutside());
      fireEvent.click(findOutside());
    },
  ],
  ['Esc', (user) => user.keyboard('{Escape}')],
  ['뒤로가기', pressBack],
];
