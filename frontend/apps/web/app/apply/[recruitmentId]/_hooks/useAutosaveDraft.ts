'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { ApiError } from '@duing/api';
import { useApplicationDraftMutation } from '@duing/hooks';
import type { DraftAnswer } from '@duing/types';
import { TEXT_ANSWER_MAX_LENGTH } from '../_lib/applyAnswers';

type SettledAutosaveStatus =
  | { kind: 'idle' }
  | { kind: 'saved'; at: Date }
  | { kind: 'closed' }
  | { kind: 'error'; message: string };

export type AutosaveStatus =
  | SettledAutosaveStatus
  // 직전 상태를 싣는다 — 저장 중에도 상단 바가 직전 문구(마지막 저장 시각·오류)를 그대로 두어 높이·폭이 흔들리지 않는다.
  | { kind: 'saving'; previous: SettledAutosaveStatus };

type Options = { recruitmentId: number; enabled: boolean };

const hasOverflowAnswer = (answers: DraftAnswer[]) =>
  answers.some((answer) => answer.values.some((value) => value.length > TEXT_ANSWER_MAX_LENGTH));

export function useAutosaveDraft(
  answers: DraftAnswer[],
  { recruitmentId, enabled }: Options,
) {
  const mutation = useApplicationDraftMutation(recruitmentId);
  const { mutate } = mutation;
  // 떠날 때 저장 전용 관찰자 — 디바운스 저장의 관찰자를 reset 하면, 정리만 돌고 화면은 남는 렌더링(Activity hidden)에서 진행 중 저장까지 떼어 '저장 중'에 멈춘다.
  const { mutateAsync: saveOnLeave, reset: resetLeaveSave } = useApplicationDraftMutation(recruitmentId);
  const [autosaveStatus, setAutosaveStatus] = useState<AutosaveStatus>({ kind: 'idle' });
  // 서버에 이미 있거나(마운트 시드·저장 성공) 다시 보내도 결과가 같은(400·404·300자 넘침) 답변 직렬화 — 같으면 보내지 않는다.
  const lastSerializedRef = useRef<string | null>(null);
  // save 가 보내는 중인 답(없으면 null) — 렌더를 기다리지 않고 거르려고 상태가 아니라 ref 로 둔다.
  const savingAnswersRef = useRef<DraftAnswer[] | null>(null);
  // 언마운트 정리 함수·가려짐 리스너는 마운트 때 한 번만 걸린다 — 떠나는 순간의 값은 렌더마다 갱신하는 ref 로 읽는다.
  const latestRef = useRef({ answers, enabled, statusKind: autosaveStatus.kind });

  useEffect(() => {
    latestRef.current = { answers, enabled, statusKind: autosaveStatus.kind };
  });

  // 디바운스를 기다리지 않고 보내야 할 답(없으면 null) — 떠날 때와 가려질 때가 같은 조건을 쓴다.
  const readUnsavedAnswers = useCallback((): DraftAnswer[] | null => {
    const { answers: latestAnswers, enabled: latestEnabled, statusKind } = latestRef.current;
    if (!latestEnabled || statusKind === 'closed') return null;
    if (lastSerializedRef.current === null || JSON.stringify(latestAnswers) === lastSerializedRef.current) return null;
    return hasOverflowAnswer(latestAnswers) ? null : latestAnswers;
  }, []);

  const save = useCallback(
    (answersToSave: DraftAnswer[]) => {
      // 보내는 중인 답과 같으면 또 줄 세우지 않는다 — pagehide·visibilitychange 가 이어 오거나, 가려질 때 보낸 직후 밀린 디바운스
      // 타이머가 렌더보다 먼저 돌거나(WebKit), 느린 회선에서 앱을 오갈 때 겹친다. 쌓이면 새 답의 저장이 그 뒤로 밀린다.
      if (answersToSave === savingAnswersRef.current) return;
      savingAnswersRef.current = answersToSave;
      const serialized = JSON.stringify(answersToSave);
      setAutosaveStatus((current) => ({
        kind: 'saving',
        previous: current.kind === 'saving' ? current.previous : current,
      }));
      mutate(
        { answers: answersToSave },
        {
          onSuccess: () => {
            lastSerializedRef.current = serialized;
            setAutosaveStatus({ kind: 'saved', at: new Date() });
          },
          onError: (mutationError: unknown) => {
            if (mutationError instanceof ApiError && mutationError.status === 410) {
              setAutosaveStatus({ kind: 'closed' });
            } else {
              // 400(답변 길이 등)·404(모집 없음·비공개 동아리)는 같은 내용을 다시 보내도 같다 — 답이 바뀔 때만 다시 보낸다.
              // 5xx·NETWORK·TIMEOUT, 갱신이 잠깐 안 돼 올라온 401 은 지금처럼 2초 뒤 같은 내용을 다시 보낸다.
              if (mutationError instanceof ApiError && (mutationError.status === 400 || mutationError.status === 404)) {
                lastSerializedRef.current = serialized;
              }
              setAutosaveStatus({
                kind: 'error',
                message: '임시저장에 실패했어요. 잠시 후 다시 시도해주세요.',
              });
            }
          },
          onSettled: () => {
            savingAnswersRef.current = null;
          },
        },
      );
    },
    [mutate],
  );

  // 화면을 떠나면 디바운스가 지운 마지막 입력을 한 번 보낸다 — 저장 중이어도 scope 가 진행 중 저장 뒤로 줄 세운다.
  useEffect(
    () => () => {
      const leavingAnswers = readUnsavedAnswers();
      if (leavingAnswers === null) return;
      // 알릴 화면이 없어 실패는 삼키고, 끝나면 관찰자를 떼어 MutationCache 가 치우게 한다(붙어 있으면 답 전문이 남는다).
      void saveOnLeave({ answers: leavingAnswers }).catch(() => undefined).finally(resetLeaveSave);
    },
    [saveOnLeave, resetLeaveSave, readUnsavedAnswers],
  );

  // 새로고침·탭 닫기·앱 전환은 언마운트 없이 문서만 내려간다 — 가려지는 순간 보낸다(저장 요청은 keepalive 라 문서가 사라져도 끝난다).
  // 화면이 다시 보일 수 있어 디바운스 저장과 같은 길(save)로 보낸다 — 저장 상태 표시와 실패 뒤 재시도가 그대로 이어진다.
  // 한계: 다른 저장이 진행 중이면 새 답은 그 뒤에 줄 서므로, 그사이 문서가 내려가면 나가지 못할 수 있다 — 옛 답이 새 답을 덮지 않게 하는 순서와 맞바꿨다.
  // Chromium 은 문서가 내려갈 때 떠 있던 keepalive 요청을 끝까지 보내면서 페이지에는 실패로 알려, 같은 답이 한 번 더 나갈 수 있다(내용이 같아 해가 없다).
  // 한계: keepalive 요청은 타임아웃으로 끊어도 브라우저가 뒤늦게 보낼 수 있다(Chromium·WebKit 실측) — 그사이 더 새로운 답이 저장됐다면
  // 서버 임시저장본이 옛 답으로 돌아간다(제출 내용은 폼 상태라 영향 없다). 서버가 순번으로 옛 저장을 버려야 닫힌다.
  useEffect(() => {
    const saveNow = () => {
      const unsavedAnswers = readUnsavedAnswers();
      if (unsavedAnswers !== null) save(unsavedAnswers);
    };
    const saveWhenHidden = () => {
      if (document.visibilityState === 'hidden') saveNow();
    };
    document.addEventListener('visibilitychange', saveWhenHidden);
    // Safari 는 문서가 내려갈 때 visibilitychange 가 오지 않을 수 있다.
    window.addEventListener('pagehide', saveNow);
    return () => {
      document.removeEventListener('visibilitychange', saveWhenHidden);
      window.removeEventListener('pagehide', saveNow);
    };
  }, [readUnsavedAnswers, save]);

  useEffect(() => {
    const serialized = JSON.stringify(answers);
    // 첫 실행 값 = 마운트 시드다. 열기만 해서는 저장하지 않는다 — 저장 시각이 방문 시각이 되고,
    // 조회가 실패한 채 열린 폼이면 빈 답이 서버 초안을 덮는다(RecruitmentForm 의 initialDraftSnapshot 과 같은 방식).
    if (lastSerializedRef.current === null) {
      lastSerializedRef.current = serialized;
      return;
    }
    // 저장 중엔 타이머를 걸지 않는다 — PUT 이 겹치면 늦게 끝난 옛 내용이 새 내용을 덮을 수 있다.
    // 끝나서 상태가 바뀌면 이 effect 가 그때의 답으로 다시 돈다.
    if (!enabled || autosaveStatus.kind === 'closed' || autosaveStatus.kind === 'saving') return;
    if (serialized === lastSerializedRef.current) return;

    const timer = setTimeout(() => {
      // 넘친 값(한글 조합 중·옛 초안)은 보내도 400 이다 — 보내지 않고 알린 뒤, 다른 값으로 바뀌면 그 값을 저장한다.
      if (hasOverflowAnswer(answers)) {
        setAutosaveStatus({
          kind: 'error',
          message: `${TEXT_ANSWER_MAX_LENGTH}자를 넘은 답변이 있어 임시저장하지 않았어요. ${TEXT_ANSWER_MAX_LENGTH}자 이내로 줄여주세요.`,
        });
        lastSerializedRef.current = serialized;
        return;
      }
      save(answers);
    }, 2000);

    return () => clearTimeout(timer);
    // kind 가 아니라 상태 객체를 본다 — 곧바로 실패하면(오프라인 등) 오류 → 저장 중 → 오류가 한 렌더로 합쳐져, kind 만 보면 재시도 타이머가 다시 걸리지 않는다.
  }, [answers, enabled, recruitmentId, save, autosaveStatus]);

  return autosaveStatus;
}
