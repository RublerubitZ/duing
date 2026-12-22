import type { MyApplicationDetail, ApplicantInterviewPhase } from '@duing/types';

import {
  APPLICATION_CLOSED_WITHOUT_RESULT_LABEL,
  APPLICATION_ENDED_BY_CLUB_DEACTIVATION_DESCRIPTION,
  APPLICATION_ENDED_BY_CLUB_DEACTIVATION_LABEL,
  APPLICATION_STATUS_APPLICANT_LABEL,
  isClosedWithoutResult,
  isEndedByClubDeactivation,
  isRecruitmentClosed,
} from '@/app/_constants/application-status';

import { getInterviewPhaseGuide } from '../_utils/interviewPhaseGuide';

// 결과 없이 종료된 지원의 안내. P1 에서 마감 후 최종 결과 확정이 허용되어도 모순되지 않도록
// "결과가 아직 나오지 않았다"까지만 말하고 종결을 단정하지 않는다.
const CLOSED_WITHOUT_RESULT_GUIDE = '모집이 종료되어 결과가 아직 발표되지 않았습니다.';

// 들어와 보지 않으면 요청과 응답 마감을 모른다.
const INTERVIEW_REQUEST_CHANNEL_HINT = '면접 요청은 두잉 알림과 이 화면에 표시돼요. 두잉은 문자나 메일로 알리지 않으니 자주 확인해 주세요.';

// 지원자 my-page 진행 stepper (applicantPhase 기반, §9.3).
//
// 서류검토 단계는 제거하고, 면접 단계는 면접 모집(useInterview=true)에서만 표시한다 (스펙 §5-5).
//   면접 모집   : 지원 완료(0) → 면접 대상(1) → 면접 일정 배정 완료(2) → 최종 결과(3)
//   비면접 모집 : 지원 완료(0) → 최종 결과(1)
// 목록 행(ApplicationsPage deriveSteps)·홈 미니 막대(SectionApply)도 같은 규칙이다.
//
// 활성 단계 결정:
//   면접 모집 + phase != null && phase != 'NOT_APPLICABLE' → guide.stepIndex 우선
//     WAITING_*/AVAILABILITY_*/RESPONDED/NO_SLOT_REPORTED/SCHEDULING → 1
//     SCHEDULED → 2
//   그 외(비면접 모집 · NOT_APPLICABLE · phase=null 로딩 중) → status fallback
//     SUBMITTED·ON_HOLD → 0 (보류는 지원자에게 심사 중과 동일) /
//     INTERVIEW_PENDING → 면접 대상 / ACCEPTED·REJECTED → 마지막
//
// 안내 문구: guide.description 을 role=status 영역에 표시.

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

type Props = {
  detail: StepperDetail;
  // 지원자 면접 진행 phase — null 이면 로딩 중으로 간주해 status fallback 사용.
  phase: ApplicantInterviewPhase | null;
};

type StepKey =
  | 'submitted'
  | 'interview-pending'
  | 'interview-assigned'
  | 'finalized';

type StepDef = {
  key: StepKey;
  defaultLabel: string;
};

// 단계 이름 중 상태와 1:1 로 대응하는 것은 지원자 라벨 SoT 를 소비한다 (스펙 §5-4).
// 'submitted'·'interview-assigned'·'finalized' 는 상태가 아니라 진행 마디라 자체 문구를 쓴다.
const STEPS_WITH_INTERVIEW: readonly StepDef[] = [
  { key: 'submitted', defaultLabel: '지원 완료' },
  { key: 'interview-pending', defaultLabel: APPLICATION_STATUS_APPLICANT_LABEL.INTERVIEW_PENDING },
  { key: 'interview-assigned', defaultLabel: '면접 일정 배정 완료' },
  { key: 'finalized', defaultLabel: '최종 결과' },
];

const STEPS_WITHOUT_INTERVIEW: readonly StepDef[] = [
  { key: 'submitted', defaultLabel: '지원 완료' },
  { key: 'finalized', defaultLabel: '최종 결과' },
];

// 면접 모집 STEPS 에서 '면접 대상' 의 index — guide.stepIndex 1 과 동일하다.
const INTERVIEW_PENDING_STEP_INDEX = 1;

function resolveSteps(useInterview: boolean): readonly StepDef[] {
  return useInterview ? STEPS_WITH_INTERVIEW : STEPS_WITHOUT_INTERVIEW;
}

