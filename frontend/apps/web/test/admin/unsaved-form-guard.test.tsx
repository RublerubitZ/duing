import { useEffect } from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

vi.mock('@/app/_lib/useGuardedRouter', () => ({
  useGuardedRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }),
}));
vi.mock('@/app/_components/ImageUploader', () => ({ ImageUploader: () => null }));
// 실제 에디터처럼 뜨자마자 시드를 다시 직렬화한 HTML 을 한 번 알린다(onCreate) — 폼을 연 것만으로 바뀐 것으로 보면 안 된다.
vi.mock('@/app/_components/NoticeRichEditorLazy', () => ({
  NoticeRichEditorLazy: function EditorStub(props: { value: string; onChange: (html: string) => void }) {
    useEffect(() => {
      props.onChange(`<p>${props.value}</p>`);
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);
    return <textarea aria-label="본문" value={props.value} onChange={(event) => props.onChange(event.target.value)} />;
  },
}));
vi.mock('@duing/hooks', () => ({
  useAdminActiveClubsQuery: () => ({ data: [], isLoading: false, isSuccess: true, isError: false, error: null }),
  useFederationFaqCategoriesQuery: () => ({ data: [] }),
  useCreateClubMutation: () => ({ mutate: vi.fn(), isPending: false }),
  useAdminUserSearchQuery: () => ({ data: undefined, isLoading: false }),
}) satisfies Partial<Record<keyof typeof import('@duing/hooks'), unknown>>);

import { AdminClubCreateForm } from '@/app/admin/clubs/new/_components/AdminClubCreateForm';
import { EMPTY_FAQ_FORM, FaqForm } from '@/app/admin/faqs/_components/FaqForm';
import { AdminGlobalEventForm } from '@/app/admin/global-events/_components/AdminGlobalEventForm';
import { EMPTY_GLOBAL_EVENT_FORM } from '@/app/admin/global-events/_lib/parseGlobalEventFormState';
import { NoticeForm } from '@/app/admin/notices/_components/NoticeForm';
import { EMPTY_NOTICE_FORM } from '@/app/admin/notices/_lib/parseNoticeFormState';
import { AdminPromotionForm } from '@/app/admin/promotions/_components/AdminPromotionForm';

function isUnloadBlocked(): boolean {
  const unloadEvent = new Event('beforeunload', { cancelable: true });
  window.dispatchEvent(unloadEvent);
  return unloadEvent.defaultPrevented;
}

const shared = { submitLabel: '저장', isSubmitting: false, onSubmit: vi.fn() };
const forms: [string, React.ReactElement, RegExp][] = [
  ['공지(제목)', <NoticeForm key="n" {...shared} initialState={{ ...EMPTY_NOTICE_FORM, content: '기존 본문' }} />, /^제목/],
  ['공지(본문)', <NoticeForm key="b" {...shared} initialState={{ ...EMPTY_NOTICE_FORM, content: '기존 본문' }} />, /^본문/],
  ['FAQ', <FaqForm key="f" {...shared} initialState={EMPTY_FAQ_FORM} />, /^답변/],
  ['행사', <AdminGlobalEventForm key="g" {...shared} mode="create" initialState={EMPTY_GLOBAL_EVENT_FORM} />, /^제목/],
  ['홍보 배너', <AdminPromotionForm key="p" mode="create" isSubmitting={false} onSubmit={vi.fn()} />, /^제목/],
  ['동아리 만들기', <AdminClubCreateForm key="c" />, /^동아리 이름/],
];

describe('총동연 작성 폼 — 저장하지 않은 글의 이탈 경고', () => {
  it.each(forms)('%s — 열기만 했으면 묻지 않고, 고치면 묻고, 되돌리면 다시 묻지 않는다', (_name, form, label) => {
    render(form);
    expect(isUnloadBlocked()).toBe(false);

    const field = screen.getByLabelText<HTMLInputElement>(label);
    const initialValue = field.value;
    fireEvent.change(field, { target: { value: '새로 쓴 글' } });
    expect(isUnloadBlocked()).toBe(true);

    fireEvent.change(field, { target: { value: initialValue } });
    expect(isUnloadBlocked()).toBe(false);
  });

  it('다른 메뉴 링크를 누르면 확인 창이 뜬다', async () => {
    render(
      <>
        <a href="/admin/clubs">동아리 관리</a>
        <FaqForm {...shared} initialState={EMPTY_FAQ_FORM} />
      </>,
    );
    fireEvent.change(screen.getByLabelText(/^답변/), { target: { value: '긴 답변' } });
    fireEvent.click(screen.getByRole('link', { name: '동아리 관리' }));
    expect(await screen.findByRole('dialog', { name: '저장하지 않은 변경이 있어요' })).toBeInTheDocument();
  });
});
