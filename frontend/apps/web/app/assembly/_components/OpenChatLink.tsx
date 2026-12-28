import { cn } from '@/app/_lib/cn';
import { openChatHref } from '../_lib/assemblyForms';

/** 매칭된 두 사람의 오픈채팅 버튼 — 새 창은 누를 때만 연다. 카카오 오픈채팅 주소가 아니면 그리지 않는다. */
export function OpenChatLink({ url, isMatched }: { url: string | null; isMatched: boolean }) {
  const chatHref = openChatHref(url);
  if (chatHref === null) return null;
  return (
    // ph-no-capture — 채팅방 주소가 클릭 자동 수집(href)에 실리지 않게 한다.
    <a
      href={chatHref}
      target="_blank"
      rel="noopener noreferrer"
      className={cn('ph-no-capture btn w-full', isMatched ? 'btn-primary btn-big' : 'btn-secondary min-h-11')}
    >
      {isMatched ? '카카오톡 오픈채팅 열기' : '내가 올린 링크 확인'}
    </a>
  );
}
