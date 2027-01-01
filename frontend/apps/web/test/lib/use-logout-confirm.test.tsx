import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, expect, it, vi } from 'vitest';

import { hasPendingSelfTraversal } from '@/app/_lib/backDismiss';
import { useLogoutConfirm } from '@/app/_lib/useLogoutConfirm';

afterEach(() => window.localStorage.clear());

function LogoutButton({ onAnswer }: { onAnswer: (confirmed: boolean) => void }) {
  const { confirmBeforeLogout, logoutDialog } = useLogoutConfirm(1);
  return (
    <>
      <button type="button" onClick={() => void confirmBeforeLogout().then(onAnswer)}>
        나가기
      </button>
      {logoutDialog}
    </>
  );
}

it('답은 확인 창의 히스토리 엔트리를 다 거둔 뒤에 온다 — 먼저 오면 뒤늦은 back() 이 로그아웃 뒤의 홈 이동을 되돌린다', async () => {
  window.localStorage.setItem('duing:recruitment-draft:1:7', '1');
  // 엔트리를 아직 물고 있거나(회수 전) 회수 back() 이 도는 중이면 true.
  const holdsEntryAtAnswer: boolean[] = [];
  const onAnswer = vi.fn(() => {
    holdsEntryAtAnswer.push(JSON.stringify(window.history.state) !== entryBefore || hasPendingSelfTraversal());
  });
  const user = userEvent.setup();
  render(<LogoutButton onAnswer={onAnswer} />);
  const entryBefore = JSON.stringify(window.history.state);

  await user.click(screen.getByRole('button', { name: '나가기' }));
  await screen.findByRole('dialog', { name: '작성 중이던 모집 글이 있어요' });
  expect(JSON.stringify(window.history.state)).not.toBe(entryBefore);
  await user.click(screen.getByRole('button', { name: '로그아웃' }));

  await vi.waitFor(() => expect(onAnswer).toHaveBeenCalledWith(true));
  expect(holdsEntryAtAnswer).toEqual([false]);
});
