import { ClubCard } from '@/app/clubs/_components/ClubCard';
import type { Club } from '@/app/clubs/_lib/clubs';

/** 탐색 카드 미리보기 — 스크린리더는 입력칸으로 내용을 알므로 카드는 숨기고 설명 라벨만 둔다(스펙 §8-1). */
export function RegistrationPreviewCard({ club }: { club: Club }) {
  return (
    <div className="flex flex-col gap-2">
      <p className="flex items-center gap-1.5 text-[13px] font-semibold text-charcoal-2">
        <span aria-hidden="true" className="size-1.5 shrink-0 rounded-full bg-sage" />
        승인되면 동아리 목록에 이렇게 보여요
      </p>
      <div aria-hidden="true">
        <ClubCard club={club} preview />
      </div>
    </div>
  );
}
