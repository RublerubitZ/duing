import { useSponsorIntentMutation, useSponsorIntentQuery } from '@duing/hooks';

import { extractErrorMessage } from '@/app/_lib/extractErrorMessage';
import { formatCount } from '../_lib/assemblyView';

/** 재학생에게 보이는 응원 — 조회가 안 되거나 0명이면 비워 둔다. */
export function SponsorIntentCount() {
  const { data: intent } = useSponsorIntentQuery();
  if (!intent || intent.count === 0) return null;
  return (
    <p className="mt-3 break-keep text-[14px] font-semibold text-ink">
      졸업생 {formatCount(intent.count)}명이 후원할 글을 기다리고 있어요.
    </p>
  );
}

/** 졸업생의 후원 의사 표시 — 인원만 세고 매칭하지 않는다. 실제 후원은 글마다 '후원하기'로 한다. */
export function SponsorIntentBox() {
  const { data: intent } = useSponsorIntentQuery();
  const mutation = useSponsorIntentMutation();
  if (!intent) return null;
  return (
    <div className="mt-2">
      <button
        type="button"
        onClick={() => mutation.mutate(!intent.mine)}
        disabled={mutation.isPending}
        className="btn btn-secondary min-h-11 w-full disabled:opacity-50"
      >
        {intent.mine ? '후원 의사 거두기' : '후원 의사 밝히기'}
      </button>
      <p role="status" className="mt-2 break-keep text-[13px] text-charcoal-2">
        {intent.mine
          ? '후원 의사를 밝혔어요. 새 글이 올라오면 아래 목록에 나와요. 글마다 후원하기를 누르면 매칭되고, 여러 명을 후원해도 돼요.'
          : '아직 글이 없거나 기다리는 중이라면 알려 주세요. 이름은 받지 않고 인원만 하루 동안 보여요. 자동으로 매칭되지 않아요.'}
      </p>
      {mutation.isError && (
        <p role="alert" className="mt-1 text-[13px] text-coral-deep">
          {extractErrorMessage(mutation.error) ?? '처리하지 못했어요. 잠시 후 다시 시도해 주세요.'}
        </p>
      )}
    </div>
  );
}
