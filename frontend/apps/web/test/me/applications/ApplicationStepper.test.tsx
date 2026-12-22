import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import type { MyApplicationDetail } from '@duing/types';
import { ApplicationStepper } from '@/app/me/applications/[applicationId]/_components/ApplicationStepper';

// phase 기반 재배선 — applicantPhase 가 stepper 활성 단계·문구를 결정한다.
// 서류검토 단계 제거 + 면접 단계는 면접 모집에서만 (스펙 §5-5):
//   면접 모집   : 지원 완료(0) → 면접 대상(1) → 면접 일정 배정 완료(2) → 최종 결과(3)
//   비면접 모집 : 지원 완료(0) → 최종 결과(1)
//   WAITING_*/AVAILABILITY_*/RESPONDED/NO_SLOT_REPORTED/SCHEDULING → 1 / SCHEDULED → 2
//   NOT_APPLICABLE·null → status fallback (SUBMITTED·ON_HOLD→0 / ACCEPTED·REJECTED→마지막)

type StepperDetail = Pick<
  MyApplicationDetail,
  | 'status'
  | 'recruitmentStatus'
  | 'interviewAvailabilityCount'
  | 'interview'
  | 'availabilityDeadline'
  | 'useInterview'
  | 'endedByClubDeactivation'
>;

function makeDetail(overrides: Partial<StepperDetail> = {}): StepperDetail {
  return {
    status: 'SUBMITTED',
    recruitmentStatus: 'OPEN',
    interviewAvailabilityCount: 0,
    interview: null,
    availabilityDeadline: null,
    useInterview: true,
    ...overrides,
  };
}

