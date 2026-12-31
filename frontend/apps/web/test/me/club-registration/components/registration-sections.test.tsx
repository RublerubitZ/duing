import { useState } from 'react';
import type { ReactNode } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { createApiClient } from '@duing/api';
import { ApiClientProvider } from '@duing/hooks';
import type { ClubRegistrationFormValues } from '@duing/schemas';

import { BasicInfoSection } from '@/app/me/club-registration/_components/BasicInfoSection';
import { IntroSection } from '@/app/me/club-registration/_components/IntroSection';
import { RegistrationPreviewCard } from '@/app/me/club-registration/_components/RegistrationPreviewCard';
import { RepresentativeSection } from '@/app/me/club-registration/_components/RepresentativeSection';
import { ReviewMaterialsSection } from '@/app/me/club-registration/_components/ReviewMaterialsSection';
import {
  applyRegistrationPatch,
  collectRegistrationIssues,
  emptyRegistrationValues,
  lockedApplicantFieldsOf,
} from '@/app/me/club-registration/_lib/registrationForm';
import { toPreviewClub } from '@/app/me/club-registration/_lib/registrationPreview';
import type { RegistrationSectionProps } from '@/app/me/club-registration/_components/RegistrationSection';
import type { RegistrationIssues } from '@/app/me/club-registration/_lib/registrationForm';
import { APPLICANT } from '../club-registration.data';

type SectionRenderer = (props: RegistrationSectionProps & { issues: RegistrationIssues }) => ReactNode;

function SectionHarness({
  initialValues,
  renderSection,
  showAllErrors = false,
}: {
  initialValues: ClubRegistrationFormValues;
  renderSection: SectionRenderer;
  showAllErrors?: boolean;
}) {
  const [values, setValues] = useState(initialValues);
  const [touchedKeys, setTouchedKeys] = useState<ReadonlySet<string>>(new Set());
  const issues = collectRegistrationIssues(values);
  return (
    <>
      {renderSection({
        values,
        issues,
        errorOf: (fieldKey) => (showAllErrors || touchedKeys.has(fieldKey) ? issues[fieldKey] : undefined),
        onChange: (patch) => setValues((current) => applyRegistrationPatch(current, patch)),
        onTouch: (fieldKeys) =>
          setTouchedKeys((current) => new Set([...current, ...(typeof fieldKeys === 'string' ? [fieldKeys] : fieldKeys)])),
      })}
    </>
  );
}

const lockedApplicantFields = lockedApplicantFieldsOf(APPLICANT);

