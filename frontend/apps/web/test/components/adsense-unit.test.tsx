import { render } from '@testing-library/react';
import { StrictMode } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';

// 슬롯 ID 는 모듈을 읽는 시점의 환경변수로 굳는다(NEXT_PUBLIC_* 빌드 치환과 같다) — 케이스마다 모듈을 새로 읽는다.
async function loadAdSenseUnit(slots: { noticeDetail?: string; clubDetail?: string }) {
  vi.resetModules();
  vi.stubEnv('NEXT_PUBLIC_ADSENSE_SLOT_NOTICE_DETAIL', slots.noticeDetail ?? '');
  vi.stubEnv('NEXT_PUBLIC_ADSENSE_SLOT_CLUB_DETAIL', slots.clubDetail ?? '');
  return (await import('@/app/_components/AdSenseUnit')).AdSenseUnit;
}

describe('AdSenseUnit — 수동 광고 단위', () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    delete window.adsbygoogle;
  });

  it('슬롯 ID 가 있으면 그 자리의 단위를 그리고 광고를 한 번 요청한다', async () => {
    const AdSenseUnit = await loadAdSenseUnit({
      noticeDetail: '1111111111',
      clubDetail: '2222222222',
    });

    const { container } = render(<AdSenseUnit placement="clubDetail" className="mt-10" />);

    const unit = container.querySelector('ins.adsbygoogle');
    expect(unit).toHaveAttribute('data-ad-client', 'ca-pub-3402309590379365');
    expect(unit).toHaveAttribute('data-ad-slot', '2222222222');
    expect(container.firstElementChild).toHaveClass('mt-10');
    expect(window.adsbygoogle).toHaveLength(1);
  });

  it('StrictMode 의 effect 재실행에도 요청은 한 번이다 — 같은 단위에 두 번 요청하면 로더가 오류를 던진다', async () => {
    const AdSenseUnit = await loadAdSenseUnit({ noticeDetail: '1111111111' });

    render(
      <StrictMode>
        <AdSenseUnit placement="noticeDetail" />
      </StrictMode>,
    );

    expect(window.adsbygoogle).toHaveLength(1);
  });

  it('슬롯 ID 가 없으면 아무것도 그리지 않고 요청하지도 않는다', async () => {
    const AdSenseUnit = await loadAdSenseUnit({ clubDetail: '2222222222' });

    const { container } = render(<AdSenseUnit placement="noticeDetail" />);

    expect(container).toBeEmptyDOMElement();
    expect(window.adsbygoogle).toBeUndefined();
  });

  it('요청이 던져도(차단기가 바꿔 놓은 객체) 화면은 그대로다', async () => {
    const AdSenseUnit = await loadAdSenseUnit({ noticeDetail: '1111111111' });
    const blockedQueue: unknown[] = [];
    blockedQueue.push = () => {
      throw new Error('blocked');
    };
    window.adsbygoogle = blockedQueue;

    const { container } = render(<AdSenseUnit placement="noticeDetail" />);

    expect(container.querySelector('ins.adsbygoogle')).not.toBeNull();
  });
});
