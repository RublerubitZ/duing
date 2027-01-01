import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';

// 폼이 이탈 가드(useUnsavedChangesGuard)를 쓰면서 useRouter 컨텍스트를 요구한다 — 단독 렌더라 스텁한다.
vi.mock('@/app/_lib/useGuardedRouter', () => ({
  useGuardedRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }),
}));

vi.mock('@/app/_components/ImageUploader', () => ({
  ImageUploader: (props: { value: string; onChange: (url: string) => void; purpose: string }) => (
    <input
      data-testid={`uploader-${props.purpose}`}
      value={props.value}
      onChange={(event) => props.onChange(event.target.value)}
    />
  ),
}));

vi.mock('@/app/_components/ImageWithFallback', () => ({
  ImageWithFallback: (props: { src: string | null | undefined; alt: string }) => (
    <div data-testid={`fallback-${props.alt}`} data-src={props.src ?? ''} />
  ),
}));

vi.mock('@/app/_components/NoticeRichEditorLazy', () => ({
  NoticeRichEditorLazy: (props: { value: string }) => <div data-testid="rich-editor">{props.value}</div>,
}));

import { ClubInfoForm } from '../../app/manage/clubs/[clubId]/info/_components/ClubInfoForm';
import { ActiveDaysToggle } from '../../app/manage/clubs/[clubId]/info/_components/ActiveDaysToggle';
import type { AdminUpdateClubPayload, ClubDetail } from '@duing/types';

function makeDetail(overrides: Partial<ClubDetail> = {}): ClubDetail {
  return {
    id: 1,
    name: '두잉',
    category: 'ACADEMIC',
    division: '학술',
    college: null,
    department: null,
    logoUrl: 'https://cdn.example.com/logo.png',
    status: 'ACTIVE',
    tags: [],
    tagline: null,
    centralClub: true,
    activeRecruitment: null,
    description: null,
    coverUrl: 'https://cdn.example.com/cover.png',
    snsLinks: [],
    faqs: [],
    leaderId: 10,
    leaderName: '회장',
    photos: [],
    foundedYear: null,
    cohortNumber: null,
    location: null,
    contactPhone: null,
    contactVisibility: 'PUBLIC',
    activityFrequency: null,
    activeDays: [],
    membershipFeeAmount: null,
    feeCycle: 'NONE',
    feeNote: null,
    highlights: [],
    projects: [],
    useGeneration: false,
    ...overrides,
  };
}

function makeMutation() {
  return { mutateAsync: vi.fn(), isPending: false };
}

