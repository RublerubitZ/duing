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
  ] as const)('%s 자리는 그 자리의 단위(%s)를 그리고 광고를 한 번 요청한다', (placement, slot) => {
    const { container } = render(<AdSenseUnit placement={placement} />);

    const unit = container.querySelector('ins.adsbygoogle');
    expect(unit).toHaveAttribute('data-ad-client', 'ca-pub-3402309590379365');
    expect(unit).toHaveAttribute('data-ad-slot', slot);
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
