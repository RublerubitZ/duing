import type { ReactNode } from 'react';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { setupServer } from 'msw/node';
import { http, HttpResponse } from 'msw';
import { createApiClient } from '@duing/api';
import { ApiClientProvider } from '@duing/hooks';
import type { ClubEventManagement } from '@duing/types';

vi.mock('@/app/_lib/useGuardedRouter', () => ({
  useGuardedRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }),
}));
// 업로드 자체는 ImageUploader.test.tsx 가 본다 — 여기서는 끝난 주소와 올리는 중 신호만 흉내 낸다.
vi.mock('@/app/_components/ImageUploader', () => ({
  ImageUploader: ({
    value,
    onChange,
    onUploadingChange,
  }: {
    value: string;
    onChange: (url: string) => void;
    onUploadingChange?: (isUploading: boolean) => void;
  }) => (
    <div>
      <output>{value}</output>
      <button type="button" onClick={() => onChange('https://files.duings.com/event/new.jpg')}>포스터 올리기</button>
      <button type="button" onClick={() => onUploadingChange?.(true)}>올리기 시작</button>
    </div>
  ),
}));

import { ClubEventFormModal } from '@/app/clubs/[clubId]/member/_components/ClubEventFormModal';

const CLUB_ID = 7;
const EVENTS_URL = `http://localhost:8080/api/v1/clubs/${CLUB_ID}/events`;
let sentBodies: unknown[] = [];
const server = setupServer(
  http.post(EVENTS_URL, async ({ request }) => {
    sentBodies.push(await request.json());
    return HttpResponse.json({ ok: true, data: 1, message: null }, { status: 201 });
  }),
  http.patch(`${EVENTS_URL}/11`, async ({ request }) => {
    sentBodies.push(await request.json());
    return new HttpResponse(null, { status: 204 });
  }),
);
const apiClient = createApiClient({ baseUrl: 'http://localhost:8080/api/v1' });

beforeAll(() => server.listen({ onUnhandledRequest: 'error' }));
afterEach(() => {
  server.resetHandlers();
  sentBodies = [];
});
afterAll(() => server.close());

function renderForm(node: ReactNode) {
  const queryClient = new QueryClient({ defaultOptions: { mutations: { retry: false } } });
  return render(
    <QueryClientProvider client={queryClient}>
      <ApiClientProvider client={apiClient}>{node}</ApiClientProvider>
    </QueryClientProvider>,
  );
}

function fill(container: HTMLElement, values: Record<string, string>) {
  for (const [name, value] of Object.entries(values)) {
    const field = container.querySelector(`[name="${name}"]`);
    if (!field) throw new Error(`[name="${name}"] 을 찾지 못했다`);
    fireEvent.change(field, { target: { value } });
  }
}

const SCHEDULE = { title: '정기공연', startAt: '2027-03-10T18:00', endAt: '2027-03-10T20:00' };
const PUBLIC_DEFAULTS = {
  ...SCHEDULE,
  location: '소극장',
  description: '누구나 오세요',
  isPublic: true,
  posterImageUrl: 'https://files.duings.com/event/old.jpg',
  linkUrl: 'https://forms.gle/abc',
};
const publicSwitch = () => screen.getByRole('switch', { name: '누구나 볼 수 있게 공개' });
const OFFICIAL_ONLY = '공연·발표회·전시처럼 누구나 올 수 있는 공식 행사만 공개해 주세요. 회의나 모임 같은 일정은 꺼 두면 부원에게만 보여요.';
const MAY_BE_REMOVED = '공식 행사가 아니라고 판단되면 총동연이 임의로 공개를 내리거나 삭제할 수 있어요. 삭제되면 부원 일정에서도 사라져요.';

