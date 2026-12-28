import { CopyButton } from '@/app/_components/CopyButton';
import { cn } from '@/app/_lib/cn';
import { openChatHref } from '../_lib/assemblyForms';

/** 매칭된 두 사람의 오픈채팅 버튼 — 새 창은 누를 때만 연다. 카카오 오픈채팅 주소가 아니면 그리지 않는다. */
export function OpenChatLink({ url, isMatched }: { url: string | null; isMatched: boolean }) {
  const chatHref = openChatHref(url);
  if (chatHref === null) return null;
  return (
    // ph-no-capture — 채팅방 주소가 클릭 자동 수집(href)에 실리지 않게 한다.
    <div className="ph-no-capture">
      <a
        href={chatHref}
        target="_blank"
        rel="noopener noreferrer"
        className={cn('btn w-full', isMatched ? 'btn-primary btn-big' : 'btn-secondary min-h-11')}
      >
        {isMatched ? '카카오톡 오픈채팅 열기' : '내가 올린 링크 확인'}
      </a>
      {/* 새 창을 막는 앱 안 브라우저에서도 채팅방에 들어갈 수 있게 주소를 복사할 길을 둔다. */}
      {isMatched && (
        <div className="mt-2 flex items-center justify-between gap-3 text-[13px] text-charcoal-2">
          <span className="min-w-0">
            버튼이 열리지 않으면 주소를 복사해 주세요.
            <span className="block select-all break-all text-charcoal-3">{chatHref}</span>
          </span>
          <span className="shrink-0 whitespace-nowrap">
            <CopyButton label="주소 복사" value={chatHref} />
          </span>
        </div>
      )}
    </div>
  );
}
