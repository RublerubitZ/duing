'use client';

import { useState } from 'react';

/**
 * '다시 시도'를 눌렀는데 또 실패하면 스크린리더에 알린다 — 눈에는 버튼 문구가 돌아오는 것이 보이지만 들리는 것은 없었다.
 * 사용자가 눌러 시작한 것만 알린다. 화면이 스스로 다시 받다 실패한 것은 지금처럼 알리지 않는다(#1549).
 *
 * @param isRetrying 실패 뒤 다시 받는 중 — 버튼을 잠그는 판정과 같은 값.
 * @param isRetryShown 다시 시도 버튼(실패 안내)이 그려져 있는가 — 안내보다 오래 남는 화면만 넘긴다. 성공해 사라진 뒤 다음 실패 때 옛 안내가 남지 않게.
 * @returns status 는 버튼 곁에 그린다 — 누르기 전부터 빈 채로 있어야 나중에 들어온 글이 읽힌다.
 */
export function useRetryFailedStatus(isRetrying: boolean, isRetryShown = true) {
  // shortcut: '받는 중'이 한 번도 그려지지 않고 실패하면 알리지 못한다(useRetrySuccessFocus 와 같은 한계) — 문제가 되면 refetch 결과로 가른다.
  const [step, setStep] = useState<'idle' | 'pressed' | 'retrying' | 'failed'>('idle');
  if (step !== 'idle' && !isRetryShown) setStep('idle');
  else if (step === 'pressed' && isRetrying) setStep('retrying');
  else if (step === 'retrying' && !isRetrying) setStep('failed');

  return {
    status: (
      // role="status" 가 아니라 aria-live 만 준다 — 안드로이드 크롬 + TalkBack 에서 들어 보니 누를 때마다 빈 자리의 역할 이름("status")이 먼저 읽혔다.
      <span aria-live="polite" className="sr-only">
        {step === 'failed' ? '다시 불러오지 못했어요.' : null}
      </span>
    ),
    markRetryPressed: () => setStep('pressed'),
  };
}
