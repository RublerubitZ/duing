'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { ArrowLeft, ArrowRight, Check, ChevronDown, Copy, Ellipsis } from 'lucide-react';

import { useSubmissionBatchDetailQuery } from '@duing/hooks';
import type { SubmissionCandidateBooking } from '@duing/types';

import { ActionItem, ActionSheet } from '@/app/_components/ActionSheet';
import { cn } from '@/app/_lib/cn';
import { DOUBLE_TAP_MS } from '@/app/_lib/doubleTapGuard';
import { toRoute } from '@/app/_lib/route';
import { useGuardedRouter } from '@/app/_lib/useGuardedRouter';
import { useIsBelowMd } from '@/app/_lib/useIsBelowMd';
import { LoadingGate } from '@/components/loading/LoadingGate';
import { ButtonSpinner } from '@/components/loading/Spinner';
import { AdminBottomBar } from '../../../../../_components/AdminBottomBar';
import { ConsoleCard } from '../../../../../_components/ConsoleCard';
import { BatchCompleteDialog } from '../../../_components/BatchCompleteDialog';
import { BatchCompleteResultDialog } from '../../../_components/BatchCompleteResultDialog';
import { CopyField } from '../../../_components/CopyField';
import { ClubRosterAccordion } from '../../../_components/ClubRosterAccordion';
import { RecordPickerSheet } from '../../../_components/RecordPickerSheet';
import { HWP_FIELDS, groupByFacility, toFormBlock, toTabLine } from '../../../_lib/hwpFields';
import { batchTitle, deriveBatchStatus } from '../../../_lib/submissionBatches';
import { useSubmissionBatchActions } from '../../../_lib/useSubmissionBatchActions';
import { useTranscribeProgress } from '../../../_lib/useTranscribeProgress';

// 완료 처리 후 복귀지 — 완료된 배치는 제출 이력 탭에 있다.
const ARCHIVE_ROUTE = toRoute('/admin/facility-bookings?tab=archive');

/**
 * HWP 전사 콕핏(항목 1·5) — 총동연 담당자가 승인된 예약을 학교 「시설물 사용 신청서」에 그대로 옮겨 쓰는 화면.
 * 관리 테이블이 아니라 "가장 빠르게 옮겨 쓰는" 업무 화면이라, 한 건만 크게 세로 1열(양식 순서)로 보여주고
 * 필드별 클릭 복사·한 줄/전체 양식 복사·시설별 연속 작성·진행률을 제공한다.
 */
