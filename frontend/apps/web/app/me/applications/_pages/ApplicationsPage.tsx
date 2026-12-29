'use client';

import { useState, useEffect, useMemo } from 'react';

import { notFound } from 'next/navigation';

import {
  formatDateKst,
  formatTimeKst,
  kstDateTimeFormatter,
  parseKstInstant,
  useMyApplicationsQuery,
  useMyApplicationDetailQuery,
  useMyInterviewsQueries,
} from '@duing/hooks';
import type {
  ApplicationSummary,
  ApplicationStatus,
  AssignedInterview,
  ClubCategory,
  RecruitmentStatus,
} from '@duing/types';

import { ExploreNav } from '@/app/_components/ExploreNav';
import {
  APPLICATION_STATUS_APPLICANT_LABEL,
  isClosedWithoutResult,
  isEndedByClubDeactivation,
} from '@/app/_constants/application-status';
import { useHydrated } from '@/app/_lib/useHydrated';
import { useIsMobileExplore } from '@/app/clubs/_lib/useIsMobileExplore';
import { ListRowsSkeleton } from '@/components/loading/Skeleton';

import { FILTERS, STATUS_TO_FILTER, PAGE_PAD, PAGE_MAX } from '../_constants/data';
import type { App, FilterKey, Counts, Logo, AppStatus, Step } from '../_constants/data';
import { ApplyStatusHero } from '../_components/ApplyStatusHero';
import { ApplyTopTabs } from '../_components/ApplyTopTabs';
import { ApplyRow, MobileApplyRow } from '../_components/ApplyRow';
import { InterviewTodoCards, InterviewTodoRespondModal } from '../_components/InterviewTodoCard';
import type { InterviewTodo } from '../_components/InterviewTodoCard';
import { ApplySummaryCard } from '../_components/ApplySummaryCard';
import { StageFilterCard } from '../_components/StageFilterCard';
import { InfoNoteBox } from '../_components/InfoNoteBox';
import { ApplyDetailModal } from '../_components/ApplyDetailModal';

const CATEGORY_LABELS: Record<ClubCategory, string> = {
  ACADEMIC:  '학술',
  CREATION:  '창작',
  ART:       '예술',
  SPORTS:    '운동',
  VOLUNTEER: '봉사',
  RELIGION:  '종교',
  HOBBY:     '취미',
  OTHER:     '기타',
};

export function toAppStatus(
  status: ApplicationStatus,
  interview: AssignedInterview | null,
  recruitmentStatus: RecruitmentStatus | undefined,
  endedByClubDeactivation?: boolean,
): AppStatus {
  // 모집이 마감됐는데 결과가 없으면 진행 표기(심사 중·면접)는 전부 거짓이다 — 상태 파생 전에 가른다.
  if (isClosedWithoutResult(status, recruitmentStatus)) return 'closed-unresolved';
  // 운영 중단 정리로 끝난 불합격 — 운영진 불합격('failed')과 가른다. 이전 백엔드(칸 없음)는 'failed' 그대로.
  if (isEndedByClubDeactivation(status, endedByClubDeactivation)) return 'deactivation-ended';
  switch (status) {
    case 'SUBMITTED':         return 'applied';
    // 보류는 지원자에게 심사 중과 동일하다 — 별도 시각 구분을 두지 않는다 (스펙 §1-1).
    case 'ON_HOLD':           return 'applied';
    case 'INTERVIEW_PENDING': return interview ? 'interview-scheduled' : 'interview-pending';
    case 'ACCEPTED':          return 'passed';
    case 'REJECTED':          return 'failed';
  }
}

