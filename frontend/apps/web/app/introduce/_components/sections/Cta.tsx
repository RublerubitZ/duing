import Link from 'next/link';
import { toRoute } from '@/app/_lib/route';
import { ArrowRight } from '@/components/duing/Icon';
import { SparkleFull } from '@/components/duing/Sparkle';
import { Reveal } from '../motion/Reveal';

export function Cta() {
  return (
    <section className="px-4 py-20 sm:px-6 md:px-10 md:py-28">
      <Reveal scale={0.96} y={28} className="mx-auto max-w-[960px]">
        <div className="relative overflow-hidden rounded-xl bg-sage-mist px-7 py-14 text-center md:px-14 md:py-20">
          <SparkleFull size={44} className="absolute left-8 top-8 opacity-60" aria-hidden />
          <SparkleFull size={26} className="absolute bottom-8 right-10 opacity-40" aria-hidden />
          <h2 className="mb-4" style={{ fontSize: 'clamp(30px, 4.2vw, 48px)' }}>
            동아리 운영을
            <br />더 쉽고 체계적으로
          </h2>
          <p className="mx-auto mb-9 max-w-[440px] text-[16px] text-charcoal-2">
            휴대폰 인증으로 30초면 시작할 수 있어요. 지금 두잉에서 우리 동아리를 만나보세요.
          </p>
          <div className="flex flex-wrap justify-center gap-3">
            <Link href={toRoute('/signup')} className="btn btn-primary btn-big rounded-full">
              지금 시작하기
              <ArrowRight size={16} aria-hidden />
            </Link>
            <Link href={toRoute('/clubs')} className="btn btn-secondary btn-big rounded-full">
              동아리 둘러보기
            </Link>
          </div>
          {/* 운영 쪽 제목과 맥락이 맞는 보조 동선 — 버튼보다 약하게 텍스트 링크로 둔다(스펙 §8-2). */}
          <Link
            href={toRoute('/me/club-registration')}
            className="mt-5 inline-flex min-h-11 items-center text-[14px] font-semibold text-ink underline underline-offset-2"
          >
            우리 동아리 등록 신청
          </Link>
        </div>
      </Reveal>
    </section>
  );
}