export function TranscribeCockpitPage({ batchId }: { batchId: number }) {
  const detailQuery = useSubmissionBatchDetailQuery(batchId);
  const bookings = useMemo(() => detailQuery.data?.bookings ?? [], [detailQuery.data]);
  const groups = useMemo(() => groupByFacility(bookings), [bookings]);
  const { written, markWritten, toggleWritten } = useTranscribeProgress(batchId);
  const router = useGuardedRouter();
  const isBelowMd = useIsBelowMd();
  // 모바일에서만 여는 시트 — 건 고르기와 제출 목록 관리(⋯). 한 번에 하나만 열린다.
  const [sheet, setSheet] = useState<'pick' | 'manage' | null>(null);
  const [copyFailed, setCopyFailed] = useState(false);
  const completedAtRef = useRef(0);
  // 콕핏은 전 건 작성 후 바로 완료 처리까지 이어지는 화면이다(감사 #12) — 상세 페이지와 같은 훅.
  // 스킵 0 은 즉시 이력 탭으로, 스킵 있으면 결과 Dialog 를 보여준 뒤 닫을 때 이동한다.
  const batchActions = useSubmissionBatchActions({
    onCompleted: (result) => {
      setSheet(null);
      if (result.skippedCount === 0) router.replace(ARCHIVE_ROUTE);
    },
  });

  const batch = detailQuery.data?.batch;
  const isReviewing = batch !== undefined && deriveBatchStatus(batch) === 'REVIEWING';
  const isBatchBusy = batchActions.isDownloading || batchActions.isCompleting;
  // 완료 결과 Dialog(제외 목록)의 예약일·동아리 라벨 소스 — 상세 페이지와 동일 규칙.
  const bookingsById = useMemo<ReadonlyMap<number, SubmissionCandidateBooking> | null>(
    () => (detailQuery.data === undefined ? null : new Map(bookings.map((booking) => [booking.bookingId, booking]))),
    [detailQuery.data, bookings],
  );

  const [facIdx, setFacIdx] = useState(0);
  const [cursor, setCursor] = useState(0);

  const group = groups[facIdx];
  const record = group?.items[cursor];
  const totalDone = bookings.filter((booking) => written.has(booking.bookingId)).length;
  const progressLabel = `전체 ${totalDone}/${bookings.length}건 작성 완료`;
  const isRecordWritten = record !== undefined && written.has(record.bookingId);
  // 모바일은 건 고르기를 맨 위 칸으로, 나머지 할 일을 아래 고정 바로 옮긴다. 옮겨 쓸 건이 없으면 바도 없어 머리글 버튼이 남는다.
  const showsMobileBar = isBelowMd && detailQuery.isSuccess && batch !== undefined && record !== undefined;
  // 화면이 넓어지거나 목록을 잃으면 시트도 닫는다 — 되돌아왔을 때 저절로 다시 열리지 않게 상태까지 비운다.
  if (sheet !== null && !showsMobileBar) setSheet(null);

  // 현재 건을 작성 완료로 표시하고, 같은 시설의 다음 미작성 건으로 자동 이동한다(없으면 그대로 둔다).
  const completeCurrent = () => {
    if (!group || !record) return;
    markWritten(record.bookingId);
    const nextIdx = group.items.findIndex((item, index) => index > cursor && !written.has(item.bookingId));
    if (nextIdx !== -1) setCursor(nextIdx);
  };

  // 모바일은 완료 버튼이 같은 자리에 남는다 — 두 번 두드리면 옮겨 쓰지 않은 다음 건까지 완료된다.
  const handleCompleteClick = () => {
    if (isBelowMd && Math.abs(Date.now() - completedAtRef.current) < DOUBLE_TAP_MS) return;
    completedAtRef.current = Date.now();
    completeCurrent();
  };

  // 복사하지 못했으면 시트를 남긴다 — 닫으면 복사된 줄 알고 예전 내용을 붙여넣는다.
  const copyAndCloseSheet = async (text: string) => {
    setCopyFailed(false);
    try {
      if (!navigator.clipboard) throw new Error('clipboard unavailable');
      await navigator.clipboard.writeText(text);
      setSheet(null);
    } catch {
      setCopyFailed(true);
    }
  };

  // Enter = 작성완료·다음. 단, 포커스가 상호작용 요소(버튼·링크·입력)에 있으면 그 요소의 기본 동작
  // (엔터=클릭)을 살린다 — 이 화면은 대부분 버튼이라, 무조건 preventDefault 하면 포커스된 버튼
  // (이전/복사 등)의 엔터 활성화가 죽는다. 포커스가 없거나 비상호작용 요소일 때만 단축키가 발동한다.
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Enter') return;
      // 시트나 완료 확인·결과 Dialog 가 열려 있으면 Enter 는 그 창의 몫 — 배경의 현재 건을 작성 완료로 바꾸지 않는다.
      if (sheet !== null) return;
      if (batchActions.completeOpen || batchActions.completeResult !== null) return;
      const target = event.target;
      if (
        target instanceof HTMLElement &&
        target.closest('button, a, input, textarea, select, [contenteditable="true"], [role="button"]')
      ) {
        return;
      }
      if (!record || written.has(record.bookingId)) return;
      event.preventDefault();
      completeCurrent();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  });

  const backHref = toRoute('/admin/facility-bookings?tab=ready');

  // 데스크탑은 카드 아래 줄, 모바일은 아래 고정 바에 놓는다.
  const previousButton = (
    <button
      type="button"
      onClick={() => setCursor((c) => Math.max(0, c - 1))}
      disabled={cursor === 0}
      className="btn btn-ghost btn-sm disabled:opacity-40 max-md:whitespace-nowrap max-md:border max-md:border-line max-md:px-2"
    >
      <ArrowLeft size={14} />이전
    </button>
  );
  const lastIndex = group === undefined ? 0 : group.items.length - 1;
  const nextButton = isRecordWritten ? (
    <button
      type="button"
      onClick={() => setCursor((c) => Math.min(lastIndex, c + 1))}
      disabled={cursor >= lastIndex}
      className="btn btn-secondary btn-sm disabled:opacity-40 max-md:whitespace-nowrap max-md:px-2"
    >
      다음 건<ArrowRight size={14} />
    </button>
  ) : (
    <button
      type="button"
      onClick={handleCompleteClick}
      className="btn btn-primary btn-sm bg-ink-deep hover:bg-ink max-md:whitespace-nowrap max-md:px-2"
    >
      <Check size={15} strokeWidth={3} />작성완료 · 다음
    </button>
  );

  return (
    <main className="max-w-layout mx-auto space-y-4 px-4 py-8 sm:px-6 md:px-10">
      <div className="flex flex-wrap items-center gap-2 max-md:[overflow-wrap:anywhere]">
        <Link href={backHref} className="btn btn-ghost btn-sm max-md:hidden">
          <ArrowLeft size={15} />
          제출 대기로
        </Link>
        {/* 메모=제목 승격(개편 스펙 §7, 목록·상세와 동일) — 어느 제출 목록을 옮겨 쓰는지 헤더에서 확인한다(감사 #13). */}
        <h1 className={cn('text-xl text-ink-deep', batch === undefined && 'max-md:sr-only')}>{batch !== undefined ? batchTitle(batch) : '제출 정보 보기'}</h1>
        {batch !== undefined && batchTitle(batch) !== batch.submissionNo && (
          <span className="tabular-nums text-xs text-charcoal-3">{batch.submissionNo}</span>
        )}
        {/* 헤더 액션(감사 #12) — 작업 순서대로 CSV → 완료 처리. 완료는 REVIEWING 전용, CSV 는 전 상태(감사용 재다운로드). */}
        {batch !== undefined && !showsMobileBar && (
          <div className="ml-auto flex items-center gap-2">
            <button
              type="button"
              className="btn btn-ghost btn-sm max-md:min-h-11"
              disabled={batchActions.isDownloading}
              onClick={() => void batchActions.downloadCsv(batch)}
            >
              {batchActions.isDownloading && <ButtonSpinner />}
              CSV
            </button>
            {isReviewing && (
              <button
                type="button"
                className="btn btn-primary btn-sm bg-ink-deep hover:bg-ink max-md:min-h-11"
                onClick={() => batchActions.setCompleteOpen(true)}
              >
                완료 처리
              </button>
            )}
          </div>
        )}
      </div>

      <div className="rounded-md border border-line bg-sage-tint px-4 py-2.5 text-[13px] text-charcoal-2">
        <strong className="text-ink-deep">학교 「시설물 사용 신청서」에 그대로 옮겨 쓰는 화면이에요.</strong>{' '}
        필드는 양식 순서(위→아래)와 같아요. 값을 누르면 복사되고, 작성 진행은 이 브라우저 탭에서만 임시 저장돼요.
      </div>

      {detailQuery.isLoading && <LoadingGate label="제출 목록 불러오는 중" />}

      {detailQuery.isError && (
        <div role="alert" className="rounded-md bg-paper px-4 py-8 text-sm text-charcoal-2 forced-colors:border">
          <p>제출 목록을 불러오지 못했어요. 잠시 후 다시 시도해 주세요.</p>
          <button type="button" className="btn btn-ghost mt-2" onClick={() => void detailQuery.refetch()}>
            다시 시도
          </button>
        </div>
      )}

      {detailQuery.isSuccess && bookings.length === 0 && (
        <div className="rounded-md bg-paper px-4 py-8 text-center text-sm text-charcoal-3 forced-colors:border">
          이 제출 목록에는 옮겨 쓸 예약이 없어요.
        </div>
      )}

      {detailQuery.isSuccess && group && record && (
        <div className="grid gap-4 lg:grid-cols-[1fr_300px]">
          {isBelowMd && (
            <button
              type="button"
              aria-haspopup="dialog"
              onClick={() => setSheet('pick')}
              className="flex w-full min-w-0 items-center gap-3 rounded-lg bg-paper px-4 py-3.5 text-left text-[13px] text-charcoal-2 outline-none focus-visible:ring-2 focus-visible:ring-ink forced-colors:border"
            >
              <span className="min-w-0 flex-1 [overflow-wrap:anywhere]">
                <span className="sr-only">건 고르기</span>{' '}
                <span className="block">
                  {group.facilityName} · {cursor + 1} / {group.items.length}건
                </span>{' '}
                <span className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-1">
                  <span className="min-w-0 text-[17px] font-extrabold text-ink-deep">{record.clubName ?? '—'}</span>{' '}
                  <span
                    className={cn(
                      'shrink-0 rounded-full px-2 py-0.5 text-xs font-bold',
                      isRecordWritten ? 'bg-sage-mist text-ink' : 'bg-graysoft text-charcoal-2',
                    )}
                  >
                    {isRecordWritten ? '작성 완료' : '작성 대기'}
                  </span>
                </span>{' '}
                <span className="mt-0.5 block">{progressLabel}</span>
              </span>
              <ChevronDown size={18} aria-hidden className="shrink-0 text-charcoal-3" />
            </button>
          )}

          {/* 좌: 현재 건 — HWP 양식 순서 세로 1열 */}
          <ConsoleCard className="max-md:rounded-lg">
            {!isBelowMd && (
              <div className="flex items-center gap-3 px-5 py-4">
                <div className="min-w-0 flex-1">
                  <p className="text-[11.5px] font-bold text-charcoal-3">
                    {group.facilityName} · {cursor + 1} / {group.items.length}건
                  </p>
                  <p className="mt-0.5 flex items-center gap-2 text-[17px] font-extrabold text-ink-deep">
                    <span className="truncate">{record.clubName ?? '—'}</span>
                    {written.has(record.bookingId) ? (
                      <span className="shrink-0 rounded-full bg-sage-mist px-2 py-0.5 text-[11px] font-bold text-ink">
                        작성 완료
                      </span>
                    ) : (
                      <span className="shrink-0 rounded-full bg-graysoft px-2 py-0.5 text-[11px] font-bold text-charcoal-3">
                        작성 대기
                      </span>
                    )}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => void navigator.clipboard?.writeText(toTabLine(record)).catch(() => undefined)}
                  className="btn btn-ghost btn-sm"
                  title="양식 순서대로 탭 구분 복사"
                >
                  <Copy size={14} />한 줄 복사
                </button>
              </div>
            )}

            <div className="flex flex-col gap-2 p-5 max-md:gap-0 max-md:p-0">
              {HWP_FIELDS.map((field) => (
                <CopyField
                  key={field.key}
                  label={field.label}
                  value={field.get(record)}
                  big={field.key === 'club' || field.key === 'purpose'}
                />
              ))}
              {/* 전체 양식 복사 — 신청서 한 건을 라벨: 값 여러 줄로 통째 복사 */}
              {!isBelowMd && (
                <button
                  type="button"
                  onClick={() => void navigator.clipboard?.writeText(toFormBlock(record)).catch(() => undefined)}
                  className="btn btn-secondary btn-sm mt-1 self-start"
                >
                  <Copy size={14} />전체 양식 복사
                </button>
              )}

              {/* 동아리원 명단(항목 5) — 기본 접힘, 학교 문서에 명단 붙여넣기용 */}
              <div className="mt-2 max-md:m-4">
                <ClubRosterAccordion clubId={record.clubId} clubName={record.clubName ?? '동아리'} />
              </div>
            </div>

            {!isBelowMd && (
              <div className="flex items-center gap-2.5 px-5 py-3.5">
                {previousButton}
                <p className="flex-1 text-center text-[12px] text-charcoal-3">
                  전체 <span className="tabular-nums font-bold text-ink-deep">{totalDone}/{bookings.length}</span>건 작성 완료
                </p>
                {nextButton}
              </div>
            )}
          </ConsoleCard>

          {/* 우: 시설 선택 + 현재 시설 건 리스트 + 진행률 */}
          {!isBelowMd && (
            <ConsoleCard>
              <div className="p-3">
                <p className="mb-2 px-1 text-[11.5px] font-bold tracking-wide04 text-charcoal-3">시설 선택</p>
                <div className="flex flex-col gap-1">
                  {groups.map((grp, index) => {
                    const doneInGroup = grp.items.filter((item) => written.has(item.bookingId)).length;
                    const allDone = doneInGroup === grp.items.length;
                    const active = index === facIdx;
                    return (
                      <button
                        key={grp.facilityId}
                        type="button"
                        onClick={() => {
                          setFacIdx(index);
                          setCursor(0);
                        }}
                        className={cn(
                          'flex items-center gap-2.5 rounded-md px-2.5 py-2 text-left outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ink',
                          active ? 'bg-sage-mist' : 'hover:bg-sage-tint',
                        )}
                      >
                        <span
                          className={cn(
                            'grid h-[18px] w-[18px] shrink-0 place-items-center rounded-full tabular-nums text-[10px] font-extrabold',
                            allDone ? 'bg-ink text-paper' : 'bg-graysoft text-charcoal-3',
                          )}
                        >
                          {allDone ? <Check size={11} strokeWidth={3.5} /> : grp.items.length}
                        </span>
                        <span
                          className={cn(
                            'flex-1 truncate text-[13.5px]',
                            active ? 'font-bold text-ink-deep' : 'font-semibold text-charcoal-2',
                          )}
                        >
                          {grp.facilityName}
                        </span>
                        <span className="tabular-nums text-[11px] text-charcoal-3">
                          {doneInGroup}/{grp.items.length}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="p-2.5">
                <div className="flex items-center justify-between px-1.5 pb-2">
                  <span className="text-[12.5px] font-bold text-ink-deep">{group.facilityName}</span>
                  <span className="text-[11px] text-charcoal-3">
                    {group.items.filter((item) => written.has(item.bookingId)).length}/{group.items.length}건 작성
                  </span>
                </div>
                <div className="mx-1.5 mb-2.5 h-[5px] overflow-hidden rounded-full bg-graysoft">
                  <div
                    className="h-full bg-ink"
                    style={{
                      width: `${(group.items.filter((item) => written.has(item.bookingId)).length / group.items.length) * 100}%`,
                    }}
                  />
                </div>
                <ul className="flex flex-col gap-0.5">
                  {group.items.map((item, index) => {
                    const done = written.has(item.bookingId);
                    const active = index === cursor;
                    return (
                      <li key={item.bookingId} className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => setCursor(index)}
                          className={cn(
                            'flex flex-1 items-center gap-2 rounded-md px-2.5 py-2 text-left outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ink',
                            active ? 'border border-sage-soft bg-sage-tint' : 'border border-transparent',
                          )}
                        >
                          <span
                            className={cn(
                              'flex-1 truncate text-[12.5px]',
                              done
                                ? 'font-semibold text-charcoal-3 line-through'
                                : active
                                  ? 'font-bold text-ink-deep'
                                  : 'font-semibold text-ink-deep',
                            )}
                          >
                            {item.clubName ?? '—'}
                          </span>
                          {/* 배치=동아리 단위라 전 행이 같은 이름 — 날짜(MM/DD)+시간이 유일한 구분자다(감사 #4). */}
                          <span className="tabular-nums text-[10.5px] text-charcoal-3">
                            {item.reservationDate.slice(5).replace('-', '/')} {item.startTime}
                          </span>
                        </button>
                        <button
                          type="button"
                          onClick={() => toggleWritten(item.bookingId)}
                          aria-label={done ? `${item.clubName ?? '건'} 작성 완료 해제` : `${item.clubName ?? '건'} 작성 완료`}
                          className={cn(
                            'grid h-[26px] w-[26px] shrink-0 place-items-center rounded-md border outline-none focus-visible:ring-2 focus-visible:ring-ink',
                            done ? 'border-ink bg-ink text-paper' : 'border-line text-transparent hover:border-sage',
                          )}
                        >
                          <Check size={13} strokeWidth={3.5} />
                        </button>
                      </li>
                    );
                  })}
                </ul>
              </div>
            </ConsoleCard>
          )}
        </div>
      )}

      {showsMobileBar && (
        <AdminBottomBar label="작성 진행">
          <div>
            <button
              type="button"
              aria-label="제출 목록 관리"
              aria-haspopup="dialog"
              onClick={() => {
                setCopyFailed(false);
                setSheet('manage');
              }}
              className="grid h-12 w-12 place-items-center rounded-md border border-line text-charcoal-2 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink"
            >
              <Ellipsis size={20} aria-hidden />
            </button>
          </div>
          {previousButton}
          {nextButton}
        </AdminBottomBar>
      )}

      {showsMobileBar && sheet === 'pick' && (
        <RecordPickerSheet
          description={`${batchTitle(batch)} · ${progressLabel}`}
          groups={groups}
          facilityIndex={facIdx}
          cursor={cursor}
          written={written}
          onSelectFacility={(index) => {
            setFacIdx(index);
            setCursor(0);
          }}
          onSelectRecord={(index) => {
            setCursor(index);
            setSheet(null);
          }}
          onToggleWritten={toggleWritten}
          onClose={() => setSheet(null)}
        />
      )}

      {showsMobileBar && sheet === 'manage' && (
        <ActionSheet
          title="제출 목록 관리"
          description={batchTitle(batch)}
          descriptionClassName="[overflow-wrap:anywhere]"
          busy={isBatchBusy}
          onClose={() => setSheet(null)}
        >
          {copyFailed && (
            <p role="alert" className="text-sm text-coral-deep">
              복사하지 못했어요. 다시 눌러 주세요.
            </p>
          )}
          <div className="flex flex-col">
            <ActionItem
              label="CSV"
              result={batchActions.isDownloading ? '내려받는 중입니다' : '이 제출 목록을 파일로 내려받습니다'}
              locked={isBatchBusy}
              onClick={() => void batchActions.downloadCsv(batch).then(() => setSheet(null))}
            />
            <ActionItem
              label="한 줄 복사"
              result="지금 건을 양식 순서대로 탭으로 나눠 복사합니다"
              locked={isBatchBusy}
              onClick={() => void copyAndCloseSheet(toTabLine(record))}
            />
            <ActionItem
              label="전체 양식 복사"
              result="지금 건을 ‘이름표: 값’ 여러 줄로 복사합니다"
              locked={isBatchBusy}
              onClick={() => void copyAndCloseSheet(toFormBlock(record))}
            />
            {isReviewing && (
              <ActionItem
                label="완료 처리"
                result="예약이 학교 등록 완료로 바뀌고 되돌릴 수 없습니다"
                locked={isBatchBusy}
                onClick={() => batchActions.setCompleteOpen(true)}
              />
            )}
          </div>
        </ActionSheet>
      )}

      {/* Dialog 는 쿼리 게이트 밖(페이지 레벨) — 완료 후 onSettled refetch 가 실패해도 결과 Dialog 가 사라지지 않게(상세 페이지 동일). */}
      <BatchCompleteDialog
        batch={batchActions.completeOpen && batch !== undefined ? batch : null}
        isPending={batchActions.isCompleting}
        onConfirm={() => void batchActions.confirmComplete(batchId)}
        onClose={() => batchActions.setCompleteOpen(false)}
      />
      <BatchCompleteResultDialog
        result={batchActions.completeResult}
        bookingsById={bookingsById}
        onClose={() => {
          batchActions.setCompleteResult(null);
          router.replace(ARCHIVE_ROUTE);
        }}
      />
    </main>
  );
}
