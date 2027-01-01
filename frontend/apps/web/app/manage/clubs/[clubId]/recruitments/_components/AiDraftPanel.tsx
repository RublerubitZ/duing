'use client';

import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { ApiError, httpFallbackMessage } from '@duing/api';
import { useCreateRecruitmentAiDraftMutation } from '@duing/hooks';
import type { QuestionItemPayload, RecruitmentAiDraft, TargetRole } from '@duing/types';
import { MarkdownProse } from '@/components/markdown/MarkdownProse';
import { ButtonSpinner } from '@/components/loading/Spinner';
import type { AiDraftUsage } from '../_lib/recruitmentDraft';
import type { BuilderQuestion } from './QuestionBuilder';

const MEMO_MAX_LENGTH = 300;
const FAILED_MESSAGE = '초안을 만들지 못했습니다. 잠시 뒤 다시 시도하거나 직접 작성해 주세요.';

/** 폼에서 AI 초안이 바꾸는 값. 사용 여부를 함께 두어, 되돌리면 그 글을 쓰던 때의 값으로 돌아간다. */
export type DraftTarget = {
  content: string;
  questionItems: BuilderQuestion[];
  aiDraftUsage: AiDraftUsage;
};
/** 제안 — 만들 때의 설정을 함께 둔다(그 뒤 설정이 바뀌었는지 알리려고). */
type Proposal = RecruitmentAiDraft & { targetRole: TargetRole; useInterview: boolean };
type AppliedDraft = { previous: DraftTarget; applied: DraftTarget; proposal: Proposal };

type AiDraftPanelProps = {
  clubId: number;
  targetRole: TargetRole;
  useInterview: boolean;
  /** 지금 폼에 있는 값. */
  current: DraftTarget;
  /** 임시저장 배너가 떠 있는 동안에는 막는다 — 적용하면 자동 저장이 옛 저장본을 경고 없이 덮는다. */
  isBlockedByDraftBanner: boolean;
  toBuilderQuestions: (items: QuestionItemPayload[]) => BuilderQuestion[];
  onRequest: () => void;
  /** 적용과 되돌리기 — 폼의 값을 통째로 바꾼다. */
  onReplace: (next: DraftTarget) => void;
  /** 떠나면 사라질 메모·제안(기다리는 초안 포함)이 있는지 — 임시저장에 남지 않아 폼이 떠나기 전에 묻는다. 참조가 고정된 함수를 넘긴다. */
  onUnsavedWorkChange: (hasUnsavedWork: boolean) => void;
};

const isSameTarget = (left: DraftTarget, right: DraftTarget) =>
  left.content === right.content &&
  JSON.stringify(left.questionItems) === JSON.stringify(right.questionItems);

/**
 * AI 로 안내문·질문 초안 만들기. 결과는 폼에 바로 넣지 않고 제안으로 보여 주며, 적용·되돌리기는 사용자가 고른다.
 * 상태를 폼이 아니라 여기 두는 이유: 외부 폼으로 바꾸면 이 영역이 사라지면서 제안·되돌리기 값·늦은 응답이 함께 버려진다.
 */