describe('ApplicationStepper (phase 기반)', () => {
  it('면접 모집 스테퍼에는 서류검토 단계가 없다', () => {
    render(<ApplicationStepper detail={makeDetail()} phase={null} />);
    expect(screen.queryByText('서류 검토 중')).not.toBeInTheDocument();
    expect(screen.getAllByRole('listitem')).toHaveLength(4);
  });

  it('비면접 모집 스테퍼에는 면접 단계가 없다 — 지원 완료·최종 결과 2단계', () => {
    render(
      <ApplicationStepper
        detail={makeDetail({ useInterview: false })}
        phase={'NOT_APPLICABLE'}
      />,
    );
    const stepLabels = screen.getAllByRole('listitem').map((item) => item.textContent);
    expect(stepLabels).toEqual(['지원 완료', '최종 결과']);
    expect(screen.queryByText('면접 대상')).not.toBeInTheDocument();
    expect(screen.queryByText('면접 일정 배정 완료')).not.toBeInTheDocument();
  });

  it('비면접 모집 + status=ACCEPTED 는 마지막 단계(최종 합격)가 활성이다', () => {
    render(
      <ApplicationStepper
        detail={makeDetail({ useInterview: false, status: 'ACCEPTED' })}
        phase={'NOT_APPLICABLE'}
      />,
    );
    const activeStep = screen.getByRole('listitem', { current: 'step' });
    expect(activeStep).toHaveTextContent('최종 합격');
  });

  it('SUBMITTED 와 ON_HOLD 는 지원자에게 동일하게 지원 완료(0단계)로 보인다', () => {
    const submitted = render(
      <ApplicationStepper detail={makeDetail({ status: 'SUBMITTED' })} phase={null} />,
    );
    const submittedSteps = screen.getAllByRole('listitem').map((item) => item.textContent);
    const submittedActive = screen.getByRole('listitem', { current: 'step' }).textContent;
    submitted.unmount();

    render(<ApplicationStepper detail={makeDetail({ status: 'ON_HOLD' })} phase={null} />);
    const onHoldSteps = screen.getAllByRole('listitem').map((item) => item.textContent);
    const onHoldActive = screen.getByRole('listitem', { current: 'step' }).textContent;

    expect(onHoldSteps).toEqual(submittedSteps);
    expect(onHoldActive).toBe(submittedActive);
    expect(onHoldActive).toBe('지원 완료');
  });

  it('phase=AVAILABILITY_REQUESTED 이면 면접 대상 단계가 활성이고 안내 문구가 보인다', () => {
    render(
      <ApplicationStepper
        detail={makeDetail({ status: 'INTERVIEW_PENDING' })}
        phase={'AVAILABILITY_REQUESTED'}
      />,
    );
    const activeStep = screen.getByRole('listitem', { current: 'step' });
    expect(activeStep).toHaveTextContent('면접 대상');
    // 안내 문구 — AVAILABILITY_REQUESTED description
    expect(screen.getByRole('status')).toBeInTheDocument();
    expect(screen.getByRole('status').textContent).toContain('가능 시간');
  });

  it('phase=SCHEDULED 이면 면접 일정 배정 완료 단계가 활성이다', () => {
    render(
      <ApplicationStepper
        detail={makeDetail({ status: 'INTERVIEW_PENDING' })}
        phase={'SCHEDULED'}
      />,
    );
    const activeStep = screen.getByRole('listitem', { current: 'step' });
    expect(activeStep).toHaveTextContent('면접 일정 배정 완료');
  });

  it('phase=NOT_APPLICABLE + status=ACCEPTED → 마지막 단계 최종 합격', () => {
    render(
      <ApplicationStepper
        detail={makeDetail({ status: 'ACCEPTED' })}
        phase={'NOT_APPLICABLE'}
      />,
    );
    const activeStep = screen.getByRole('listitem', { current: 'step' });
    expect(activeStep).toHaveTextContent('최종 합격');
  });

  it('모집이 마감된 미결 지원은 마지막 단계 라벨이 결과 미발표로 바뀐다', () => {
    render(
      <ApplicationStepper
        detail={makeDetail({ status: 'SUBMITTED', recruitmentStatus: 'CLOSED' })}
        phase={'NOT_APPLICABLE'}
      />,
    );

    expect(screen.getByText('결과 미발표')).toBeInTheDocument();
    expect(screen.queryByText('최종 결과')).toBeNull();
  });

  it('모집이 마감되면 면접 회차 준비 안내 대신 종료 안내를 보여준다 — 마감 후에는 회차를 만들 수 없다', () => {
    render(
      <ApplicationStepper
        detail={makeDetail({ status: 'INTERVIEW_PENDING', recruitmentStatus: 'CLOSED' })}
        phase={'WAITING_ROUND'}
      />,
    );

    const guide = screen.getByRole('status');
    expect(guide.textContent).toContain('모집이 종료되어');
    expect(guide.textContent).not.toContain('준비 중');
  });

  it('phase=null(로딩 중) + status=SUBMITTED → 기존 status fallback(0단계)', () => {
    render(
      <ApplicationStepper
        detail={makeDetail({ status: 'SUBMITTED' })}
        phase={null}
      />,
    );
    const activeStep = screen.getByRole('listitem', { current: 'step' });
    expect(activeStep).toHaveTextContent('지원 완료');
  });
});