function resolveActiveStepIndexFromStatus(detail: StepperDetail): number {
  switch (detail.status) {
    case 'SUBMITTED':
    case 'ON_HOLD':
      return 0;
    case 'INTERVIEW_PENDING':
      // 비면접 모집엔 면접 단계가 없어 지원 완료에 머문다 (운영진이 면접을 끈 모집에 남은 면접 대상).
      return detail.useInterview ? INTERVIEW_PENDING_STEP_INDEX : 0;
    case 'ACCEPTED':
    case 'REJECTED':
      return resolveSteps(detail.useInterview).length - 1;
    default: {
      const _exhaustive: never = detail.status;
      void _exhaustive;
      return 0;
    }
  }
}

function resolveActiveStepIndex(
  phase: ApplicantInterviewPhase | null,
  detail: StepperDetail,
): number {
  // 비면접 모집엔 면접 단계가 없으므로 phase 로 활성 단계를 정하지 않는다.
  if (detail.useInterview && phase !== null && phase !== 'NOT_APPLICABLE') {
    const guide = getInterviewPhaseGuide(phase);
    if (guide !== null) {
      // guide.stepIndex: 1=면접 대상, 2=면접 일정 배정 완료
      return guide.stepIndex;
    }
  }
  // NOT_APPLICABLE 또는 로딩 중(null) → status fallback
  return resolveActiveStepIndexFromStatus(detail);
}

function resolveStepLabel(step: StepDef, detail: StepperDetail): string {
  if (step.key !== 'finalized') return step.defaultLabel;
  // 운영 중단 정리로 끝난 불합격은 운영진이 내린 결과가 아니다 — "최종 불합격"이 아니라 "선발 종료".
  if (isEndedByClubDeactivation(detail.status, detail.endedByClubDeactivation)) {
    return APPLICATION_ENDED_BY_CLUB_DEACTIVATION_LABEL;
  }
  if (detail.status === 'ACCEPTED' || detail.status === 'REJECTED') {
    return APPLICATION_STATUS_APPLICANT_LABEL[detail.status];
  }
  // 결과가 나오지 않은 채 모집이 끝났다 — 마지막 마디를 미래형("최종 결과")으로 두면 거짓이 된다.
  if (isClosedWithoutResult(detail.status, detail.recruitmentStatus)) {
    return APPLICATION_CLOSED_WITHOUT_RESULT_LABEL;
  }
  return step.defaultLabel;
}

