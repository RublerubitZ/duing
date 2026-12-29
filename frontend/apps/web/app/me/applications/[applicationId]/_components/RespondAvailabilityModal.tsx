'use client';

import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { X } from 'lucide-react';
import { ApiError } from '@duing/api';
import { useRespondAvailabilityMutation } from '@duing/hooks';
import type { ApplicantInterviewSelectableSlot } from '@duing/types';
import { useFormModalClose } from '@/app/_lib/useFormModalClose';
import { useIsMobileExplore } from '@/app/clubs/_lib/useIsMobileExplore';
import { SlotPickerByDateGroup } from '@/components/interview/SlotPickerByDateGroup';
import { uniformSlotMinutes } from '@/components/interview/_utils/localDateTime';
import { ButtonSpinner } from '@/components/loading/Spinner';

// 지원자 면접 가능 시간 응답 모달 (BE#8 — XOR payload).
// - 슬롯 경로: selected=true 인 슬롯을 초기 selectedSlotIds 로 프리필, 저장 시 { slotIds }
// - 가능없음 경로: "가능한 시간이 없어요" 토글 ON → 슬롯 피커 비활성 + textarea(선택, 500자)
//   저장 시 { noAvailableSlot: true, alternativeText? }
// XOR 는 UI 구조로 강제 — 토글 ON 이면 slotIds 를 payload 에 포함하지 않는다.
// 400/409 응답 시 서버 메시지를 인라인 에러로 표시(모달 유지).
//
// 모바일은 같은 상태·전송을 전체 화면 창으로 그린다(아래 isMobile 분기).
//
// 닫기(취소·바깥 클릭·Esc·뒤로가기)는 useFormModalClose 가 맡는다 — 마운트가 곧 열림이라 부모가 열 때만 그린다.

type Props = {
  onClose: () => void;
  applicationId: number;
  clubName: string;
  /** null 은 더는 고를 시간이 없는 단계 — 아직 보낸 적이 없으면 스스로 닫는다 */
  slots: ApplicantInterviewSelectableSlot[] | null;
  initialNoSlot?: boolean;
  initialAlternativeText?: string | null;
};

