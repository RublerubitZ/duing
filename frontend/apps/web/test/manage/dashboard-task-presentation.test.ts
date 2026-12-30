import { describe, expect, it } from 'vitest';
import type { ActionItem, DashboardTask, OperationItem } from '@duing/types';

import { pendingDaysChip, presentDashboardTask } from '@/app/manage/_components/dashboard/dashboardTaskPresentation';

import type { TaskRowModel } from '@/app/manage/_components/dashboard/dashboardTaskPresentation';

const NOW = new Date('2026-10-28T03:00:00Z'); // 10/28 KST 12:00
const recruitment = (item: Partial<ActionItem> & Pick<ActionItem, 'type'>): DashboardTask => ({
  source: 'RECRUITMENT',
  item: { recruitmentId: 1, recruitmentTitle: '신입 부원 모집', ...item },
});
const operation = (item: OperationItem): DashboardTask => ({ source: 'OPERATION', item });

describe('presentDashboardTask — 모집 업무', () => {
  it('맥락에서 기한을 빼고 모집명 · 라운드 · 인원만 남긴다', () => {
    const row = presentDashboardTask(10, recruitment({ type: 'INTERVIEW_RESPONSE_UNCOLLECTED', roundId: 7, roundTitle: '2차 면접', count: 2, daysLeft: 1 }), NOW);
    expect(row.label).toBe('면접 응답 미수집');
    expect(row.context).toBe('신입 부원 모집 · 2차 면접 · 2명');
    expect(row.actionLabel).toBe('응답 확인');
    expect(row.href).toBe('/manage/clubs/10/recruitments/1/interview/rounds/7');
  });

  it.each([
    [-1, '응답 마감 1일 지남', 'late'],
    [0, '응답 마감 D-day', 'soon'],
    [3, '응답 마감 D-3', 'soon'],
    [4, '응답 마감 D-4', 'info'],
  ] as const)('응답 마감 칩 daysLeft=%s → %s(%s)', (daysLeft, text, tone) => {
    const row = presentDashboardTask(10, recruitment({ type: 'INTERVIEW_RESPONSE_UNCOLLECTED', roundId: 7, daysLeft }), NOW);
    expect(row.chip).toEqual({ text, tone });
  });

  it('응답 기한이 없는 면접 응답 미수집은 칩이 없다', () => {
    expect(presentDashboardTask(10, recruitment({ type: 'INTERVIEW_RESPONSE_UNCOLLECTED', roundId: 7 }), NOW).chip).toBeNull();
  });

  it.each([
    [0, '미처리 오늘', 'info'],
    [2, '미처리 2일', 'info'],
    [3, '미처리 3일', 'soon'],
    [6, '미처리 6일', 'soon'],
    [7, '미처리 7일', 'late'],
  ] as const)('검토 대기 지원자 미처리 칩 pendingDays=%s → %s(%s)', (pendingDays, text, tone) => {
    const row = presentDashboardTask(10, recruitment({ type: 'APPLICANTS_AWAITING_REVIEW', count: 3, pendingDays }), NOW);
    expect(row.chip).toEqual({ text, tone });
  });

  // 보류만 남은 모집을 미처리 필터로 열면 "N명"이던 행이 빈 목록이 된다
  it('미처리 일수가 없으면(보류만 남음·옛 백엔드) 칩 없이 필터 없는 지원자 목록으로 연다', () => {
    const row = presentDashboardTask(10, recruitment({ type: 'APPLICANTS_AWAITING_REVIEW', count: 3 }), NOW);
    expect(row.chip).toBeNull();
    expect(row.href).toBe('/manage/clubs/10/recruitments/1/applicants');
  });

  it.each([0, 7])('미처리 칩이 있으면(pendingDays=%s) 미처리 필터 목록으로 연다 — 서버 미처리 알림과 같은 목적지', (pendingDays) => {
    const row = presentDashboardTask(10, recruitment({ type: 'APPLICANTS_AWAITING_REVIEW', count: 3, pendingDays }), NOW);
    expect(row.href).toBe('/manage/clubs/10/recruitments/1/applicants?status=SUBMITTED');
  });

  it('미처리 일수는 검토 대기 지원자 행의 링크만 바꾼다', () => {
    const row = presentDashboardTask(10, recruitment({ type: 'INTERVIEW_RESULT_PENDING', pendingDays: 7 }), NOW);
    expect(row.href).toBe('/manage/clubs/10/recruitments/1/applicants');
  });

  // roundId 없는 면접 항목은 라운드 랜딩(/interview)으로 — 옛 ActionItemsCard 테스트가 보던 경로를 여기서 잇는다.
  it.each([
    ['APPLICANTS_AWAITING_REVIEW', '검토 대기 지원자', '지원자 검토', '/manage/clubs/10/recruitments/1/applicants'],
    ['INTERVIEW_ROUND_NEEDED', '면접 라운드 생성 필요', '라운드 만들기', '/manage/clubs/10/recruitments/1/interview'],
    ['INTERVIEW_ROUND_UNCONFIRMED', '면접 일정 미확정', '일정 확정', '/manage/clubs/10/recruitments/1/interview'],
    ['INTERVIEW_RESPONSE_UNCOLLECTED', '면접 응답 미수집', '응답 확인', '/manage/clubs/10/recruitments/1/interview'],
    ['INTERVIEW_RESULT_PENDING', '면접 결과 미확정', '결과 확정', '/manage/clubs/10/recruitments/1/applicants'],
    ['CLOSED_RECRUITMENT_UNDECIDED', '마감 모집 결과 미확정', '결과 확정', '/manage/clubs/10/recruitments/1/applicants'],
  ] as const)('%s → 업무명 %s, 처리 문구 %s, 이동 %s', (type, label, actionLabel, href) => {
    const row = presentDashboardTask(10, recruitment({ type }), NOW);
    expect(row.label).toBe(label);
    expect(row.actionLabel).toBe(actionLabel);
    expect(row.href).toBe(href);
  });

  it.each<[string, Partial<ActionItem>, Pick<TaskRowModel, 'actionLabel' | 'href' | 'chip'>]>([
    ['DRAFT', { roundStatus: 'DRAFT' }, { actionLabel: '이어서 작성', href: '/manage/clubs/10/recruitments/1/interview/rounds/new', chip: null }],
    // 인원 0 초안은 마법사 창이 '폐기해주세요'라고 안내한다 — 같은 곳으로 가되 '정리하기' 문맥으로.
    ['DRAFT·인원 없음', { roundStatus: 'DRAFT', draftWithoutMembers: true }, { actionLabel: '정리하기', href: '/manage/clubs/10/recruitments/1/interview/rounds/new', chip: null }],
    [
      'COLLECTING·응답 마감 D-2',
      { roundStatus: 'COLLECTING', daysLeft: 2 },
      { actionLabel: '자동 배정', href: '/manage/clubs/10/recruitments/1/interview/rounds/7', chip: { text: '응답 마감 D-2', tone: 'soon' } },
    ],
    [
      'COLLECTING·응답 마감 1일 지남',
      { roundStatus: 'COLLECTING', daysLeft: -1 },
      { actionLabel: '자동 배정', href: '/manage/clubs/10/recruitments/1/interview/rounds/7', chip: { text: '응답 마감 1일 지남', tone: 'late' } },
    ],
    ['ASSIGNING', { roundStatus: 'ASSIGNING' }, { actionLabel: '일정 확정', href: '/manage/clubs/10/recruitments/1/interview/rounds/7', chip: null }],
  ])('면접 일정 미확정 %s → 라운드 상태별 처리 문구·이동·응답 마감 칩', (_name, roundFields, expectedRow) => {
    const row = presentDashboardTask(10, recruitment({ type: 'INTERVIEW_ROUND_UNCONFIRMED', roundId: 7, roundTitle: '1차 면접', ...roundFields }), NOW);
    expect({ actionLabel: row.actionLabel, href: row.href, chip: row.chip }).toEqual(expectedRow);
  });
});