function deriveSteps({
  status,
  recruitmentStatus,
  endedByClubDeactivation,
  useInterview,
}: Pick<ApplicationSummary, 'status' | 'recruitmentStatus' | 'endedByClubDeactivation' | 'useInterview'>): Step[] {
  type StepStateValue = 'done' | 'current' | 'pending';
  const stateMap: Record<ApplicationStatus, [StepStateValue, StepStateValue, StepStateValue]> = {
    SUBMITTED:         ['current', 'pending', 'pending'],
    ON_HOLD:           ['current', 'pending', 'pending'], // 지원자에게 심사 중과 동일
    INTERVIEW_PENDING: ['done',    'current', 'pending'],
    ACCEPTED:          ['done',    'done',    'done'   ],
    REJECTED:          ['done',    'done',    'done'   ],
  };
  // 결과 없이 종료된 지원(운영 중단으로 선발이 끝난 지원 포함)은 어느 단계도 "진행 중"이 아니다 — 현재 단계 점을 없애 멈춘 진행바로 보이지 않게 한다.
  const [screening, interview, finalResult] =
    isClosedWithoutResult(status, recruitmentStatus) || isEndedByClubDeactivation(status, endedByClubDeactivation)
      ? (['done', 'pending', 'pending'] satisfies [StepStateValue, StepStateValue, StepStateValue])
      : stateMap[status];
  // 면접을 쓰지 않는 모집엔 면접 마디가 없다 — 상세 ApplicationStepper 와 같은 규칙. 칸이 없는 옛 응답은 3단 그대로(fail-open).
  // 운영진이 면접을 끈 모집에 남은 면접 대상도 상세처럼 심사에 머문다.
  if (useInterview === false) {
    return [
      { label: '심사',      date: '-', state: interview === 'current' ? 'current' : screening },
      { label: '최종 결과', date: '-', state: finalResult },
    ];
  }
  // 단계 이름은 상태 라벨이 아니라 진행 마디다 — SectionApply(면접 모집 기준 ['심사','면접'])·
  // ApplicationStepper('최종 결과') 와 같은 용어를 쓴다. 서류 단계는 제거됐다 (스펙 §5-5).
  return [
    { label: '심사',      date: '-', state: screening   },
    { label: '면접',      date: '-', state: interview   },
    { label: '최종 결과', date: '-', state: finalResult },
  ];
}

function deriveRight(
  status: ApplicationStatus,
  interview: AssignedInterview | null,
  recruitmentStatus: RecruitmentStatus | undefined,
) {
  // 마감된 모집의 면접 일정은 이미 지났거나 열리지 않는다 — 다가올 일정처럼 보이면 안 된다.
  if (isClosedWithoutResult(status, recruitmentStatus)) return null;
  if (status === 'INTERVIEW_PENDING' && interview) {
    const dateStr = formatDateKst(interview.startAt);
    const timeStr = formatTimeKst(interview.startAt);
    const sub = interview.location ? `${timeStr} · ${interview.location}` : timeStr;
    return { eyebrow: '면접일', value: dateStr, sub };
  }
  if (status === 'ACCEPTED') {
    return { eyebrow: '결과', value: APPLICATION_STATUS_APPLICANT_LABEL.ACCEPTED };
  }
  return null;
}

function toLogo(logoUrl: string | null, clubName: string): Logo {
  if (logoUrl) {
    return { kind: 'img', url: logoUrl, bg: 'var(--sage-mist)', fg: 'var(--ink-deep)' };
  }
  const initial = clubName.charAt(0).toUpperCase();
  return { kind: 'wordmark', text: initial, bg: 'var(--ink-deep)', fg: 'var(--sage-mist)' };
}

// KST 요일 — "YYYY.MM.DD (요일) HH:mm" 구조 유지용.
const WEEKDAY_FORMATTER = kstDateTimeFormatter({ weekday: 'short' });

function formatDateTime(iso: string): string {
  return `${formatDateKst(iso)} (${WEEKDAY_FORMATTER.format(parseKstInstant(iso))}) ${formatTimeKst(iso)}`;
}