export function RespondAvailabilityModal({
  onClose,
  applicationId,
  clubName,
  slots: latestSlots,
  initialNoSlot,
  initialAlternativeText,
}: Props) {
  const isMobile = useIsMobileExplore();
  const respondMutation = useRespondAvailabilityMutation(applicationId);
  // 한 번 보낸 뒤로는 지워진 시간만 빼고 새 조회를 따라가지 않는다 — 거절되면 조회를 새로 받는데, 그 답이 서버 문구와 쓰던 글을 지우면 안 된다.
  const followsServer = respondMutation.isIdle;
  const [slots, setSlots] = useState(latestSlots ?? []);

  // 서버 phase 의 selected 로 초기 선택 상태 구성 (프리필).
  const initialSelected = slots.filter((slot) => slot.selected).map((slot) => slot.slotId);

  const [selectedSlotIds, setSelectedSlotIds] = useState<number[]>(initialSelected);
  if (latestSlots !== null && latestSlots !== slots) {
    setSlots(latestSlots);
    setSelectedSlotIds((slotIds) => slotIds.filter((slotId) => latestSlots.some((slot) => slot.slotId === slotId)));
  }
  const [noSlotToggle, setNoSlotToggle] = useState(initialNoSlot ?? false);
  const [alternativeText, setAlternativeText] = useState(initialAlternativeText ?? '');
  const [inlineError, setInlineError] = useState<string | null>(null);

  const dialogRef = useRef<HTMLDivElement | null>(null);

  const { requestClose, overlayProps, closeDialogs } = useFormModalClose({
    isDirty:
      noSlotToggle !== (initialNoSlot ?? false) ||
      alternativeText !== (initialAlternativeText ?? '') ||
      slots.some((slot) => slot.selected !== selectedSlotIds.includes(slot.slotId)),
    isSaving: respondMutation.isPending,
    onClose,
  });

  // 서버 응답이 바뀌면 그 값으로 다시 채운다.
  useEffect(() => {
    if (!followsServer) return;
    setSelectedSlotIds(slots.filter((s) => s.selected).map((s) => s.slotId));
    setNoSlotToggle(initialNoSlot ?? false);
    setAlternativeText(initialAlternativeText ?? '');
    setInlineError(null);
  }, [followsServer, slots, initialNoSlot, initialAlternativeText]);

  useEffect(() => {
    if (followsServer && latestSlots === null) onClose();
  }, [followsServer, latestSlots, onClose]);

  // 진입 시 첫 인터랙티브 요소 autofocus.
  useEffect(() => {
    const firstFocusable = dialogRef.current?.querySelector<HTMLElement>(
      'button:not([disabled])',
    );
    firstFocusable?.focus();
  }, []);

  const isSaveDisabled =
    respondMutation.isPending ||
    (!noSlotToggle && selectedSlotIds.length === 0);

  function handleSave() {
    setInlineError(null);
    const payload = noSlotToggle
      ? ({
          noAvailableSlot: true,
          ...(alternativeText.trim() ? { alternativeText: alternativeText.trim() } : {}),
        } as const)
      : ({ slotIds: selectedSlotIds } as const);

    respondMutation.mutate(payload, {
      onSuccess: () => {
        onClose();
      },
      onError: (error) => {
        const message =
          error instanceof ApiError
            ? error.message
            : error instanceof Error
            ? error.message
            : '저장에 실패했습니다.';
        setInlineError(message);
      },
    });
  }

  const alternativeTextField = (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
      <p style={{ fontSize: 12.5, color: 'var(--charcoal-3)', margin: 0 }}>
        사유를 남겨주세요 (선택, 500자 이내)
      </p>
      <textarea
        value={alternativeText}
        onChange={(event) =>
          setAlternativeText(event.target.value.slice(0, 500))
        }
        placeholder="운영진에게 전달할 내용을 입력하세요."
        rows={4}
        style={{
          width: '100%',
          padding: '10px 12px',
          borderRadius: 8,
          border: '1px solid var(--field)',
          fontSize: 13,
          resize: 'vertical',
          color: 'var(--ink-deep)',
          boxSizing: 'border-box',
        }}
      />
    </div>
  );

  if (isMobile) {
    const slotMinutes = uniformSlotMinutes(slots);
    return createPortal(
      <div {...overlayProps} className="duing fixed inset-0 z-50">
        <div
          ref={dialogRef}
          role="dialog"
          aria-modal="true"
          aria-labelledby="respond-availability-title"
          onClick={(event) => event.stopPropagation()}
          className="flex h-full flex-col"
        >
          <header className="flex items-center justify-between gap-2 bg-paper pb-2 pl-5 pr-2 pt-[calc(0.5rem+env(safe-area-inset-top))]">
            <div className="min-w-0">
              <h3 id="respond-availability-title" className="text-[17px] font-bold text-ink-deep">
                면접 가능한 시간 고르기
              </h3>
              <p className="truncate text-[13px] text-charcoal-3">{clubName}</p>
            </div>
            <button
              type="button"
              onClick={requestClose}
              disabled={respondMutation.isPending}
              aria-label="모달 닫기"
              className="grid h-11 w-11 shrink-0 place-items-center text-charcoal-2 disabled:opacity-50"
            >
              <X size={20} aria-hidden />
            </button>
          </header>

          <div className="min-h-0 flex-1 space-y-3 overflow-y-auto overscroll-contain p-4">
            {!noSlotToggle && (
              <>
                <p className="px-1 text-sm text-charcoal-2 break-keep">
                  <b className="font-bold text-ink-deep">되는 시간을 모두 골라 주세요.</b>{' '}
                  <span>
                    많이 고를수록 원하는 때에 잡히기 쉽습니다.
                    {slotMinutes !== null && ` 한 번에 ${slotMinutes}분입니다.`}
                  </span>
                </p>
                <SlotPickerByDateGroup
                  isMobile
                  slots={slots}
                  selectedSlotIds={selectedSlotIds}
                  onChange={setSelectedSlotIds}
                />
              </>
            )}
            <label className="flex cursor-pointer items-center gap-3 rounded-lg bg-paper p-4">
              <input
                type="checkbox"
                checked={noSlotToggle}
                onChange={(event) => setNoSlotToggle(event.target.checked)}
                className="h-5 w-5 shrink-0 accent-ink focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink"
              />
              <span>
                <span className="block text-[15px] font-bold text-ink-deep">되는 시간이 없어요</span>{' '}
                <span className="block text-[13px] text-charcoal-3">가능한 때를 적어 보내기</span>
              </span>
            </label>
            {noSlotToggle && <div className="rounded-lg bg-paper p-4">{alternativeTextField}</div>}
          </div>

          <footer className="border-t border-line bg-paper px-4 pb-[calc(0.75rem+env(safe-area-inset-bottom))] pt-3">
            {inlineError && (
              <p
                role="alert"
                className="mb-3 rounded-sm border border-coral/30 bg-coral/10 px-3 py-2 text-[13px] text-coral-deep [overflow-wrap:anywhere]"
              >
                {inlineError}
              </p>
            )}
            <button type="button" onClick={handleSave} disabled={isSaveDisabled} className="btn btn-primary w-full">
              {respondMutation.isPending && <ButtonSpinner />}
              {noSlotToggle ? '되는 시간 없음 보내기' : `${selectedSlotIds.length}개 보내기`}
            </button>
          </footer>
        </div>
        {closeDialogs}
      </div>,
      document.body,
    );
  }

  // body 로 포털한다 — 지원 상세 모달(transform 이 걸린 대화상자) 안에서 열리는데, 그 안에 그리면 fixed 가
  // 대화상자 기준이 돼 백드롭이 대화상자 박스만 덮고 상단바·하단 탭바가 원래 색으로 남는다.
  // body 는 .duing 스코프 밖이라 토큰(--paper 등)이 풀리지 않는다 — 루트에 duing 을 다시 건다(bg-cream 은 인라인 배경이 이긴다).
  return createPortal(
    <div
      {...overlayProps}
      className="duing"
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 50,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        background: 'rgba(20, 48, 37, 0.35)',
        padding: 16,
      }}
    >
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="respond-availability-title"
        onClick={(event) => event.stopPropagation()}
        style={{
          display: 'flex',
          flexDirection: 'column',
          maxHeight: '80vh',
          width: '100%',
          maxWidth: 480,
          borderRadius: 14,
          background: 'var(--paper)',
          padding: 24,
          boxShadow: 'var(--shadow-3)',
          gap: 0,
        }}
      >
        {/* Header */}
        <header
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            marginBottom: 16,
          }}
        >
          <h3
            id="respond-availability-title"
            style={{ fontSize: 15, fontWeight: 700, color: 'var(--ink-deep)', margin: 0 }}
          >
            면접 가능 시간 선택
          </h3>
          <button
            type="button"
            onClick={requestClose}
            disabled={respondMutation.isPending}
            className="tap-44 disabled:opacity-50"
            aria-label="모달 닫기"
            style={{
              width: 28,
              height: 28,
              borderRadius: 999,
              border: 'none',
              background: 'transparent',
              cursor: 'pointer',
              color: 'var(--charcoal-2)',
              display: 'grid',
              placeItems: 'center',
            }}
          >
            <svg
              width="14"
              height="14"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.8"
              strokeLinecap="round"
            >
              <path d="M6 6l12 12M18 6L6 18" />
            </svg>
          </button>
        </header>

        {/* "가능한 시간이 없어요" 토글 */}
        <label
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 8,
            marginBottom: 14,
            cursor: 'pointer',
            fontSize: 13,
            color: 'var(--ink-deep)',
          }}
        >
          <input
            type="checkbox"
            checked={noSlotToggle}
            onChange={(event) => setNoSlotToggle(event.target.checked)}
            aria-label="가능한 시간이 없어요"
          />
          가능한 시간이 없어요
        </label>

        {/* 슬롯 피커 또는 사유 textarea */}
        <div style={{ minHeight: 0, flex: 1, overflowY: 'auto' }}>
          {noSlotToggle ? (
            alternativeTextField
          ) : (
            <SlotPickerByDateGroup
              slots={slots}
              selectedSlotIds={selectedSlotIds}
              onChange={setSelectedSlotIds}
              disabled={false}
              minSelected={1}
            />
          )}
        </div>

        {/* 인라인 에러 */}
        {inlineError && (
          <p
            role="alert"
            className="border border-coral/30 bg-coral/10 text-coral-deep"
            style={{
              marginTop: 12,
              padding: '8px 12px',
              borderRadius: 8,
              fontSize: 12.5,
              margin: '12px 0 0',
            }}
          >
            {inlineError}
          </p>
        )}

        {/* 액션 버튼 */}
        <div
          style={{
            display: 'flex',
            justifyContent: 'flex-end',
            gap: 8,
            marginTop: 16,
          }}
        >
          <button
            type="button"
            onClick={requestClose}
            disabled={respondMutation.isPending}
            className="tap-44 disabled:opacity-50"
            style={{
              padding: '8px 16px',
              borderRadius: 8,
              border: '1px solid var(--gray-line)',
              background: 'transparent',
              fontSize: 13,
              color: 'var(--charcoal-2)',
              cursor: 'pointer',
            }}
          >
            취소
          </button>
          <button
            type="button"
            onClick={handleSave}
            disabled={isSaveDisabled}
            className="tap-44 inline-flex items-center gap-1.5"
            style={{
              padding: '8px 16px',
              borderRadius: 8,
              border: 'none',
              background: isSaveDisabled ? 'var(--charcoal-3)' : 'var(--ink-soft)',
              color: 'var(--paper)',
              fontSize: 13,
              cursor: isSaveDisabled ? 'not-allowed' : 'pointer',
              opacity: isSaveDisabled ? 0.55 : 1,
            }}
          >
            {respondMutation.isPending && <ButtonSpinner />}저장
          </button>
        </div>
      </div>
      {closeDialogs}
    </div>,
    document.body,
  );
}
