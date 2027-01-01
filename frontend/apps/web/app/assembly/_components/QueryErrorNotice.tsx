/** 처음부터 받지 못한 조회 — 받은 뒤의 갱신 실패는 마지막 값을 두고 StaleNotice 로만 알린다. */
export function QueryErrorNotice({ message, onRetry }: { message: string; onRetry: () => void }) {
  return (
    <div role="alert" className="card flex flex-wrap items-center justify-between gap-3 p-5">
      <p className="text-[14px] text-charcoal-2">{message}</p>
      <button type="button" onClick={onRetry} className="btn btn-secondary min-h-11">
        다시 시도
      </button>
    </div>
  );
}

export function StaleNotice({ className = 'text-coral-deep' }: { className?: string }) {
  return (
    <p role="status" className={`text-[12.5px] ${className}`}>
      최신 정보를 불러오지 못했어요.
    </p>
  );
}
