import { render } from '@testing-library/react';
import { StrictMode } from 'react';
import { afterEach, describe, expect, it } from 'vitest';

import { AdSenseUnit } from '@/app/_components/AdSenseUnit';

describe('AdSenseUnit — 수동 광고 단위', () => {
  afterEach(() => {
    delete window.adsbygoogle;
  });

  it.each([
    ['noticeDetail', '9333444310'],
    ['clubDetail', '3125013209'],
  ] as const)(
    '%s 자리는 반응형 디스플레이 단위(%s)를 그리고 광고를 한 번 요청한다',
    (placement, slot) => {
      const { container } = render(<AdSenseUnit placement={placement} />);

      const unit = container.querySelector('ins.adsbygoogle');
      expect(unit).toHaveAttribute('data-ad-client', 'ca-pub-3402309590379365');
      expect(unit).toHaveAttribute('data-ad-slot', slot);
      expect(unit).toHaveAttribute('data-ad-format', 'auto');
      expect(unit).toHaveAttribute('data-full-width-responsive', 'true');
      expect(window.adsbygoogle).toHaveLength(1);
    },
  );

  it('clubListFeed 자리는 인피드 단위다 — fluid 형식과 콘솔이 준 레이아웃 키를 싣고, 반응형 속성은 싣지 않는다', () => {
    const { container } = render(<AdSenseUnit placement="clubListFeed" />);

    const unit = container.querySelector('ins.adsbygoogle');
    expect(unit).toHaveAttribute('data-ad-client', 'ca-pub-3402309590379365');
    expect(unit).toHaveAttribute('data-ad-slot', '8346172415');
    expect(unit).toHaveAttribute('data-ad-format', 'fluid');
    expect(unit).toHaveAttribute('data-ad-layout-key', '-ht+1+6-14+1b');
    expect(unit).not.toHaveAttribute('data-full-width-responsive');
    expect(window.adsbygoogle).toHaveLength(1);
  });

  it('StrictMode 의 effect 재실행에도 요청은 한 번이다 — 같은 단위에 두 번 요청하면 로더가 오류를 던진다', () => {
    render(
      <StrictMode>
        <AdSenseUnit placement="noticeDetail" />
      </StrictMode>,
    );

    expect(window.adsbygoogle).toHaveLength(1);
  });

  it('요청이 던져도(차단기가 바꿔 놓은 객체) 화면은 그대로다', () => {
    const blockedQueue: unknown[] = [];
    blockedQueue.push = () => {
      throw new Error('blocked');
    };
    window.adsbygoogle = blockedQueue;

    const { container } = render(<AdSenseUnit placement="noticeDetail" />);

    expect(container.querySelector('ins.adsbygoogle')).not.toBeNull();
  });
});
