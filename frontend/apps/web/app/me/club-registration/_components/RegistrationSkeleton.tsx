import { Skeleton } from '@/components/loading/Skeleton';

// 지연 표시(delayed-show)는 바깥, 깜빡임(animate-pulse)은 안쪽 — 한 요소에 함께 걸면 animation 축약끼리 덮어쓴다(lint 가드).
export function RegistrationSkeleton({ label }: { label: string }) {
  return (
    <div role="status" aria-label={label} className="delayed-show">
      <div className="flex animate-pulse flex-col gap-5">
        <Skeleton className="h-56 rounded-lg" />
        <Skeleton className="h-40 rounded-lg" />
      </div>
    </div>
  );
}