function toApp(summary: ApplicationSummary): App {
  // 면접을 끈 모집에 남은 확정 배정은 보이지 않는다 — 상세 응답은 이때 배정을 비운다. 칸이 없는 옛 응답은 지금처럼(fail-open).
  const visibleInterview = summary.useInterview === false ? null : summary.interview;
  return {
    id: String(summary.id),
    name: summary.clubName,
    cat: CATEGORY_LABELS[summary.category] ?? summary.category,
    tag: summary.recruitmentTitle,
    appliedDate: formatDateKst(summary.submittedAt),
    appliedAt: formatDateTime(summary.submittedAt),
    division: '-',
    department: '-',
    files: [],
    memo: '',
    steps: deriveSteps(summary),
    status: toAppStatus(summary.status, visibleInterview, summary.recruitmentStatus, summary.endedByClubDeactivation),
    right: deriveRight(summary.status, visibleInterview, summary.recruitmentStatus),
    logo: toLogo(summary.logoUrl, summary.clubName),
  };
}

// 면접 시간 요청이 와 있을 수 있는 지원 — 면접을 쓰는 열린 모집의 면접 대상 가운데 일정이 아직 없는 것.
const mayAwaitInterviewTime = ({ status, interview, recruitmentStatus, useInterview }: ApplicationSummary): boolean =>
  useInterview !== false && toAppStatus(status, interview, recruitmentStatus) === 'interview-pending';

type Props = {
  defaultOpenId?: string | null;
};