describe('BasicInfoSection', () => {
  it('소속을 고르기 전에는 분과·단과대학 칸이 없고, 중앙이면 분과, 단과대면 단과대학·학과(선택)를 보인다', async () => {
    const user = userEvent.setup();
    render(
      <SectionHarness
        initialValues={emptyRegistrationValues(APPLICANT)}
        renderSection={(props) => <BasicInfoSection {...props} nameCheckState="idle" />}
      />,
    );
    expect(screen.getByRole('heading', { name: '기본 정보' })).toBeInTheDocument();
    expect(screen.queryByRole('combobox', { name: /^분과/ })).toBeNull();
    expect(screen.queryByRole('combobox', { name: /^단과대학/ })).toBeNull();
    // 소속은 2칸 세그먼트 토글(라디오) — 처음에는 어느 쪽도 고르지 않았다.
    const typeGroup = screen.getByRole('radiogroup', { name: /^소속/ });
    expect(within(typeGroup).getAllByRole('radio').map((radio) => radio.closest('label')?.textContent)).toEqual([
      '중앙동아리',
      '단과대 동아리',
    ]);
    within(typeGroup)
      .getAllByRole('radio')
      .forEach((radio) => expect(radio).not.toBeChecked());

    await user.click(screen.getByRole('radio', { name: /중앙동아리/ }));
    expect(screen.getByRole('combobox', { name: /^분과/ })).toBeInTheDocument();

    await user.click(screen.getByRole('radio', { name: /단과대 동아리/ }));
    expect(screen.queryByRole('combobox', { name: /^분과/ })).toBeNull();
    expect(screen.getByRole('combobox', { name: /^단과대학/ })).toBeInTheDocument();
    expect(screen.getByRole('textbox', { name: /^학과/ })).toBeInTheDocument();
  });

  it('카테고리는 서버 분류 8개를 한국어 칩(라디오)으로 보이고 하나만 고른다', async () => {
    const user = userEvent.setup();
    render(
      <SectionHarness
        initialValues={emptyRegistrationValues(APPLICANT)}
        renderSection={(props) => <BasicInfoSection {...props} nameCheckState="idle" />}
      />,
    );
    const categoryGroup = screen.getByRole('radiogroup', { name: /^카테고리/ });
    expect(categoryGroup).toHaveAttribute('aria-required', 'true');
    expect(screen.getByRole('radiogroup', { name: /^소속/ })).toHaveAttribute('aria-required', 'true');
    const categoryRadios = within(categoryGroup).getAllByRole('radio');
    // 고대비(강제 색)에서는 바탕색이 사라진다 — 고른 칩·칸을 시스템 강조색으로 가른다(지원서 선택 타일과 같은 규약).
    for (const radio of [categoryRadios[0], screen.getByRole('radio', { name: /중앙동아리/ })]) {
      expect(radio?.closest('label')).toHaveClass(
        'forced-colors:has-[:checked]:bg-[Highlight]',
        'forced-colors:has-[:checked]:text-[HighlightText]',
        'forced-colors:has-[:checked]:outline-[CanvasText]',
      );
    }
    expect(categoryRadios.map((radio) => radio.closest('label')?.textContent)).toEqual([
      '학술',
      '창작',
      '예술',
      '운동',
      '봉사',
      '종교',
      '취미',
      '기타',
    ]);
    // 기본값을 두지 않는다 — '학술'이 미리 골라져 있으면 잘못 분류된 채 제출되기 쉽다.
    categoryRadios.forEach((radio) => expect(radio).not.toBeChecked());

    await user.click(screen.getByRole('radio', { name: '예술' }));
    await user.click(screen.getByRole('radio', { name: '운동' }));

    expect(screen.getByRole('radio', { name: '운동' })).toBeChecked();
    expect(screen.getByRole('radio', { name: '예술' })).not.toBeChecked();
  });

  it('제출을 시도한 뒤에는 카테고리 미선택 오류를 칩 라디오에 잇는다', () => {
    render(
      <SectionHarness
        showAllErrors
        initialValues={emptyRegistrationValues(APPLICANT)}
        renderSection={(props) => <BasicInfoSection {...props} nameCheckState="idle" />}
      />,
    );
    const academicRadio = screen.getByRole('radio', { name: '학술' });
    // aria-invalid 는 라디오가 아니라 묶음(radiogroup)이 받는다(ARIA — radio 는 aria-invalid 를 지원하지 않는다).
    const categoryGroup = screen.getByRole('radiogroup', { name: /^카테고리/ });
    expect(categoryGroup).toHaveAttribute('aria-invalid', 'true');
    expect(categoryGroup).toHaveAccessibleDescription(collectRegistrationIssues(emptyRegistrationValues(APPLICANT)).category);
    expect(academicRadio).not.toHaveAttribute('aria-invalid');
    expect(academicRadio).toHaveAccessibleDescription(collectRegistrationIssues(emptyRegistrationValues(APPLICANT)).category);
  });

  it('이름 확인이 끝나 사용할 수 있으면 이름 칸 아래에 알린다', () => {
    render(
      <SectionHarness
        initialValues={{ ...emptyRegistrationValues(APPLICANT), name: '두잉 코딩' }}
        renderSection={(props) => <BasicInfoSection {...props} nameCheckState="available" />}
      />,
    );
    expect(screen.getByText('사용할 수 있는 이름이에요')).toBeInTheDocument();
  });

  it('제출을 시도한 뒤에는 소속 미선택 오류를 라디오에 잇고 aria-invalid 로 알린다', () => {
    render(
      <SectionHarness
        showAllErrors
        initialValues={emptyRegistrationValues(APPLICANT)}
        renderSection={(props) => <BasicInfoSection {...props} nameCheckState="idle" />}
      />,
    );
    const centralRadio = screen.getByRole('radio', { name: /중앙동아리/ });
    expect(centralRadio).toHaveAccessibleDescription('중앙동아리인지 단과대 동아리인지 골라 주세요.');
    const typeGroup = screen.getByRole('radiogroup', { name: /^소속/ });
    expect(typeGroup).toHaveAttribute('aria-invalid', 'true');
    expect(typeGroup).toHaveAccessibleDescription('중앙동아리인지 단과대 동아리인지 골라 주세요.');
    expect(centralRadio).not.toHaveAttribute('aria-invalid');
  });
});