export function AiDraftPanel({
  clubId,
  targetRole,
  useInterview,
  current,
  isBlockedByDraftBanner,
  toBuilderQuestions,
  onRequest,
  onReplace,
  onUnsavedWorkChange,
}: AiDraftPanelProps) {
  const fieldId = useId();
  const [memo, setMemo] = useState('');
  const [proposal, setProposal] = useState<Proposal | null>(null);
  const [appliedDraft, setAppliedDraft] = useState<AppliedDraft | null>(null);
  // 마지막으로 제안을 받아 낸 메모 — 뒤이은 요청이 실패해도 이미 쓴 메모다.
  const [usedMemo, setUsedMemo] = useState('');
  const createAiDraft = useCreateRecruitmentAiDraftMutation(clubId);

  // isPending 은 다음 렌더에야 바뀐다 — 빠르게 두 번 누르면 하루 3회 중 2회가 나가지 않게 바로 막는다.
  const isRequestingRef = useRef(false);
  const requestButtonRef = useRef<HTMLButtonElement>(null);
  const proposalHeadingRef = useRef<HTMLHeadingElement>(null);
  const revertButtonRef = useRef<HTMLButtonElement>(null);
  // 누른 버튼이 사라지는 동작 뒤에 포커스를 둘 곳 — 화면이 바뀐 다음에 옮긴다.
  const focusAfterRenderRef = useRef<'proposal' | 'revert' | 'request' | null>(null);
  useEffect(() => {
    const focusTarget = focusAfterRenderRef.current;
    if (focusTarget === null) return;
    focusAfterRenderRef.current = null;
    if (focusTarget === 'revert') revertButtonRef.current?.focus();
    if (focusTarget === 'request') requestButtonRef.current?.focus();
    if (focusTarget === 'proposal') {
      // 기다리는 동안 다른 칸이나 창으로 갔으면 그대로 둔다.
      const focusedElement = document.activeElement;
      if (focusedElement === document.body || focusedElement === requestButtonRef.current) {
        proposalHeadingRef.current?.focus({ preventScroll: true });
      }
    }
  });

  // 제안이나 오류 문구가 위에 끼어들면 아래에서 쓰거나 읽던 곳이 밀려난다 — 밀린 만큼 스크롤해 제자리에 둔다.
  const sectionRef = useRef<HTMLElement>(null);
  const viewAnchorRef = useRef<{ element: Element; top: number } | null>(null);
  useLayoutEffect(() => {
    const viewAnchor = viewAnchorRef.current;
    if (viewAnchor === null) return;
    viewAnchorRef.current = null;
    window.scrollBy({ top: viewAnchor.element.getBoundingClientRect().top - viewAnchor.top });
  }, [proposal, createAiDraft.isError]);

  function rememberViewAnchor() {
    // 요청 버튼이, 앞선 제안이 있으면 그 제목이 화면 위로 지나갔으면 이 영역 아래를 보고 있는 것이다.
    const lastLandmark = proposalHeadingRef.current ?? requestButtonRef.current;
    const isReadingBelow = (lastLandmark?.getBoundingClientRect().bottom ?? 0) < 0;
    const element = isReadingBelow ? sectionRef.current?.nextElementSibling : document.activeElement;
    if (!element) return;
    const { top } = element.getBoundingClientRect();
    // 쓰던 칸이 화면 아래에 있으면 이 영역을 보고 있는 것이다 — 맞추면 보던 제안이 밀려난다.
    if (top < window.innerHeight) viewAnchorRef.current = { element, top };
  }

  const isRequestBlocked = isBlockedByDraftBanner || createAiDraft.isPending;
  // 적용한 뒤 고쳤으면 되돌리지 않는다 — 고친 내용을 잃는다.
  const canRevert = appliedDraft !== null && isSameTarget(current, appliedDraft.applied);
  const hasCurrentText = current.content.trim() !== '' || current.questionItems.length > 0;
  const isProposalOutdated =
    proposal !== null &&
    (proposal.targetRole !== targetRole || proposal.useInterview !== useInterview);

  // 제안을 받은 메모는 할 일을 마쳤다 — 그 제안을 적용하거나 버린 뒤에는 남아 있어도 묻지 않는다.
  const hasUnusedMemo = memo.trim() !== '' && memo.trim() !== usedMemo;
  // 기다리는 중에 떠나면 하루 횟수만 쓰고 초안을 받지 못한다.
  const hasUnsavedWork = proposal !== null || createAiDraft.isPending || hasUnusedMemo;
  useEffect(() => {
    onUnsavedWorkChange(hasUnsavedWork);
    // 외부 폼으로 바꿔 이 영역이 사라지면 메모와 제안도 이미 버려졌다.
    return () => onUnsavedWorkChange(false);
  }, [hasUnsavedWork, onUnsavedWorkChange]);

  function handleRequest() {
    if (isRequestBlocked || isRequestingRef.current) return;
    isRequestingRef.current = true;
    onRequest();
    createAiDraft.mutate(
      { targetRole, useInterview, memo: memo.trim() || undefined },
      {
        // 이 영역이 사라졌으면 불리지 않는다(외부 폼으로 바꾼 뒤 늦게 온 응답).
        onSuccess: (draft) => {
          rememberViewAnchor();
          setProposal({ ...draft, targetRole, useInterview });
          setUsedMemo(memo.trim());
          focusAfterRenderRef.current = 'proposal';
        },
        onError: rememberViewAnchor,
        onSettled: () => {
          isRequestingRef.current = false;
        },
      },
    );
  }

  function handleApply() {
    if (proposal === null) return;
    const applied: DraftTarget = {
      content: proposal.content,
      questionItems: toBuilderQuestions(proposal.questionItems),
      aiDraftUsage: 'applied',
    };
    // 앞서 적용한 초안이 그대로면 되돌릴 곳은 여전히 처음에 직접 쓴 글이다.
    const previous = appliedDraft !== null && canRevert ? appliedDraft.previous : current;
    setAppliedDraft({ previous, applied, proposal });
    setProposal(null);
    onReplace(applied);
    focusAfterRenderRef.current = 'revert';
  }

  function handleRevert() {
    if (appliedDraft === null) return;
    onReplace(appliedDraft.previous);
    // 하루 횟수가 적어 되돌린 제안은 다시 보여 준다. 그사이 새 제안이 와 있으면 그것을 둔다.
    setProposal((openProposal) => openProposal ?? appliedDraft.proposal);
    setAppliedDraft(null);
    focusAfterRenderRef.current = 'request';
  }

  function handleDiscard() {
    setProposal(null);
    focusAfterRenderRef.current = 'request';
  }

  const requestError = createAiDraft.error;
  const memoHintId = `${fieldId}-memo-hint`;
  const blockedNoticeId = `${fieldId}-blocked`;

  return (
    // ph-no-capture — 메모와 초안 본문이 화면 자동 수집에 실리지 않게 한다.
    <section
      ref={sectionRef}
      aria-labelledby={`${fieldId}-title`}
      className="ph-no-capture mb-4 rounded-[18px] border border-line bg-sage-tint p-[22px]"
    >
      <h3 id={`${fieldId}-title`} className="text-[16px] font-bold text-ink-deep">
        AI로 초안 만들기
      </h3>
      <p className="mt-1 text-[12.5px] leading-relaxed text-charcoal-2">
        동아리 정보로 안내문과 지원서 질문 초안을 만들어요.
      </p>

      <label className="mt-4 block">
        <span className="block text-[12.5px] font-bold text-charcoal-2">
          강조할 점 <span className="font-normal text-charcoal-3">(선택)</span>
        </span>
        <textarea
          rows={2}
          maxLength={MEMO_MAX_LENGTH}
          value={memo}
          onChange={(event) => setMemo(event.target.value)}
          aria-describedby={memoHintId}
          className="mt-1 w-full resize-y rounded-[10px] border border-field bg-paper px-3 py-2 text-sm focus:border-ink focus:outline-none focus:ring-[3px] focus:ring-ink/15"
          placeholder="예: 초보자도 환영하고 장비를 빌려줘요"
        />
      </label>
      <p id={memoHintId} className="mt-1 text-xs leading-relaxed text-charcoal-3">
        동아리마다 하루 3번까지 만들 수 있어요. 연락처 등 개인정보는 적지 마세요.
      </p>

      <div className="mt-3 flex flex-wrap items-center gap-3">
        {/* disabled 로 끄면 누른 버튼에서 포커스가 사라진다(DESIGN.md) — aria-disabled 로 두고 누름만 막는다. */}
        <button
          ref={requestButtonRef}
          type="button"
          onClick={handleRequest}
          aria-disabled={isRequestBlocked}
          aria-describedby={isBlockedByDraftBanner ? blockedNoticeId : undefined}
          className="btn btn-secondary btn-sm tap-44 aria-disabled:cursor-not-allowed aria-disabled:opacity-50"
        >
          {createAiDraft.isPending && <ButtonSpinner />}
          초안 만들기
        </button>
        <p role="status" className="text-xs text-charcoal-2">
          {createAiDraft.isPending
            ? '초안을 만들고 있어요. 10초쯤 걸려요.'
            : createAiDraft.isSuccess && proposal !== null && '초안이 왔어요. 아래에서 확인해 주세요.'}
        </p>
      </div>

      {isBlockedByDraftBanner && (
        <p id={blockedNoticeId} className="mt-2 text-xs text-charcoal-2">
          작성 중이던 내용을 먼저 이어서 쓸지 새로 쓸지 골라 주세요.
        </p>
      )}
      {createAiDraft.isError && (
        <p role="alert" className="mt-2 text-xs text-danger">
          {requestError instanceof ApiError &&
          requestError.message !== httpFallbackMessage(requestError.status)
            ? requestError.message
            : FAILED_MESSAGE}
        </p>
      )}

      {canRevert && (
        <div className="mt-4 flex flex-wrap items-center gap-3 border-t border-line pt-4">
          <p className="text-sm text-charcoal-2">안내문과 질문에 적용했어요.</p>
          <button ref={revertButtonRef} type="button" onClick={handleRevert} className="btn btn-secondary btn-sm tap-44">
            되돌리기
          </button>
        </div>
      )}

      {proposal !== null && (
        <div className="mt-4 rounded-[13px] border border-line bg-paper p-4">
          <h4
            ref={proposalHeadingRef}
            tabIndex={-1}
            className="text-sm font-bold text-ink-deep outline-none"
          >
            AI 제안
          </h4>
          <p className="mt-1 text-xs text-charcoal-2">
            사실과 다른 내용이 있을 수 있어요. 확인하고 공개해 주세요.
          </p>
          {isProposalOutdated && (
            <p className="mt-1 text-xs text-charcoal-2">
              모집 대상이나 면접 설정이 바뀌었어요. 바뀌기 전 설정으로 만든 초안이에요.
            </p>
          )}
          <MarkdownProse content={proposal.content} className="mt-3" />
          <ol className="mt-3 list-decimal space-y-2 pl-5 text-sm text-charcoal-2">
            {proposal.questionItems.map((question, questionIndex) => (
              <li key={questionIndex}>
                {question.text}
                {question.choices.length > 0 && (
                  <span className="block text-xs text-charcoal-3">
                    {question.choices.map((choice) => choice.label).join(' · ')}
                  </span>
                )}
              </li>
            ))}
          </ol>
          {hasCurrentText && (
            <p className="mt-3 text-xs text-charcoal-2">적용하면 지금 쓴 안내문과 질문이 바뀌어요.</p>
          )}
          <div className="mt-3 flex flex-wrap gap-2">
            <button type="button" onClick={handleApply} className="btn btn-primary btn-sm tap-44">
              적용하기
            </button>
            <button type="button" onClick={handleDiscard} className="btn btn-secondary btn-sm tap-44">
              버리기
            </button>
          </div>
        </div>
      )}
    </section>
  );
}
