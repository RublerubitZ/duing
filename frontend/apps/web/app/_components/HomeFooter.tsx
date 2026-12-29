import Link from 'next/link';
import { DUING_CONTACT_EMAIL, DUING_KAKAO_CHAT_URL } from '@/app/_constants/duingContact';
import { cn } from '@/app/_lib/cn';
import { toRoute } from '@/app/_lib/route';
import { BrandMark } from '@/components/duing/BrandMark';

const linkClass = 'hover:text-ink';
/** 모바일 푸터 링크 — 누르는 높이 44px. */
const mobileLinkClass = 'flex min-h-11 items-center hover:text-ink';

/**
 * 이용 가이드 첫 글("두잉 처음 시작하기") — '이용 가이드' 태그 소식(23~27) 중 첫 편이다.
 * 그 소식을 지우거나 첫 글이 바뀌면 이 주소도 바꾼다(지우면 링크가 "볼 수 없음" 셸로 간다).
 * 운영 DB 기준 id 다 — 개발 DB 를 보는 환경(로컬)에서는 다른 글이거나 없는 글일 수 있다.
 */
const GUIDE_START_HREF = '/notices/23';

export function HomeFooter() {
  return (
    <>
      {/* 모바일 간소 푸터 — 로고·태그라인 + 약관·문의·카피라이트 (데스크탑은 아래 풀 푸터) */}
      <footer className="bg-cream-2 px-4 py-8 md:hidden">
        <div className="max-w-layout mx-auto">
          <BrandMark size={26} />
          <p className="mt-3 text-[13px] leading-relaxed text-charcoal-2">
            탐색부터 운영까지, 두잉 하나로.
          </p>
          <div className="mt-5 pt-4 text-[12px] leading-relaxed text-charcoal-3">
            {/* 두 칸 — 링크마다 44px 를 주면서 푸터 높이는 한 줄씩 쌓던 때와 비슷하게 둔다. */}
            <div className="grid grid-cols-2 gap-x-3">
              <Link href="/introduce" className={mobileLinkClass}>
                서비스 소개
              </Link>
              <Link href={GUIDE_START_HREF} className={mobileLinkClass}>
                이용 가이드
              </Link>
              <Link href="/terms" className={mobileLinkClass}>
                이용약관 및 개인정보 처리방침
              </Link>
              <Link href="/faq" className={mobileLinkClass}>
                자주 묻는 질문
              </Link>
              <Link href="/me/inquiries/new" className={mobileLinkClass}>
                1:1 문의
              </Link>
              <a
                href={DUING_KAKAO_CHAT_URL}
                target="_blank"
                rel="noopener noreferrer"
                className={mobileLinkClass}
              >
                두잉팀 카카오 문의
              </a>
            </div>
            <div className="flex items-center gap-1">
              <span className="shrink-0">문의사항 :</span>{' '}
              <a
                href={`mailto:${DUING_CONTACT_EMAIL}`}
                className={cn(mobileLinkClass, 'min-w-0 [overflow-wrap:anywhere]')}
              >
                {DUING_CONTACT_EMAIL}
              </a>
            </div>
            <div className="mt-3 text-charcoal-3/80">© DUING · All Rights Reserved</div>
            {/* 토스페이스 라이선스가 요구하는 출처 표시 — 카테고리 픽토그램에 쓰인다. */}
            <div className="mt-1 text-charcoal-3/70">
              이 페이지에는 토스팀에서 제공한 토스페이스가 적용되어 있습니다.
            </div>
          </div>
        </div>
      </footer>

      {/* 데스크탑 풀 푸터 */}
      <footer className="hidden mt-10 bg-cream-2 py-14 md:block">
      <div className="max-w-layout mx-auto grid gap-10 px-4 sm:px-6 md:grid-cols-2 md:px-10 lg:grid-cols-[1.4fr_1fr_1fr_1fr]">
        <div>
          {/* 시안 푸터 로고 120×43(1920 캔버스) → 콘텐츠 폭 1200 기준 ×0.815 ≈ 35px. */}
          <BrandMark size={35} />
          <p className="mt-4 max-w-xs text-sm leading-relaxed text-charcoal-2">
            탐색부터 운영까지, 두잉 하나로.
          </p>
        </div>

        {/* 상단바·하단 탭(동아리·시설·일정·소식)과 같은 목록에 서비스 소개·이용 가이드를 더한다 — 홈은 로고가 맡는다. */}
        <FooterColumn title="서비스">
          <li>
            <Link href="/clubs" className={linkClass}>
              동아리 탐색
            </Link>
          </li>
          <li>
            <Link href="/facilities" className={linkClass}>
              시설
            </Link>
          </li>
          <li>
            <Link href="/calendar" className={linkClass}>
              일정
            </Link>
          </li>
          <li>
            <Link href="/notices" className={linkClass}>
              소식
            </Link>
          </li>
          <li>
            <Link href="/introduce" className={linkClass}>
              서비스 소개
            </Link>
          </li>
          <li>
            <Link href={GUIDE_START_HREF} className={linkClass}>
              이용 가이드
            </Link>
          </li>
        </FooterColumn>

        <div>
          <div className="text-xs font-bold tracking-wide06 text-ink-deep">운영자</div>
          <ul className="mt-4 flex flex-col gap-2.5 text-sm text-charcoal-2">
            <li>
              <Link href="/manage" className={linkClass}>
                운영진 콘솔
              </Link>
            </li>
          </ul>

          {/* 동아리 신청 — 학생이 두잉에서 등록을 신청하고 총동연이 심사한다(비로그인은 미들웨어가 로그인 뒤 돌려보낸다). 문의 컬럼의 2단 구조와 같은 모양. */}
          <div className="mt-6 text-xs font-bold tracking-wide06 text-ink-deep">동아리 신청</div>
          <ul className="mt-4 flex flex-col gap-2.5 text-sm text-charcoal-2">
            <li>
              <Link href={toRoute('/me/club-registration')} className={linkClass}>
                우리 동아리도 신청하고 싶어요
              </Link>
            </li>
          </ul>
        </div>

        <div>
          {/* 두잉팀(서비스 운영)과 총동연(FAQ·1:1 문의) 은 수신 주체가 다르므로 라벨로 명확히 구분한다.
              카카오 링크는 기존 '운영자' 컬럼에 있던 것을 이 섹션으로 이전(중복 노출 방지). */}
          <div className="text-xs font-bold tracking-wide06 text-ink-deep">두잉 서비스 문의</div>
          <ul className="mt-4 flex flex-col gap-2.5 text-sm text-charcoal-2">
            <li>
              <a
                href={DUING_KAKAO_CHAT_URL}
                target="_blank"
                rel="noopener noreferrer"
                className={linkClass}
              >
                두잉팀 카카오 문의
              </a>
            </li>
            <li>
              <a href={`mailto:${DUING_CONTACT_EMAIL}`} className={linkClass}>
                {DUING_CONTACT_EMAIL}
              </a>
            </li>
          </ul>

          <div className="mt-6 text-xs font-bold tracking-wide06 text-ink-deep">총동연 문의</div>
          <ul className="mt-4 flex flex-col gap-2.5 text-sm text-charcoal-2">
            <li>
              <Link href="/faq" className={linkClass}>
                자주 묻는 질문
              </Link>
            </li>
            <li>
              <Link href="/me/inquiries/new" className={linkClass}>
                1:1 문의
              </Link>
            </li>
          </ul>
        </div>
      </div>
      <div className="max-w-layout mx-auto mt-12 flex flex-wrap items-center justify-between gap-3 px-4 pt-6 text-xs text-charcoal-3 sm:px-6 md:px-10">
        <div>
          <div>© DUING · All Rights Reserved</div>
          {/* 토스페이스 라이선스가 요구하는 출처 표시 — 카테고리 픽토그램에 쓰인다. */}
          <div className="mt-1">이 페이지에는 토스팀에서 제공한 토스페이스가 적용되어 있습니다.</div>
        </div>
        <div className="flex gap-5">
          <Link href="/terms#terms" className={linkClass}>
            이용약관
          </Link>
          <Link href="/terms#privacy" className={linkClass}>
            개인정보 처리방침
          </Link>
        </div>
      </div>
      </footer>
    </>
  );
}

function FooterColumn({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div>
      <div className="text-xs font-bold tracking-wide06 text-ink-deep">{title}</div>
      <ul className="mt-4 flex flex-col gap-2.5 text-sm text-charcoal-2">{children}</ul>
    </div>
  );
}
