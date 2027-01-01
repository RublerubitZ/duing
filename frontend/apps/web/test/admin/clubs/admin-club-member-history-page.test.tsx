import { render, screen } from '@testing-library/react';
import { expect, it, vi } from 'vitest';

vi.mock('@duing/hooks', () => ({
  useAdminClubMemberHistoryQuery: () => ({ data: undefined, isLoading: false, isError: true, isSuccess: false }),
}) satisfies Partial<Record<keyof typeof import('@duing/hooks'), unknown>>);

import { AdminClubMemberHistoryPage } from '@/app/admin/clubs/[clubId]/member-history/_pages/AdminClubMemberHistoryPage';

it('권한 변경 이력의 뒤로는 다른 이력 화면처럼 그 동아리의 상세로 간다', () => {
  render(<AdminClubMemberHistoryPage clubId={3} />);
  expect(screen.getByRole('link', { name: '동아리 상세' })).toHaveAttribute('href', '/admin/clubs/3');
});