describe('ClubInfoForm', () => {
  it('leader 모드는 동아리명·카테고리·분과가 잠금 표시되고 안내 문구가 보인다', () => {
    render(
      <ClubInfoForm
        detail={makeDetail({ centralClub: true, division: '학술' })}
        mode="leader"
        mutation={makeMutation()}
      />,
    );
    expect(screen.getByText(/총동연에서 관리하며 운영진은 수정할 수 없습니다/)).toBeInTheDocument();
    // 동아리명·카테고리·분과 3개가 잠금(자물쇠) 표시된다.
    expect(screen.getAllByLabelText('총동연 관리 항목')).toHaveLength(3);
    // 잠금이므로 편집용 동아리명 입력은 존재하지 않는다.
    expect(screen.queryByLabelText('동아리명')).toBeNull();
  });

  it('officer 모드는 저장 버튼이 노출되지 않는다', () => {
    render(<ClubInfoForm detail={makeDetail()} mode="officer" mutation={makeMutation()} />);
    expect(screen.queryByRole('button', { name: '저장' })).toBeNull();
  });

  it('admin 모드는 동아리명 입력이 편집 가능하다', () => {
    render(<ClubInfoForm detail={makeDetail()} mode="admin" mutation={makeMutation()} />);
    const nameInput = screen.getByLabelText('동아리명');
    expect(nameInput).toBeEnabled();
    fireEvent.change(nameInput, { target: { value: '새 이름' } });
    expect(nameInput).toHaveValue('새 이름');
  });

  it('모바일에서 제목을 감추는 것은 헤더에 같은 이름이 있는 운영진 콘솔뿐이다', () => {
    const { unmount } = render(<ClubInfoForm detail={makeDetail()} mode="leader" mutation={makeMutation()} />);
    expect(screen.getByRole('heading', { level: 1, name: '동아리 정보' }).parentElement).toHaveClass('max-md:sr-only');
    unmount();

    render(<ClubInfoForm detail={makeDetail()} mode="admin" mutation={makeMutation()} />);
    expect(screen.getByRole('heading', { level: 1, name: '동아리 정보' }).parentElement).not.toHaveClass('max-md:sr-only');
  });

  it('한줄 소개 입력 시 프리뷰에 즉시 반영된다', () => {
    render(<ClubInfoForm detail={makeDetail()} mode="leader" mutation={makeMutation()} />);
    fireEvent.change(screen.getByLabelText('한줄 소개'), { target: { value: '즐거운 코딩' } });
    // 프리뷰 카드의 한줄 소개 텍스트로 즉시 반영된다.
    expect(screen.getByText('즐거운 코딩')).toBeInTheDocument();
  });

  it('회비 주기를 학기당으로 바꾸고 금액을 넣으면 페이로드에 쌍으로 담긴다', async () => {
    const mutateAsync = vi.fn().mockResolvedValue(makeDetail());
    render(
      <ClubInfoForm detail={makeDetail()} mode="leader" mutation={{ mutateAsync, isPending: false }} />,
    );
    fireEvent.click(screen.getByRole('radio', { name: '학기당' }));
    fireEvent.change(screen.getByPlaceholderText('30000'), { target: { value: '30000' } });
    fireEvent.click(screen.getByRole('button', { name: '저장' }));

    await waitFor(() => expect(mutateAsync).toHaveBeenCalledTimes(1));
    expect(mutateAsync).toHaveBeenCalledWith({ feeCycle: 'SEMESTER', membershipFeeAmount: 30000 });
  });

  describe('저장 시각은 기기 시간대가 아니라 한국 시간', () => {
    const originalTz = process.env.TZ;
    afterEach(() => {
      vi.useRealTimers();
      // undefined 를 대입하면 문자열 "undefined" 가 들어가 UTC 로 동작한다 — 원래 없었으면 지운다.
      if (originalTz === undefined) delete process.env.TZ;
      else process.env.TZ = originalTz;
    });

    it('뉴욕 기기(오전 11:10)에서 저장해도 "저장됨 (오전 12:10:05)" 로 한국 시각을 보인다', async () => {
      process.env.TZ = 'America/New_York';
      vi.useFakeTimers({ toFake: ['Date'] });
      vi.setSystemTime(new Date('2026-11-01T00:10:05+09:00'));
      const mutateAsync = vi.fn().mockResolvedValue(makeDetail());
      render(
        <ClubInfoForm detail={makeDetail()} mode="leader" mutation={{ mutateAsync, isPending: false }} />,
      );
      fireEvent.change(screen.getByLabelText('한줄 소개'), { target: { value: '즐거운 코딩' } });
      fireEvent.click(screen.getByRole('button', { name: '저장' }));

      expect(await screen.findByText('저장됨 (오전 12:10:05)')).toBeInTheDocument();
    });
  });

  it('회비를 회비 없음으로 바꾸면 페이로드 금액이 null 이다', async () => {
    const mutateAsync = vi.fn().mockResolvedValue(makeDetail());
    render(
      <ClubInfoForm
        detail={makeDetail({ feeCycle: 'SEMESTER', membershipFeeAmount: 30000 })}
        mode="leader"
        mutation={{ mutateAsync, isPending: false }}
      />,
    );
    fireEvent.click(screen.getByRole('radio', { name: '회비 없음' }));
    fireEvent.click(screen.getByRole('button', { name: '저장' }));

    await waitFor(() => expect(mutateAsync).toHaveBeenCalledTimes(1));
    expect(mutateAsync).toHaveBeenCalledWith({ feeCycle: 'NONE', membershipFeeAmount: null });
  });

  it('leader 모드 페이로드에는 name/category/division/college 키가 없다', async () => {
    const mutateAsync = vi.fn().mockResolvedValue(makeDetail());
    render(
      <ClubInfoForm detail={makeDetail()} mode="leader" mutation={{ mutateAsync, isPending: false }} />,
    );
    fireEvent.change(screen.getByLabelText('한줄 소개'), { target: { value: '새 소개' } });
    fireEvent.click(screen.getByRole('button', { name: '저장' }));

    await waitFor(() => expect(mutateAsync).toHaveBeenCalledTimes(1));
    const payload: AdminUpdateClubPayload = mutateAsync.mock.calls[0]?.[0] ?? {};
    expect(payload).toHaveProperty('tagline', '새 소개');
    expect(payload).not.toHaveProperty('name');
    expect(payload).not.toHaveProperty('category');
    expect(payload).not.toHaveProperty('division');
    expect(payload).not.toHaveProperty('college');
    expect(payload).not.toHaveProperty('clearCollege');
  });

  it('모르는 아이콘 활동이 있어도 다른 필드를 저장할 수 있고, 활동 목록은 다시 보내지 않는다 (#1419)', async () => {
    const mutateAsync = vi.fn().mockResolvedValue(makeDetail());
    render(
      <ClubInfoForm
        detail={makeDetail({
          projects: [{
            // 백엔드가 먼저 배포한 새 아이콘 값 — 프론트 목록에 아직 없다.
            icon: 'NEW_ICON' as unknown as ClubDetail['projects'][number]['icon'],
            title: '새 활동',
            subtitle: null,
          }],
        })}
        mode="leader"
        mutation={{ mutateAsync, isPending: false }}
      />,
    );
    fireEvent.change(screen.getByLabelText('한줄 소개'), { target: { value: '새 소개' } });
    fireEvent.click(screen.getByRole('button', { name: '저장' }));

    await waitFor(() => expect(mutateAsync).toHaveBeenCalledTimes(1));
    const payload: AdminUpdateClubPayload = mutateAsync.mock.calls[0]?.[0] ?? {};
    expect(payload).toHaveProperty('tagline', '새 소개');
    expect(payload).not.toHaveProperty('projects');
  });

  it('기존 회비 미입력(NONE)이면 재입력 안내가 보이고, 주기를 저장 상태로 바꾸면 사라진다', () => {
    render(
      <ClubInfoForm
        detail={makeDetail({ feeCycle: 'NONE', membershipFeeAmount: null })}
        mode="leader"
        mutation={makeMutation()}
      />,
    );
    expect(screen.getByText(/회비 정보가 새 형식으로 개편되었어요/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('radio', { name: '학기당' }));
    expect(screen.queryByText(/회비 정보가 새 형식으로 개편되었어요/)).toBeNull();
  });

  it('단과대 동아리(centralClub=false)는 분과 대신 단과대학이 잠금 표시된다', () => {
    render(
      <ClubInfoForm
        detail={makeDetail({ centralClub: false, college: 'IT_ENGINEERING', division: null })}
        mode="leader"
        mutation={makeMutation()}
      />,
    );
    expect(screen.getByText('단과대학')).toBeInTheDocument();
    expect(screen.getByText('IT·공과대학')).toBeInTheDocument();
    expect(screen.queryByText('분과')).toBeNull();
  });

  it('운영진은 학과를 직접 수정할 수 있고 단과대학 입력은 열리지 않는다', async () => {
    const mutateAsync = vi.fn().mockResolvedValue(makeDetail());
    render(
      <ClubInfoForm
        detail={makeDetail({ centralClub: false, college: 'IT_ENGINEERING', department: '컴퓨터공학과' })}
        mode="leader"
        mutation={{ mutateAsync, isPending: false }}
      />,
    );
    // 단과대학은 총동연 관리 — 리더에게는 select 가 열리지 않는다.
    expect(screen.queryByRole('combobox', { name: '단과대학' })).toBeNull();

    fireEvent.change(screen.getByLabelText('학과'), { target: { value: '소프트웨어학과' } });
    fireEvent.click(screen.getByRole('button', { name: '저장' }));

    await waitFor(() => expect(mutateAsync).toHaveBeenCalledTimes(1));
    expect(mutateAsync).toHaveBeenCalledWith({ department: '소프트웨어학과' });
  });

  it('학과를 비우면 빈 문자열로 전송해 서버가 미지정으로 되돌리게 한다', async () => {
    const mutateAsync = vi.fn().mockResolvedValue(makeDetail());
    render(
      <ClubInfoForm
        detail={makeDetail({ centralClub: false, college: 'IT_ENGINEERING', department: '컴퓨터공학과' })}
        mode="leader"
        mutation={{ mutateAsync, isPending: false }}
      />,
    );
    fireEvent.change(screen.getByLabelText('학과'), { target: { value: '' } });
    fireEvent.click(screen.getByRole('button', { name: '저장' }));

    await waitFor(() => expect(mutateAsync).toHaveBeenCalledTimes(1));
    expect(mutateAsync).toHaveBeenCalledWith({ department: '' });
  });

  it('학과 가운데 NBSP 는 서버와 같은 규칙으로 눕혀 보내, 저장값과 폼이 어긋나지 않는다', async () => {
    const mutateAsync = vi.fn().mockResolvedValue(makeDetail());
    render(
      <ClubInfoForm
        detail={makeDetail({ centralClub: false, college: 'IT_ENGINEERING', department: null })}
        mode="leader"
        mutation={{ mutateAsync, isPending: false }}
      />,
    );
    // 문서에서 복사하면 어절 사이에 NBSP 가 섞여 온다. 서버는 이걸 일반 공백으로 저장하므로
    // 폼도 같은 값을 보내야 다음 저장에서 "변경 없음" 이 걸린다.
    fireEvent.change(screen.getByLabelText('학과'), {
      target: { value: '글로벌\u00A0경영학과' },
    });
    fireEvent.click(screen.getByRole('button', { name: '저장' }));

    await waitFor(() => expect(mutateAsync).toHaveBeenCalledTimes(1));
    expect(mutateAsync).toHaveBeenCalledWith({ department: '글로벌 경영학과' });
  });

  it('서버가 눕혀 저장한 학과로 다시 열면 같은 값 입력은 변경으로 잡히지 않는다', async () => {
    const mutateAsync = vi.fn().mockResolvedValue(makeDetail());
    render(
      <ClubInfoForm
        detail={makeDetail({ centralClub: false, college: 'IT_ENGINEERING', department: '글로벌 경영학과' })}
        mode="leader"
        mutation={{ mutateAsync, isPending: false }}
      />,
    );
    fireEvent.change(screen.getByLabelText('학과'), {
      target: { value: '글로벌\u00A0경영학과' },
    });
    fireEvent.click(screen.getByRole('button', { name: '저장' }));

    await waitFor(() => expect(screen.getByText('변경된 내용이 없습니다.')).toBeInTheDocument());
    expect(mutateAsync).not.toHaveBeenCalled();
  });

  it('학과 끝 공백은 trim 해서 보내 저장 후 폼이 계속 dirty 로 남지 않는다', async () => {
    const user = userEvent.setup();
    const mutateAsync = vi.fn().mockResolvedValue(makeDetail());
    render(
      <>
        {/* 가드가 통과시키면 jsdom 이 미구현 내비게이션 경고를 남기므로 기본 동작만 끈다
            (capture 단계의 가드 판정은 이 핸들러보다 먼저 끝난다). */}
        <a href="/manage/clubs/1" onClick={(event) => event.preventDefault()}>대시보드</a>
        <ClubInfoForm
          detail={makeDetail({ centralClub: false, college: 'IT_ENGINEERING', department: '컴퓨터공학과' })}
          mode="leader"
          mutation={{ mutateAsync, isPending: false }}
        />
      </>,
    );
    // 서버가 strip 해 저장한 값과 같아지므로 "변경 없음" 으로 판정돼야 한다.
    fireEvent.change(screen.getByLabelText('학과'), { target: { value: '컴퓨터공학과  ' } });
    fireEvent.click(screen.getByRole('button', { name: '저장' }));

    await waitFor(() => expect(screen.getByText('변경된 내용이 없습니다.')).toBeInTheDocument());
    expect(mutateAsync).not.toHaveBeenCalled();
    // 보낼 게 없다고 판정한 순간 스냅샷도 맞춰야 한다 — 아니면 공백만 고친 폼이 영원히 dirty 로 남는다.
    await user.click(screen.getByRole('link', { name: '대시보드' }));
    expect(screen.queryByRole('dialog', { name: '저장하지 않은 변경이 있어요' })).not.toBeInTheDocument();
  });

  it('동아리방 위치에 공백만 넣으면 저장도 이탈 경고도 일어나지 않는다', async () => {
    const user = userEvent.setup();
    const mutateAsync = vi.fn().mockResolvedValue(makeDetail());
    render(
      <>
        {/* 가드가 통과시키면 jsdom 이 미구현 내비게이션 경고를 남기므로 기본 동작만 끈다. */}
        <a href="/manage/clubs/1" onClick={(event) => event.preventDefault()}>대시보드</a>
        <ClubInfoForm
          detail={makeDetail({ location: null })}
          mode="leader"
          mutation={{ mutateAsync, isPending: false }}
        />
      </>,
    );
    // 공백만 바뀐 값은 학과와 같은 규칙으로 정규화돼 미입력과 같아진다 — 보낼 것도 지킬 것도 없다.
    fireEvent.change(screen.getByLabelText('동아리방 위치'), { target: { value: '   ' } });
    fireEvent.click(screen.getByRole('button', { name: '저장' }));

    await waitFor(() => expect(screen.getByText('변경된 내용이 없습니다.')).toBeInTheDocument());
    expect(mutateAsync).not.toHaveBeenCalled();
    await user.click(screen.getByRole('link', { name: '대시보드' }));
    expect(screen.queryByRole('dialog', { name: '저장하지 않은 변경이 있어요' })).not.toBeInTheDocument();
  });

  it('동아리방 위치 앞뒤 공백은 떨어내고 보낸다', async () => {
    const mutateAsync = vi.fn().mockResolvedValue(makeDetail());
    render(
      <ClubInfoForm detail={makeDetail()} mode="leader" mutation={{ mutateAsync, isPending: false }} />,
    );
    fireEvent.change(screen.getByLabelText('동아리방 위치'), { target: { value: '  학생회관 405호 ' } });
    fireEvent.click(screen.getByRole('button', { name: '저장' }));

    await waitFor(() => expect(mutateAsync).toHaveBeenCalledTimes(1));
    expect(mutateAsync).toHaveBeenCalledWith({ location: '학생회관 405호' });
  });

  it('중앙동아리에는 학과 입력이 나타나지 않는다', () => {
    render(
      <ClubInfoForm
        detail={makeDetail({ centralClub: true, division: '학술' })}
        mode="leader"
        mutation={makeMutation()}
      />,
    );
    expect(screen.queryByLabelText('학과')).toBeNull();
  });

  it('회원 기수 관리 스위치를 켜면 페이로드에 useGeneration 이 담긴다', async () => {
    const mutateAsync = vi.fn().mockResolvedValue(makeDetail());
    render(
      <ClubInfoForm
        detail={makeDetail({ useGeneration: false })}
        mode="leader"
        mutation={{ mutateAsync, isPending: false }}
      />,
    );
    fireEvent.click(screen.getByRole('switch', { name: '회원 기수 관리 사용' }));
    fireEvent.click(screen.getByRole('button', { name: '저장' }));

    await waitFor(() => expect(mutateAsync).toHaveBeenCalledTimes(1));
    expect(mutateAsync).toHaveBeenCalledWith({ useGeneration: true });
  });

  it('기수 스위치를 건드리지 않으면 페이로드에 useGeneration 이 없다', async () => {
    const mutateAsync = vi.fn().mockResolvedValue(makeDetail());
    render(
      <ClubInfoForm detail={makeDetail()} mode="leader" mutation={{ mutateAsync, isPending: false }} />,
    );
    fireEvent.change(screen.getByLabelText('한줄 소개'), { target: { value: '새 소개' } });
    fireEvent.click(screen.getByRole('button', { name: '저장' }));

    await waitFor(() => expect(mutateAsync).toHaveBeenCalledTimes(1));
    const payload: AdminUpdateClubPayload = mutateAsync.mock.calls[0]?.[0] ?? {};
    expect(payload).not.toHaveProperty('useGeneration');
  });

  it('회비 안내를 입력하면 페이로드에 feeNote 로 담긴다', async () => {
    const mutateAsync = vi.fn().mockResolvedValue(makeDetail());
    render(
      <ClubInfoForm detail={makeDetail()} mode="leader" mutation={{ mutateAsync, isPending: false }} />,
    );
    fireEvent.change(screen.getByLabelText('회비 안내 (선택)'), {
      target: { value: '선수 : 학기당 30,000원' },
    });
    fireEvent.click(screen.getByRole('button', { name: '저장' }));

    await waitFor(() => expect(mutateAsync).toHaveBeenCalledTimes(1));
    expect(mutateAsync).toHaveBeenCalledWith({ feeNote: '선수 : 학기당 30,000원' });
  });

  it('저장된 회비 안내를 지우면 빈 문자열이 전송된다(클리어 규약)', async () => {
    const mutateAsync = vi.fn().mockResolvedValue(makeDetail());
    render(
      <ClubInfoForm
        detail={makeDetail({ feeNote: '기존 안내' })}
        mode="leader"
        mutation={{ mutateAsync, isPending: false }}
      />,
    );
    fireEvent.change(screen.getByLabelText('회비 안내 (선택)'), { target: { value: '' } });
    fireEvent.click(screen.getByRole('button', { name: '저장' }));

    await waitFor(() => expect(mutateAsync).toHaveBeenCalledTimes(1));
    expect(mutateAsync).toHaveBeenCalledWith({ feeNote: '' });
  });

  it('회비 안내를 건드리지 않으면 페이로드에 feeNote 가 담기지 않는다', async () => {
    const mutateAsync = vi.fn().mockResolvedValue(makeDetail());
    render(
      <ClubInfoForm
        detail={makeDetail({ feeNote: '기존 안내' })}
        mode="leader"
        mutation={{ mutateAsync, isPending: false }}
      />,
    );
    fireEvent.change(screen.getByLabelText('한줄 소개'), { target: { value: '새 소개' } });
    fireEvent.click(screen.getByRole('button', { name: '저장' }));

    await waitFor(() => expect(mutateAsync).toHaveBeenCalledTimes(1));
    const payload: AdminUpdateClubPayload = mutateAsync.mock.calls[0]?.[0] ?? {};
    expect(payload).toHaveProperty('tagline', '새 소개');
    expect(payload).not.toHaveProperty('feeNote');
  });

  it('admin 모드에는 회원 기수 관리 스위치가 렌더되지 않는다', () => {
    render(<ClubInfoForm detail={makeDetail()} mode="admin" mutation={makeMutation()} />);
    expect(screen.queryByRole('switch', { name: '회원 기수 관리 사용' })).toBeNull();
  });

  it('값을 바꾸면 내부 링크 클릭 시 이탈 확인이 뜬다', async () => {
    const user = userEvent.setup();
    render(
      <>
        <a href="/manage/clubs/1">대시보드</a>
        <ClubInfoForm detail={makeDetail()} mode="leader" mutation={makeMutation()} />
      </>,
    );
    await user.type(screen.getByLabelText('동아리방 위치'), '변경');
    await user.click(screen.getByRole('link', { name: '대시보드' }));
    expect(screen.getByRole('dialog', { name: '저장하지 않은 변경이 있어요' })).toBeInTheDocument();
  });
});

describe('ActiveDaysToggle', () => {
  it('요일 클릭 시 선택/해제가 토글된다', () => {
    const onChange = vi.fn();
    const { rerender } = render(<ActiveDaysToggle value={[]} onChange={onChange} />);

    fireEvent.click(screen.getByRole('button', { name: '수' }));
    expect(onChange).toHaveBeenLastCalledWith(['WEDNESDAY']);

    rerender(<ActiveDaysToggle value={['WEDNESDAY']} onChange={onChange} />);
    fireEvent.click(screen.getByRole('button', { name: '수' }));
    expect(onChange).toHaveBeenLastCalledWith([]);
  });

  it('disabled=true 면 클릭이 무시된다', () => {
    const onChange = vi.fn();
    render(<ActiveDaysToggle value={[]} onChange={onChange} disabled />);
    fireEvent.click(screen.getByRole('button', { name: '월' }));
    expect(onChange).not.toHaveBeenCalled();
  });
});