describe('ApplicationStepper — 운영 중단으로 끝난 지원', () => {
  const activeDot = () =>
    screen.getByRole('listitem', { current: 'step' }).querySelector<HTMLElement>('[aria-hidden="true"] > span');

  it('운영 중단 정리로 불합격된 지원은 마지막 마디가 "선발 종료"이고 안내 문장을 보인다 — 강조색은 회색', () => {
    render(
      <ApplicationStepper
        detail={makeDetail({ status: 'REJECTED', recruitmentStatus: 'CLOSED', endedByClubDeactivation: true })}
        phase={'NOT_APPLICABLE'}
      />,
    );
    expect(screen.getByRole('listitem', { current: 'step' })).toHaveTextContent('선발 종료');
    expect(screen.queryByText('최종 불합격')).toBeNull();
    expect(screen.getByRole('status')).toHaveTextContent('동아리 운영 중단으로 선발이 끝났어요');
    // 불합격 경고색(danger)·진행 초록(ink-soft)이 아니라 결과 없이 종료와 같은 회색(neutral-mid)
    expect(activeDot()?.style.background).toContain('var(--neutral-mid)');
  });

  it('면접 phase 캐시가 남아 있어도 활성 마디는 마지막(선발 종료)이다', () => {
    render(
      <ApplicationStepper
        detail={makeDetail({ status: 'REJECTED', recruitmentStatus: 'CLOSED', endedByClubDeactivation: true })}
        phase={'SCHEDULED'}
      />,
    );
    expect(screen.getByRole('listitem', { current: 'step' })).toHaveTextContent('선발 종료');
  });

  it.each([false, undefined])('운영진 불합격·이전 백엔드(표시 칸 %s)는 지금처럼 "최종 불합격"·경고색이다', (endedByClubDeactivation) => {
    render(
      <ApplicationStepper
        detail={makeDetail({ status: 'REJECTED', recruitmentStatus: 'CLOSED', endedByClubDeactivation })}
        phase={'NOT_APPLICABLE'}
      />,
    );
    expect(screen.getByRole('listitem', { current: 'step' })).toHaveTextContent('최종 불합격');
    expect(screen.queryByText('동아리 운영 중단으로 선발이 끝났어요')).toBeNull();
    expect(activeDot()?.style.background).toContain('var(--danger)');
  });
});

describe('ApplicationStepper — 면접 요청이 오는 곳 안내', () => {
  const HINT = '면접 요청은 두잉 알림과 이 화면에 표시돼요. 두잉은 문자나 메일로 알리지 않으니 자주 확인해 주세요.';

  it.each([
    ['접수', { status: 'SUBMITTED' }, 'NOT_APPLICABLE'],
    ['보류(접수와 같게 보인다)', { status: 'ON_HOLD' }, 'NOT_APPLICABLE'],
    ['접수 — 면접 조회 전', { status: 'SUBMITTED' }, null],
    ['회차 대기', { status: 'INTERVIEW_PENDING' }, 'WAITING_ROUND'],
    ['다음 회차 대기', { status: 'INTERVIEW_PENDING' }, 'WAITING_NEXT_ROUND'],
  ] as const)('%s 상태에서는 안내를 보인다', (_label, overrides, phase) => {
    render(<ApplicationStepper detail={makeDetail(overrides)} phase={phase} />);
    expect(screen.getByText(HINT)).toBeInTheDocument();
  });

  it.each([
    ['면접을 쓰지 않는 모집', { status: 'SUBMITTED', useInterview: false }, 'NOT_APPLICABLE'],
    ['끝난 모집', { status: 'SUBMITTED', recruitmentStatus: 'CLOSED' }, 'NOT_APPLICABLE'],
    ['이미 요청을 받음', { status: 'INTERVIEW_PENDING' }, 'AVAILABILITY_REQUESTED'],
    ['이미 요청을 받았는데 상세가 옛 값(접수)', { status: 'SUBMITTED' }, 'AVAILABILITY_REQUESTED'],
    ['일정 확정', { status: 'INTERVIEW_PENDING' }, 'SCHEDULED'],
    ['면접 대상 — 면접 조회 전', { status: 'INTERVIEW_PENDING' }, null],
    ['결과가 나옴', { status: 'REJECTED' }, 'NOT_APPLICABLE'],
    ['결과가 나왔는데 면접 단계가 옛 값', { status: 'REJECTED' }, 'WAITING_ROUND'],
  ] as const)('%s 에서는 보이지 않는다', (_label, overrides, phase) => {
    render(<ApplicationStepper detail={makeDetail(overrides)} phase={phase} />);
    expect(screen.queryByText(HINT)).toBeNull();
  });
});