describe('일정 작성 창 — 공개', () => {
  it('공개는 꺼진 채로 시작하고, 켜야 안내·포스터 규격이 보인다', async () => {
    renderForm(<ClubEventFormModal mode="create" clubId={CLUB_ID} onClose={vi.fn()} />);
    expect(publicSwitch()).not.toBeChecked();
    expect(screen.queryByText(/1080×1440px 권장/)).not.toBeInTheDocument();

    await userEvent.click(publicSwitch());

    expect(screen.getByText(/두잉에 들어온 누구나 볼 수 있어요/)).toBeInTheDocument();
    expect(screen.getByText(/1080×1440px 권장/)).toBeInTheDocument();
  });

  it('공식 행사만 공개하라는 안내는 늘 보이고, 총동연이 내리거나 지울 수 있다는 안내는 켜야 보인다', async () => {
    renderForm(<ClubEventFormModal mode="create" clubId={CLUB_ID} onClose={vi.fn()} />);
    expect(screen.getByText(OFFICIAL_ONLY)).toBeInTheDocument();
    expect(screen.queryByText(MAY_BE_REMOVED)).not.toBeInTheDocument();

    await userEvent.click(publicSwitch());

    expect(screen.getByText(OFFICIAL_ONLY)).toBeInTheDocument();
    const removalNotice = screen.getByText(MAY_BE_REMOVED);
    const publicFields = screen.getByRole('group', { name: /포스터/ });
    expect(removalNotice.compareDocumentPosition(publicFields) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it('공개를 켜고 장소·설명·포스터를 비우면 저장하지 않고 칸마다 이유를 알린다', async () => {
    const { container } = renderForm(<ClubEventFormModal mode="create" clubId={CLUB_ID} startsPublic onClose={vi.fn()} />);
    fill(container, SCHEDULE);

    await userEvent.click(screen.getByRole('button', { name: '추가' }));

    expect(await screen.findByText('공개 행사는 포스터를 올려 주세요.')).toBeInTheDocument();
    expect(screen.getByText('공개 행사는 장소를 적어 주세요.')).toBeInTheDocument();
    expect(screen.getByText('공개 행사는 설명을 적어 주세요.')).toBeInTheDocument();
    expect(sentBodies).toEqual([]);
  });

  it('포스터만 빠졌으면 포스터 칸으로 초점을 옮긴다 — 화면 밖에 있어 막힌 이유를 못 볼 수 있다', async () => {
    const { container } = renderForm(<ClubEventFormModal mode="create" clubId={CLUB_ID} startsPublic onClose={vi.fn()} />);
    fill(container, { ...SCHEDULE, location: '소극장', description: '누구나 오세요' });

    await userEvent.click(screen.getByRole('button', { name: '추가' }));

    await waitFor(() => expect(screen.getByRole('group', { name: /포스터/ })).toHaveFocus());
  });

  it('공개 행사를 만들면 공개 여부·포스터·링크를 함께 보낸다', async () => {
    const onClose = vi.fn();
    const { container } = renderForm(<ClubEventFormModal mode="create" clubId={CLUB_ID} startsPublic onClose={onClose} />);
    await userEvent.click(screen.getByRole('button', { name: '포스터 올리기' }));
    fill(container, { ...SCHEDULE, location: '소극장', description: '누구나 오세요', linkUrl: ' https://forms.gle/abc ' });

    await userEvent.click(screen.getByRole('button', { name: '추가' }));

    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(sentBodies).toEqual([
      {
        title: '정기공연',
        startAt: '2027-03-10T18:00:00',
        endAt: '2027-03-10T20:00:00',
        location: '소극장',
        description: '누구나 오세요',
        isPublic: true,
        posterImageUrl: 'https://files.duings.com/event/new.jpg',
        linkUrl: 'https://forms.gle/abc',
      },
    ]);
  });

  it('포스터를 올리는 중에는 저장할 수 없다', async () => {
    renderForm(<ClubEventFormModal mode="edit" clubId={CLUB_ID} eventId={11} defaultValues={PUBLIC_DEFAULTS} onClose={vi.fn()} />);

    await userEvent.click(screen.getByRole('button', { name: '올리기 시작' }));

    expect(screen.getByRole('button', { name: '수정' })).toBeDisabled();
  });

  it('공개를 끄고 저장하면 공개만 끄고 포스터·링크는 건드리지 않는다 — 잘못 적은 링크가 막지도 않는다', async () => {
    const { container } = renderForm(
      <ClubEventFormModal mode="edit" clubId={CLUB_ID} eventId={11} defaultValues={PUBLIC_DEFAULTS} onClose={vi.fn()} />,
    );
    fill(container, { linkUrl: 'forms.gle/abc' });
    await userEvent.click(publicSwitch());

    await userEvent.click(screen.getByRole('button', { name: '수정' }));

    await waitFor(() => expect(sentBodies).toHaveLength(1));
    expect(sentBodies[0]).toEqual({
      title: '정기공연',
      startAt: '2027-03-10T18:00:00',
      endAt: '2027-03-10T20:00:00',
      location: '소극장',
      description: '누구나 오세요',
      isPublic: false,
    });
  });

  it('포스터만 바꿔도 닫기 전에 묻는다', async () => {
    const onClose = vi.fn();
    renderForm(<ClubEventFormModal mode="edit" clubId={CLUB_ID} eventId={11} defaultValues={PUBLIC_DEFAULTS} onClose={onClose} />);

    await userEvent.click(screen.getByRole('button', { name: '포스터 올리기' }));
    await userEvent.click(screen.getByRole('button', { name: '취소' }));

    expect(await screen.findByText('저장하지 않은 변경이 있어요')).toBeInTheDocument();
    expect(onClose).not.toHaveBeenCalled();
  });
});

describe('일정 작성 창 — 총동연 조치 안내', () => {
  const management: ClubEventManagement = {
    isPublic: true,
    hiddenAt: '2027-05-02T16:00:00Z', // KST 5월 3일 01:00
    hiddenReason: '날짜가 학사일정과 겹쳐요',
    lastEditedAt: '2027-05-04T03:00:00Z',
    lastEditReason: '장소 표기를 고쳤어요',
  };

  it('내린 사유와 고친 사유를 따로 보이고, 켜 두어도 보이지 않는다고 알린다. 스위치는 막지 않는다', () => {
    renderForm(
      <ClubEventFormModal mode="edit" clubId={CLUB_ID} eventId={11} defaultValues={PUBLIC_DEFAULTS} management={management} onClose={vi.fn()} />,
    );

    expect(screen.getByText('총동연이 5월 3일에 공개를 내렸어요 · 날짜가 학사일정과 겹쳐요')).toBeInTheDocument();
    expect(screen.getByText('총동연이 5월 4일에 고쳤어요 · 장소 표기를 고쳤어요')).toBeInTheDocument();
    expect(screen.getByText(/공개를 켜 두어도 보이지 않아요/)).toBeInTheDocument();
    expect(publicSwitch()).toBeEnabled();
  });

  it('조치가 없으면 안내 자리도 없다', () => {
    renderForm(
      <ClubEventFormModal
        mode="edit"
        clubId={CLUB_ID}
        eventId={11}
        defaultValues={PUBLIC_DEFAULTS}
        management={{ isPublic: true, hiddenAt: null, hiddenReason: null, lastEditedAt: null, lastEditReason: null }}
        onClose={vi.fn()}
      />,
    );
    expect(screen.queryByText(/총동연이 \d+월/)).not.toBeInTheDocument();
  });
});
