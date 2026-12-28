import { kstDateTimeFormatter, parseKstInstant } from '@duing/hooks';
import type { ClubEventManagement } from '@duing/types';

const MONTH_DAY = kstDateTimeFormatter({ month: 'long', day: 'numeric' });
const monthDay = (instant: string) => MONTH_DAY.format(parseKstInstant(instant));

/** 총동연이 내리거나 고친 사실과 사유. 내린 뒤 고친 행사는 둘 다 보인다 — 하나만 보이면 내린 이유가 사라진다. */
export function ClubEventModerationNotice({ management }: { management: ClubEventManagement }) {
  const { hiddenAt, hiddenReason, lastEditedAt, lastEditReason } = management;
  if (hiddenAt === null && lastEditedAt === null) return null;

  return (
    <div className="space-y-1.5 break-keep rounded-xl bg-coral/5 px-4 py-3 text-sm text-coral-deep [overflow-wrap:anywhere]">
      {hiddenAt !== null && (
        <>
          <p className="font-semibold">{`총동연이 ${monthDay(hiddenAt)}에 공개를 내렸어요 · ${hiddenReason ?? ''}`}</p>
          <p className="text-xs">
            공개를 켜 두어도 보이지 않아요. 내용을 고친 뒤 다시 공개하려면 1:1 문의로 알려 주세요.
          </p>
        </>
      )}
      {lastEditedAt !== null && <p>{`총동연이 ${monthDay(lastEditedAt)}에 고쳤어요 · ${lastEditReason ?? ''}`}</p>}
    </div>
  );
}
