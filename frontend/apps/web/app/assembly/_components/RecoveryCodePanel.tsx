'use client';

import { useEffect, useRef } from 'react';

import { CopyButton } from '@/app/_components/CopyButton';

/** 신청 직후 한 번만 보이는 복구 코드 — 서버가 다시 알려 주지 않으므로 학생이 저장했다고 할 때까지 남긴다. */
export function RecoveryCodePanel({ recoveryCode, onDone }: { recoveryCode: string; onDone: () => void }) {
  const headingRef = useRef<HTMLHeadingElement>(null);
  // 긴 폼이 사라지고 이 상자로 바뀐다 — 스크린리더와 화면을 여기로 데려온다.
  useEffect(() => headingRef.current?.focus(), []);

  return (
    <section aria-labelledby="recovery-code" className="card p-5 md:p-6">
      <h2 id="recovery-code" ref={headingRef} tabIndex={-1} className="scroll-mt-4 text-[20px] outline-none">
        신청했어요. 복구 코드를 저장해 주세요
      </h2>
      <p className="mt-3 break-keep text-[14px] text-charcoal-2">
        이 코드는 지금 한 번만 보여요. 다른 브라우저로 옮기거나 쿠키가 지워졌을 때 학번과 함께 입력하면 이 방향의
        인증을 다시 불러올 수 있어요.
      </p>
      <div className="ph-no-capture mt-4 flex flex-wrap items-center justify-between gap-2 rounded-md bg-sage-mist px-4 py-3 [&>button]:min-h-11 [&>button]:min-w-11">
        <code className="select-all font-body text-[20px] font-bold tabular-nums tracking-wide04 text-ink-deep">
          {recoveryCode}
        </code>
        <CopyButton label="복사" value={recoveryCode} />
      </div>
      <button type="button" onClick={onDone} className="btn btn-primary mt-4 min-h-11 w-full">
        코드를 저장했어요
      </button>
    </section>
  );
}