export function ApplicationsPage({ defaultOpenId = null }: Props) {
  const [selected, setSelected] = useState<FilterKey[]>(['all']);
  const [openId, setOpenId] = useState<string | null>(defaultOpenId);

  const { data: applicationSummaries, isLoading, isFetching, isError } = useMyApplicationsQuery();
  const hydrated = useHydrated();
  // 정적 HTML·하이드레이션 프레임은 조회가 꺼져 있어 isLoading 이 false 다 — 하이드레이션 전에는 로딩으로 둔다(#1500).
  // 숫자(탭·요약·필터)는 최소한 목록 스켈레톤과 같은 조건에서 숨겨야 "불러오는 중인데 0건" 이 보이지 않는다.
  const listPending = !hydrated || isLoading;

  // 할 일은 모바일에서만 보인다 — PC 에서는 조회도 하지 않는다.
  const isMobile = useIsMobileExplore();
  // 닫은 뒤에도 남겨 포커스를 돌려줄 자리를 찾는다.
  const [respondingTodo, setRespondingTodo] = useState<InterviewTodo | null>(null);
  const [isResponding, setIsResponding] = useState(false);
  const interviewTargets = isMobile ? (applicationSummaries ?? []).filter(mayAwaitInterviewTime) : [];
  const interviewQueries = useMyInterviewsQueries(interviewTargets.map((summary) => summary.id));
  const now = new Date();
  const interviewTodos = interviewTargets
    .flatMap<InterviewTodo>(({ id, clubName }, index) => {
      const interviewView = interviewQueries[index]?.data;
      if (interviewView?.phase !== 'AVAILABILITY_REQUESTED' || interviewView.slots === null) return [];
      const deadline = interviewView.availabilityDeadline;
      // 받아 둔 조회는 마감이 지나도 요청 중이라고 말한다. 정각까지는 서버도 받는다.
      if (deadline !== null && now > parseKstInstant(deadline)) return [];
      return [{ applicationId: id, clubName, deadline }];
    })
    .sort((left, right) => (left.deadline ?? '9999').localeCompare(right.deadline ?? '9999'));
  // 할 일 카드가 뒤늦게 끼어들어 목록이 밀리지 않게, 첫 답이 올 때까지 자리표시를 둔다. 한 번 실패하면 재시도는 기다리지 않는다.
  // 실패로 끝난 조회는 다시 부르면 isLoading·failureCount 가 처음으로 돌아가므로(상세 창을 열 때) isFetched 로 처음만 가른다.
  const showsListSkeleton =
    listPending ||
    interviewQueries.some(({ isLoading: isFirstLoad, isFetched, failureCount }) => isFirstLoad && !isFetched && failureCount === 0);

  // 할 일 카드로 연 창이 닫히면 그 카드로, 보내서 카드가 사라지면 그 지원의 줄로 포커스를 돌린다 — body 로 빠졌을 때만.
  const respondingId = respondingTodo?.applicationId;
  const isRespondingCardShown = interviewTodos.some((todo) => todo.applicationId === respondingId);
  useEffect(() => {
    if (respondingId === undefined || isResponding) return;
    if (document.activeElement !== null && document.activeElement !== document.body) return;
    const returnTarget =
      document.getElementById(`interview-todo-${respondingId}`) ?? document.getElementById(`apply-row-${respondingId}`);
    returnTarget?.focus({ preventScroll: true });
  }, [respondingId, isResponding, isRespondingCardShown]);

  const openApplicationId = openId !== null ? Number(openId) : undefined;
  const { data: openDetail } = useMyApplicationDetailQuery(openApplicationId);

  const apps: App[] = useMemo(
    () => (applicationSummaries ?? []).map(toApp),
    [applicationSummaries],
  );

  const toggleFilter = (key: FilterKey) => {
    setSelected(prev => {
      if (key === 'all') return ['all'];
      if (prev.length === 1 && prev[0] === key) return ['all'];
      return [key];
    });
  };

  const counts = useMemo<Counts>(() => {
    const countMap: Counts = { all: apps.length };
    FILTERS.forEach(filterItem => { if (filterItem.key !== 'all') countMap[filterItem.key] = 0; });
    apps.forEach(app => {
      const filterKey = STATUS_TO_FILTER[app.status];
      if (filterKey && countMap[filterKey] != null) countMap[filterKey] = (countMap[filterKey] ?? 0) + 1;
    });
    return countMap;
  }, [apps]);
  // 받은 목록이 없으면(첫 조회 실패) 셀 것이 없다 — 0 은 거짓이다. 옛 목록을 든 채 재조회가 실패하면 마지막 숫자를 둔다.
  const shownCounts = listPending || applicationSummaries === undefined ? null : counts;

  const visibleApps = useMemo(() => {
    if (selected.includes('all')) return apps;
    return apps.filter(app => {
      const filterKey = STATUS_TO_FILTER[app.status];
      return filterKey !== undefined && selected.includes(filterKey);
    });
  }, [selected, apps]);

  const openApp = openId ? apps.find(app => app.id === openId) ?? null : null;

  // 딥링크로 들어왔는데 목록이 다 온 뒤에도 그 지원서가 없다면 남의 것이거나 존재하지 않는다.
  // 그대로 두면 서버의 403·404 가 삼켜지고 평범한 목록만 렌더돼 학생이 무엇이 잘못됐는지 알 수 없다.
  // (권한 없는 관리 페이지를 notFound 로 보내는 전례와 같은 처리 — 존재 여부도 알리지 않는다.)
  //
  // 판정 기준은 "로딩 중이 아님"이 아니라 "권위 있는 답을 받았음"이다. isLoading 은
  // isPending && isFetching 이라 (1) 비활성 쿼리(이 훅은 enabled: isAuthenticated 라 서버 렌더에서
  // 꺼져 있다) 와 (2) 옛 데이터를 든 채 재검증 중인 쿼리 에서 모두 false 다. 그 둘을 답으로 오해하면
  // 정당한 주인의 딥링크가 404 로 끊긴다 — 이 라우트는 면접 알림의 목적지라 오탐이 훨씬 비싸다.
  //
  // 그리고 "지금도 그 딥링크를 보고 있을 때"만 판정한다. 모달을 닫으면 openId 만 비고 defaultOpenId
  // 는 남는데, 철회 성공 콜백도 같은 닫기를 부르고 철회는 목록에서 그 지원을 지우므로(soft delete)
  // prop 만 보고 대조하면 정상 철회가 토스트 대신 404 가 된다.
  const deepLinkStillOpen = defaultOpenId !== null && openId === defaultOpenId;
  const listAnswered = applicationSummaries !== undefined && !isFetching && !isError;
  if (deepLinkStillOpen && listAnswered && openApp === null) {
    notFound();
  }

  return (
    // min-h-dvh — 안드로이드 크롬에서 100vh 는 주소창이 접힌 큰 뷰포트라 문서가 화면보다 길어진다.
    <div className="duing min-h-dvh bg-cream">
      <ExploreNav slimOnMobile />
      <ApplyStatusHero />
      {!showsListSkeleton && (
        <InterviewTodoCards
          todos={interviewTodos}
          onOpen={(todo) => {
            setRespondingTodo(todo);
            setIsResponding(true);
          }}
        />
      )}
      <ApplyTopTabs
        active={selected}
        onToggle={toggleFilter}
        onSelectGroup={setSelected}
        isListPending={showsListSkeleton}
        counts={shownCounts}
      />

      <section style={{ padding: `16px ${PAGE_PAD} 40px` }}>
        <div
          className="mx-auto grid grid-cols-1 items-start gap-4 md:grid-cols-[1fr_200px]"
          style={{ maxWidth: PAGE_MAX }}
        >
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            {showsListSkeleton ? (
              <ListRowsSkeleton
                rows={4}
                rowClassName="h-[84px] rounded-[14px]"
                className="space-y-2"
                label="지원 내역 불러오는 중"
              />
            ) : isError ? (
              <div style={{
                background: 'var(--paper)',
                border: '1px dashed var(--gray-line)',
                borderRadius: 14,
                padding: '48px 24px',
                textAlign: 'center',
                fontSize: 13, color: 'var(--charcoal-3)',
              }}>
                지원 내역을 불러오지 못했습니다. 잠시 후 다시 시도해 주세요.
              </div>
            ) : visibleApps.length === 0 ? (
              <div style={{
                background: 'var(--paper)',
                border: '1px dashed var(--gray-line)',
                borderRadius: 14,
                padding: '48px 24px',
                textAlign: 'center',
                fontSize: 13, color: 'var(--charcoal-3)',
              }}>
                {apps.length === 0 ? '아직 지원한 동아리가 없습니다.' : '선택한 단계에 해당하는 지원 내역이 없습니다.'}
              </div>
            ) : (
              visibleApps.map(app => isMobile ? (
                <MobileApplyRow
                  key={app.id}
                  app={app}
                  todo={interviewTodos.find((todo) => String(todo.applicationId) === app.id)}
                  onOpen={(id) => {
                    // 상세 창이 떠 있는 동안 할 일 카드가 사라져도 포커스를 창 뒤로 보내지 않는다.
                    setRespondingTodo(null);
                    setOpenId(id);
                  }}
                />
              ) : (
                <ApplyRow
                  key={app.id}
                  app={app}
                  isActive={openId === app.id}
                  onOpen={(id) => setOpenId(id)}
                />
              ))
            )}

            <div style={{ marginTop: 8 }}>
              <InfoNoteBox />
            </div>
          </div>

          {/* 요약·단계 필터 사이드바 — 데스크탑 전용. 모바일은 상단 ApplyTopTabs 가 필터를 제공한다. */}
          <aside className="sticky top-4 hidden flex-col gap-3 md:flex">
            <ApplySummaryCard counts={shownCounts} />
            <StageFilterCard checked={selected} onToggle={toggleFilter} counts={shownCounts} />
          </aside>
        </div>
      </section>

      <ApplyDetailModal
        app={openApp}
        detail={openDetail ?? null}
        onClose={() => setOpenId(null)}
      />
      {respondingTodo && isResponding && (
        <InterviewTodoRespondModal todo={respondingTodo} onClose={() => setIsResponding(false)} />
      )}
    </div>
  );
}