describe('IntroSection', () => {
  it('한 줄 소개·활동 소개 칸의 라벨과 안내, 글자 수를 시안 문구로 보인다', () => {
    render(
      <ApiClientProvider client={createApiClient({ baseUrl: 'http://localhost:8080/api/v1' })}>
        <QueryClientProvider client={new QueryClient()}>
          <SectionHarness
            initialValues={{ ...emptyRegistrationValues(APPLICANT), tagline: '골목을 걷고 필름 사진을 찍어요' }}
            renderSection={(props) => <IntroSection {...props} onLogoUploadingChange={vi.fn()} />}
          />
        </QueryClientProvider>
      </ApiClientProvider>,
    );
    expect(screen.getByRole('heading', { name: '동아리 소개' })).toBeInTheDocument();
    expect(screen.getByText('목록 카드에 한 줄로 보여요')).toBeInTheDocument();
    expect(screen.getByText('17 / 20')).toBeInTheDocument();
    expect(screen.getByRole('textbox', { name: /^어떤 활동을 하나요/ })).toBeInTheDocument();
    expect(screen.getByText('승인 뒤 동아리 상세 화면의 소개로 그대로 옮겨져요.')).toBeInTheDocument();
    expect(screen.getByText('0 / 1,500')).toBeInTheDocument();
  });

  it('로고 업로더를 그룹으로 묶어 이름을 단다', () => {
    render(
      <ApiClientProvider client={createApiClient({ baseUrl: 'http://localhost:8080/api/v1' })}>
        <QueryClientProvider client={new QueryClient()}>
          <SectionHarness
            initialValues={emptyRegistrationValues(APPLICANT)}
            renderSection={(props) => <IntroSection {...props} onLogoUploadingChange={vi.fn()} />}
          />
        </QueryClientProvider>
      </ApiClientProvider>,
    );
    expect(screen.getByRole('group', { name: '로고 선택 · 없으면 이름 첫 글자로 보여요' })).toBeInTheDocument();
  });
});