describe('presentDashboardTask — 인원 없는 초안', () => {
  const emptyDraft = { type: 'INTERVIEW_ROUND_UNCONFIRMED', roundId: 7, roundTitle: '1차 면접', roundStatus: 'DRAFT', draftWithoutMembers: true } as const;

  it.each(['home', 'recruitment'] as const)('%s 변형은 업무명이 면접 라운드 정리 필요이고 맥락은 그대로다', (variant) => {
    const row = presentDashboardTask(10, recruitment(emptyDraft), NOW, { variant });
    expect(row.label).toBe('면접 라운드 정리 필요');
    expect(row.actionLabel).toBe('정리하기');
    expect(row.context).toBe(variant === 'home' ? '신입 부원 모집 · 1차 면접' : '1차 면접');
  });

  it('인원 있는 초안은 지금 문구 그대로다', () => {
    const row = presentDashboardTask(10, recruitment({ ...emptyDraft, draftWithoutMembers: undefined }), NOW);
    expect(row.label).toBe('면접 일정 미확정');
    expect(row.actionLabel).toBe('이어서 작성');
  });
});

describe('presentDashboardTask — 운영 업무', () => {
  it('가입 요청: 건수, 가장 오래된 요청 상대 시각, 가입 요청 화면', () => {
    const row = presentDashboardTask(10, operation({ type: 'JOIN_REQUESTS_PENDING', count: 3, oldestRequestedAt: '2026-10-26T03:00:00Z' }), NOW);
    expect(row).toMatchObject({
      label: '가입 요청', context: '3건', actionLabel: '요청 확인', href: '/manage/clubs/10/members/requests',
      chip: { text: '가장 오래된 요청 2일 전', tone: 'info' },
    });
  });

  it('회비 연체: 연체 청구 건수, 청구 탭 연체 필터', () => {
    const row = presentDashboardTask(10, operation({ type: 'FEE_OVERDUE', count: 4 }), NOW);
    expect(row).toMatchObject({ label: '회비 연체', context: '연체 청구 4건', actionLabel: '청구 보기', href: '/manage/clubs/10/fees?tab=bill&status=OVERDUE', chip: null });
  });

  it('은행 입금 확인: BANK 탭', () => {
    const row = presentDashboardTask(10, operation({ type: 'BANK_REVIEW_PENDING', count: 2 }), NOW);
    expect(row).toMatchObject({ label: '은행 입금 확인', context: '확인할 입금 2건', actionLabel: '입금 확인', href: '/manage/clubs/10/fees?tab=bank' });
  });

  it('부원 명단 점검: 학기와 마지막 날, 점검 화면', () => {
    const row = presentDashboardTask(10, operation({ type: 'ROSTER_CHECK', semesterYear: 2027, semesterTerm: 1, endsOn: '2027-03-14' }), NOW);
    expect(row).toEqual({
      key: 'ROSTER_CHECK', label: '부원 명단 점검', context: '2027학년도 1학기 · 3월 14일까지', chip: null,
      actionLabel: '점검하기', href: '/manage/clubs/10/members/check',
    });
  });

  it('시설 거절은 지난 예약 탭, 충돌은 기본 탭 — 표기는 시설 예약 화면과 같다', () => {
    const base = { bookingId: 5, roomName: '학생회관 B103', date: '2026-11-04', startTime: '18:00:00', endTime: '20:00:00' } as const;
    const rejected = presentDashboardTask(10, operation({ type: 'FACILITY_BOOKING_ATTENTION', ...base, status: 'REJECTED' }), NOW);
    expect(rejected).toMatchObject({
      key: 'FACILITY_BOOKING_ATTENTION-5',
      label: '시설 예약 결과 확인',
      context: '학생회관 B103 · 11월 4일 (수) 18:00~20:00',
      chip: { text: '거절됨', tone: 'late' },
      actionLabel: '예약 보기',
      href: '/manage/clubs/10/facility-bookings?tab=past',
    });
    const conflict = presentDashboardTask(10, operation({ type: 'FACILITY_BOOKING_ATTENTION', ...base, status: 'CONFLICT' }), NOW);
    expect(conflict.chip).toEqual({ text: '학교 일정 충돌', tone: 'late' });
    expect(conflict.href).toBe('/manage/clubs/10/facility-bookings');
  });
});