export function ApplicationStepper({ detail, phase }: Props) {
  const steps = resolveSteps(detail.useInterview);
  const recruitmentClosed = isRecruitmentClosed(detail.recruitmentStatus);
  const closedWithoutResult = isClosedWithoutResult(detail.status, detail.recruitmentStatus);
  const endedByDeactivation = isEndedByClubDeactivation(detail.status, detail.endedByClubDeactivation);
  // 결과 없이 끝난 지원(운영 중단으로 선발이 끝난 지원 포함)은 어느 마디도 "진행 중"이 아니다 — 면접 마디에 활성 커서를 남기면
  // 목록 화면(진행 점을 없앤다)과 정반대로 그려진다. 면접 phase 캐시가 남아 있어도 마지막 마디로 밀어 멈춘 지점을 표시한다.
  const activeIndex = closedWithoutResult || endedByDeactivation
    ? steps.length - 1
    : resolveActiveStepIndex(phase, detail);
  const isFinalReject = detail.status === 'REJECTED' && !endedByDeactivation;

  // 운영 중단 정리로 끝난 지원은 모집 상태와 상관없이 그 안내를 먼저 띄운다(정리는 OPEN·CLOSED 모집을 가리지 않는다).
  // 그 밖에 마감된 모집에서는 면접 phase 안내가 전부 성립하지 않는다 — 회차 생성도, 시간 선택도 막혀 있고
  // 면접 카드(CTA 를 가진 쪽)도 함께 접힌다. 결과가 아직 없을 때만 종료 안내를 대신 띄운다.
  const guideDescription: string | null = endedByDeactivation
    ? APPLICATION_ENDED_BY_CLUB_DEACTIVATION_DESCRIPTION
    : recruitmentClosed
    ? (closedWithoutResult ? CLOSED_WITHOUT_RESULT_GUIDE : null)
    : detail.useInterview && phase !== null && phase !== 'NOT_APPLICABLE'
      ? (getInterviewPhaseGuide(phase)?.description ?? null)
      : null;
  // 면접 요청을 아직 받지 않은 지원자에게만 보인다. 보류는 접수와 같게 보여야 하므로 함께 묶는다(스펙 §1-1).
  // 접수에서도 면접 단계를 함께 본다 — 상세가 옛 캐시(접수)인 채 면접 조회가 먼저 끝나면 이미 요청이 와 있을 수 있다.
  const awaitsInterviewRequest =
    detail.useInterview &&
    !recruitmentClosed &&
    (((detail.status === 'SUBMITTED' || detail.status === 'ON_HOLD') &&
      (phase === null || phase === 'NOT_APPLICABLE')) ||
      (detail.status === 'INTERVIEW_PENDING' && (phase === 'WAITING_ROUND' || phase === 'WAITING_NEXT_ROUND')));

  return (
    <section
      aria-labelledby="application-stepper-title"
      style={{
        background: 'var(--paper)',
        border: '1px solid var(--gray-line)',
        borderRadius: 14,
        padding: '16px 18px',
      }}
    >
      <h3
        id="application-stepper-title"
        style={{
          fontSize: 12,
          fontWeight: 700,
          color: 'var(--ink-deep)',
          margin: 0,
          marginBottom: 14,
        }}
      >
        지원 진행 단계
      </h3>

      <ol
        style={{
          display: 'grid',
          gridTemplateColumns: `repeat(${steps.length}, 1fr)`,
          gap: 4,
          margin: 0,
          padding: 0,
          listStyle: 'none',
          position: 'relative',
        }}
      >
        {steps.map((step, index) => {
          const isActive = index === activeIndex;
          const isPast = index < activeIndex;
          // 마지막 마디의 강조색 — 불합격은 경고색, 결과 없이 종료·운영 중단으로 선발 종료는 중립 회색.
          // 진행 초록을 그대로 쓰면 "여기까지 잘 진행됨"으로 읽혀 종료 사실이 흐려진다(isFinalReject 가 거짓이면 null → 초록).
          const finalAccent = isFinalReject ? 'var(--danger)' : closedWithoutResult || endedByDeactivation ? 'var(--neutral-mid)' : null;
          const isAccentedFinal = step.key === 'finalized' && isActive && finalAccent !== null;

          const dotColor = isAccentedFinal
            ? finalAccent
            : isPast || isActive
            ? 'var(--ink-soft)'
            : 'var(--gray-line)';
          const dotBackground = isActive ? 'var(--paper)' : dotColor;
          const dotBorder = isAccentedFinal ? finalAccent : isPast || isActive ? 'var(--ink-soft)' : 'var(--gray-line)';
          const labelColor = isPast || isActive ? 'var(--ink-deep)' : 'var(--charcoal-3)';

          return (
            <li
              key={step.key}
              aria-current={isActive ? 'step' : undefined}
              style={{
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                gap: 6,
                position: 'relative',
                zIndex: 1,
              }}
            >
              <div
                aria-hidden="true"
                style={{
                  width: 18,
                  height: 18,
                  borderRadius: '50%',
                  background: dotBackground,
                  border: `2px solid ${dotBorder}`,
                  display: 'grid',
                  placeItems: 'center',
                }}
              >
                {isActive && !isAccentedFinal && (
                  <span
                    style={{
                      width: 7,
                      height: 7,
                      borderRadius: '50%',
                      background: 'var(--ink-soft)',
                    }}
                  />
                )}
                {isActive && isAccentedFinal && (
                  <span
                    style={{
                      width: 7,
                      height: 7,
                      borderRadius: '50%',
                      background: finalAccent ?? 'var(--danger)',
                    }}
                  />
                )}
              </div>
              <span
                style={{
                  fontSize: 11,
                  fontWeight: isActive ? 700 : 600,
                  color: labelColor,
                  textAlign: 'center',
                  lineHeight: 1.25,
                  whiteSpace: 'nowrap',
                }}
              >
                {resolveStepLabel(step, detail)}
              </span>
            </li>
          );
        })}
      </ol>

      {guideDescription && (
        <p
          role="status"
          style={{
            marginTop: 14,
            marginBottom: 0,
            padding: '10px 12px',
            borderRadius: 10,
            background: 'var(--sage-tint)',
            color: 'var(--ink-deep)',
            fontSize: 12.5,
            lineHeight: 1.5,
          }}
        >
          {guideDescription}
        </p>
      )}
      {awaitsInterviewRequest && (
        <p style={{ marginTop: 10, marginBottom: 0, color: 'var(--charcoal-2)', fontSize: 12, lineHeight: 1.5, wordBreak: 'keep-all' }}>
          {INTERVIEW_REQUEST_CHANNEL_HINT}
        </p>
      )}
    </section>
  );
}