describe('ReviewMaterialsSection', () => {
  function renderReview(initialValues: ClubRegistrationFormValues, showAllErrors = false) {
    render(
      <SectionHarness
        showAllErrors={showAllErrors}
        initialValues={initialValues}
        renderSection={(props) => (
          <ReviewMaterialsSection {...props} lockedApplicantFields={lockedApplicantFields} errorFilterAvailable={false} />
        )}
      />,
    );
  }

  it('소속을 고르기 전에는 먼저 고르라고만 안내하고, 누가 보고 언제 지우는지 알린다', () => {
    renderReview(emptyRegistrationValues(APPLICANT));
    expect(screen.getByText('① 기본 정보에서 소속을 먼저 골라 주세요.')).toBeInTheDocument();
    expect(
      screen.getByText(
        '심사하는 총동아리연합회(총동연)와 두잉 운영팀이 봐요. 총동연은 회원 명단을 학교에 제출할 수 있어요. 승인되면 회장 이름·전화번호만 동아리 페이지에 공개되고, 나머지는 학생들에게 공개되지 않아요. 명단과 지도교수 정보는 심사가 끝나고 45일 뒤 지우고, 회칙은 동아리 기록으로 계속 보관해요.',
      ),
    ).toBeInTheDocument();
    expect(screen.queryByRole('group', { name: '회원 명단' })).toBeNull();
  });

  it('중앙이면 요건 4개와 명단·지도교수·회칙을 보이고, 채운 요건은 충족으로 읽힌다', () => {
    renderReview({
      ...emptyRegistrationValues(APPLICANT),
      centralClub: true,
      advisorName: '이교수',
      advisorDepartment: '컴퓨터공학과',
      advisorConsentConfirmed: true,
    });
    const requirements = within(screen.getByRole('list', { name: '심사 요건' })).getAllByRole('listitem');
    expect(requirements.map((item) => item.textContent)).toEqual([
      '회원 25명 이상 (지금 1명), 아직',
      '회장 · 부회장 · 총무, 아직',
      '지도교수 승낙, 충족',
      '회칙 필수 3항목, 아직',
    ]);
    expect(screen.getByRole('group', { name: '회원 명단' })).toBeInTheDocument();
    expect(screen.getByRole('textbox', { name: /^성함/ })).toHaveValue('이교수');
    expect(screen.getByRole('textbox', { name: /^소속/ })).toHaveValue('컴퓨터공학과');
    expect(
      screen.getByRole('checkbox', { name: '지도교수님께 지도를 맡아 주시겠다는 승낙을 받았어요' }),
    ).toBeChecked();
    expect(screen.getByRole('textbox', { name: /^회칙/ })).toBeInTheDocument();
    expect(screen.getByText('한글·워드 파일의 내용을 붙여 넣되, 사람 이름·연락처와 서명란은 빼 주세요.')).toBeInTheDocument();
    expect(screen.getByText('0 / 20,000')).toBeInTheDocument();
    expect(screen.getByText('회칙에 아래 내용이 들어 있나요?')).toBeInTheDocument();
    expect(screen.getByRole('checkbox', { name: '동아리 재정 및 회계 관리' })).toBeInTheDocument();
  });

  it('인원은 찼는데 틀린 행이 있으면 요건에 확인할 행이 있다고 덧붙인다', () => {
    const base = emptyRegistrationValues(APPLICANT);
    const rows = Array.from({ length: 25 }, (_, index) => ({
      rowKey: `row-${index}`,
      name: `회원${index}`,
      studentId: String(20990001 + index),
      department: '경영학과',
      phone: index === 19 ? '010-1' : '010-2000-0000',
    }));
    renderReview({ ...base, centralClub: true, members: [...base.members, ...rows] });
    expect(screen.getByText('회원 25명 이상 (지금 26명, 확인할 행 있음)')).toBeInTheDocument();
  });

  it('지도교수 성함·소속 칸은 브라우저 자동 완성을 끈다 — 함께 쓰는 PC 에 남이 적은 값이 남지 않게(명단 칸과 같다)', () => {
    renderReview({ ...emptyRegistrationValues(APPLICANT), centralClub: true });
    expect(screen.getByRole('textbox', { name: /^성함/ })).toHaveAttribute('autocomplete', 'off');
    expect(screen.getByRole('textbox', { name: /^소속/ })).toHaveAttribute('autocomplete', 'off');
  });

  it('단과대면 명단 대신 회원 수 숫자만 받고, 지도교수·회칙은 선택이다', async () => {
    const user = userEvent.setup();
    renderReview({ ...emptyRegistrationValues(APPLICANT), centralClub: false });
    expect(screen.queryByRole('group', { name: '회원 명단' })).toBeNull();
    const requirements = within(screen.getByRole('list', { name: '심사 요건' })).getAllByRole('listitem');
    expect(requirements.map((item) => item.textContent)).toEqual(['회원 수, 아직', '지도교수선택', '회칙선택']);

    const memberCountInput = screen.getByRole('textbox', { name: /^회원 수/ });
    await user.type(memberCountInput, '1a2b3c4');
    expect(memberCountInput).toHaveValue('123');
  });

  it('단과대에서 회칙을 적으면 3항목 체크를 보이되 고르지 않아도 오류가 없다', async () => {
    const user = userEvent.setup();
    renderReview({ ...emptyRegistrationValues(APPLICANT), centralClub: false, memberCount: '12' }, true);
    expect(screen.queryByRole('checkbox', { name: '회원의 자격 및 의무' })).toBeNull();

    await user.type(screen.getByRole('textbox', { name: /^회칙/ }), '제1조 목적');

    expect(screen.getByRole('checkbox', { name: '회원의 자격 및 의무' })).not.toBeChecked();
    expect(screen.queryByText(/들어 있는지 확인해 주세요/)).toBeNull();
  });
});

