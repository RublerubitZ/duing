import { NoticeDetailTopBar } from '@/app/notices/_components/NoticeDetailTopBar';
import { TextLinesSkeleton } from '@/components/loading/Skeleton';

/** 행사 상세 로딩 — 화면 안 로딩과 경로 로딩 경계(loading.tsx)가 같은 모양을 쓴다(소식 상세와 같은 구조). */
export function PublicEventDetailSkeleton() {
  return (
    <div>
      <NoticeDetailTopBar fallbackHref="/events" />
      <div className="delayed-show mx-auto max-w-[1120px] px-4 py-16 sm:px-6 md:px-10">
        <TextLinesSkeleton lines={6} label="행사 불러오는 중" />
      </div>
    </div>
  );
}