describe('presentDashboardTask — 모집 상세 변형', () => {
  const present = (item: Partial<ActionItem> & Pick<ActionItem, 'type'>) =>
    presentDashboardTask(10, recruitment(item), NOW, { variant: 'recruitment' });

  it.each([
    [{ type: 'INTERVIEW_ROUND_NEEDED', count: 2 }, '면접 라운드 생성 필요 2명', null],
    [{ type: 'INTERVIEW_ROUND_UNCONFIRMED', roundId: 7, roundTitle: '1차 면접' }, '면접 일정 미확정', '1차 면접'],
    [{ type: 'INTERVIEW_RESPONSE_UNCOLLECTED', roundId: 8, roundTitle: '2차 면접', count: 2 }, '면접 응답 미수집 2명', '2차 면접'],
    [{ type: 'INTERVIEW_RESULT_PENDING', roundId: 9, roundTitle: '1차 면접', count: 5 }, '면접 결과 미확정 5명', '1차 면접'],
    [{ type: 'INTERVIEW_RESULT_PENDING', count: 5 }, '면접 결과 미확정 5명', null],
    [{ type: 'APPLICANTS_AWAITING_REVIEW', count: 12, submitted: 9, onHold: 3 }, '검토 대기 지원자 12명', '지원 완료 9명 · 보류 3명'],
    [{ type: 'APPLICANTS_AWAITING_REVIEW', count: 4, submitted: 0, onHold: 4 }, '검토 대기 지원자 4명', '보류 4명'],
    [{ type: 'APPLICANTS_AWAITING_REVIEW', count: 9, submitted: 9, onHold: 0 }, '검토 대기 지원자 9명', '지원 완료 9명'],
    [{ type: 'APPLICANTS_AWAITING_REVIEW', count: 3 }, '검토 대기 지원자 3명', null],
    [{ type: 'CLOSED_RECRUITMENT_UNDECIDED', count: 6 }, '마감 모집 결과 미확정 6명', '마감 뒤에도 최종 결과를 확정할 수 있어요'],
  ] as const)('%o → 첫째 줄 %s, 둘째 줄 %s', (item, label, context) => {
    const row = present(item);
    expect(row.label).toBe(label);
    expect(row.context).toBe(context);
  });

  it('모집 제목은 쓰지 않는다', () => {
    const row = present({ type: 'INTERVIEW_RESULT_PENDING', roundId: 9, roundTitle: '1차 면접', count: 5 });
    expect(`${row.label} ${row.context}`).not.toContain('신입 부원 모집');
  });

  it.each([
    { type: 'INTERVIEW_ROUND_NEEDED', count: 2 },
    { type: 'INTERVIEW_ROUND_UNCONFIRMED', roundId: 7, roundTitle: '1차 면접' },
    { type: 'INTERVIEW_RESPONSE_UNCOLLECTED', roundId: 8, roundTitle: '2차 면접', count: 2, daysLeft: 1 },
    { type: 'INTERVIEW_RESULT_PENDING', roundId: 9, count: 5 },
    { type: 'APPLICANTS_AWAITING_REVIEW', count: 3, submitted: 3, onHold: 0, pendingDays: 9 },
    { type: 'APPLICANTS_AWAITING_REVIEW', count: 3, submitted: 0, onHold: 3 },
    { type: 'CLOSED_RECRUITMENT_UNDECIDED', count: 6 },
  ] as const)('칩·처리 문구·목적지·키는 홈과 같다 — %o', (item) => {
    const home = presentDashboardTask(10, recruitment(item), NOW);
    const detail = present(item);
    expect({ key: detail.key, chip: detail.chip, actionLabel: detail.actionLabel, href: detail.href })
      .toEqual({ key: home.key, chip: home.chip, actionLabel: home.actionLabel, href: home.href });
  });

  it('variant 를 주지 않으면 홈 그대로 — 맥락에 모집명 · 라운드 · 인원', () => {
    const row = presentDashboardTask(10, recruitment({ type: 'APPLICANTS_AWAITING_REVIEW', count: 12, submitted: 9, onHold: 3 }), NOW);
    expect(row.label).toBe('검토 대기 지원자');
    expect(row.context).toBe('신입 부원 모집 · 12명');
  });
});

describe('pendingDaysChip', () => {
  it.each([
    [0, '미처리 오늘', 'info'],
    [3, '미처리 3일', 'soon'],
    [9, '미처리 9일', 'late'],
  ] as const)('%s일 → %s(%s)', (days, text, tone) => {
    expect(pendingDaysChip(days)).toEqual({ text, tone });
  });
});