describe('RepresentativeSection', () => {
  it('신청자 계정 정보를 보이고, 설정 링크·동의 3개·처리방침 링크를 둔다', () => {
    render(
      <SectionHarness
        initialValues={emptyRegistrationValues(APPLICANT)}
        renderSection={(props) => <RepresentativeSection {...props} applicant={APPLICANT} />}
      />,
    );
    expect(screen.getByText('김두잉')).toBeInTheDocument();
    expect(screen.getByText('20260001')).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: '대표자 확인' })).toBeInTheDocument();
    expect(screen.getByText('연락처')).toBeInTheDocument();
    // 계정 정보가 바뀌었으면 내 정보 수정 화면(/me/settings — 이름·전공·전화번호)에서 고친다. 전화번호는 바꾸면 로그인이 끊겨 미리 알린다.
    expect(screen.getByRole('link', { name: '내 정보 고치기(새 탭)' })).toHaveAttribute('href', '/me/settings');
    expect(screen.getByText(/전화번호를 바꾸면 다시 로그인해야 해서 지금 적은\s+내용이 사라져요/)).toBeInTheDocument();
    expect(screen.getByRole('checkbox', { name: '(필수) 개인정보 수집·이용에 동의해요' })).not.toBeChecked();
    expect(
      screen.getByRole('checkbox', {
        name: '(필수) 명단에 적은 회원·임원·지도교수에게 위 내용을 미리 알렸고, 원하지 않는 분은 뺐어요',
      }),
    ).not.toBeChecked();
    expect(screen.getByRole('checkbox', { name: '(필수) 내 개인정보를 총동아리연합회와 학교에 제공하는 데 동의해요' })).not.toBeChecked();
    expect(screen.getByRole('link', { name: '내용 보기' })).toHaveAttribute('href', '/terms#privacy');
  });

  it.each([
    [true, '이름, 학번, 학과, 전화번호, 임원 직책', /심사가 끝난 뒤\(승인·반려·취소\) 45일, 신청자 이름·학번은 회원 탈퇴 후 45일/],
    // 소속을 고르기 전에는 더 넓은 중앙동아리 기준으로 알린다.
    [null, '이름, 학번, 학과, 전화번호, 임원 직책', /심사가 끝난 뒤\(승인·반려·취소\) 45일/],
    [false, '이름, 학번', /^신청자 이름·학번은 회원 탈퇴 후 45일$/],
  ])('동의 칸 앞에서 목적·항목·보유 기간·거부권을 알린다(중앙동아리 %s)', (centralClub, items, retention) => {
    render(
      <SectionHarness
        initialValues={{ ...emptyRegistrationValues(APPLICANT), centralClub }}
        renderSection={(props) => <RepresentativeSection {...props} applicant={APPLICANT} />}
      />,
    );
    const heading = screen.getByRole('heading', { name: '개인정보 수집·이용 안내' });
    const collection = within(heading.parentElement as HTMLElement);
    expect(collection.getByText(/^동아리 등록 신청 접수·심사와 결과 안내/)).toBeInTheDocument();
    expect(collection.getByText(items)).toBeInTheDocument();
    expect(collection.getByText(retention)).toBeInTheDocument();
    expect(screen.getByText(/회장\(신청자\) 이름과 계정에 등록된 전화번호가 누구에게나 공개돼요/)).toBeInTheDocument();
    expect(collection.getByText(/동의하지 않으면 등록 신청을 할 수 없어요/)).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: '개인정보 제3자 제공 안내' })).toBeInTheDocument();
    const consent = screen.getByRole('checkbox', { name: /개인정보 수집·이용에 동의해요/ });
    expect(heading.compareDocumentPosition(consent) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it('종교 동아리에서만 민감정보(종교) 동의와 동의 요청 글을 두고, 단과대에는 지도교수 안내만 둔다', () => {
    const renderWith = (patch: Partial<ClubRegistrationFormValues>) =>
      render(
        <SectionHarness
          showAllErrors
          initialValues={{ ...emptyRegistrationValues(APPLICANT), ...patch }}
          renderSection={(props) => <RepresentativeSection {...props} applicant={APPLICANT} />}
        />,
      );
    const memberNotice = { name: '명단에 적은 분들에게 이렇게 알려 주세요' };

    const religion = renderWith({ centralClub: true, division: '종교' });
    expect(screen.getByRole('checkbox', { name: /민감정보\(종교\) 처리와 제공에 나도 동의하고/ })).toHaveAccessibleDescription(
      '종교 동아리는 민감정보(종교) 처리에 명단의 모든 분에게 따로 동의를 받아야 합니다.',
    );
    expect(screen.getByText(/동의하시면 “동의합니다”라고 답해 주세요/)).toBeInTheDocument();
    religion.unmount();

    const academic = renderWith({ centralClub: true, division: '학술' });
    expect(screen.queryByRole('checkbox', { name: /민감정보/ })).toBeNull();
    expect(screen.getByRole('heading', memberNotice)).toBeInTheDocument();
    academic.unmount();

    renderWith({ centralClub: false });
    expect(screen.queryByRole('heading', memberNotice)).toBeNull();
    expect(screen.getByText(/신청서에 지도교수의 이름·소속을 적어/)).toBeInTheDocument();
    expect(screen.getByRole('checkbox', { name: '(필수) 내 개인정보를 총동아리연합회에 제공하는 데 동의해요' })).not.toBeChecked();
    expect(screen.getByRole('checkbox', { name: /다른 사람의 정보를 적었다면/ })).toBeInTheDocument();
  });

  it('계정 연락처는 명단 1행과 같이 하이픈 형식으로 보인다', () => {
    const applicant = { ...APPLICANT, phone: '01012345678' };
    render(
      <SectionHarness
        initialValues={emptyRegistrationValues(applicant)}
        renderSection={(props) => <RepresentativeSection {...props} applicant={applicant} />}
      />,
    );
    expect(screen.getByText('010-1234-5678')).toBeInTheDocument();
  });

  it('제출을 시도한 뒤 빠진 동의는 체크박스에 오류를 잇는다', () => {
    render(
      <SectionHarness
        showAllErrors
        initialValues={emptyRegistrationValues(APPLICANT)}
        renderSection={(props) => <RepresentativeSection {...props} applicant={APPLICANT} />}
      />,
    );
    expect(screen.getByRole('checkbox', { name: /개인정보 수집·이용에 동의해요/ })).toHaveAccessibleDescription(
      '개인정보 수집·이용에 동의해야 합니다.',
    );
  });
});

describe('RegistrationPreviewCard', () => {
  it('카드 미리보기는 보조기술에서 숨기고 설명 라벨만 읽히게 한다', () => {
    const { container } = render(
      <RegistrationPreviewCard club={toPreviewClub({ ...emptyRegistrationValues(APPLICANT), name: '두잉 코딩' })} />,
    );
    expect(screen.getByText('승인되면 동아리 목록에 이렇게 보여요')).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: '두잉 코딩' })).toBeNull();
    expect(container.querySelector('[aria-hidden="true"] h3')).toHaveTextContent('두잉 코딩');
    expect(container.querySelector('a')).toBeNull();
  });
});
