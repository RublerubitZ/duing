import { useState } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';

import { MultiDaySlotForm } from '@/components/interview/MultiDaySlotForm';
import { SeatCheck } from '@/components/interview/SeatCheck';
import { EMPTY_MULTI_DAY_SLOT_INPUT } from '@/components/interview/_utils/slotPlan';

// 2026-12-29 는 화요일
beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-29T12:00:00+09:00') });
});
afterEach(() => {
  vi.useRealTimers();
});

function Harness({ deadline }: { deadline: string | null }) {
  const [value, setValue] = useState(EMPTY_MULTI_DAY_SLOT_INPUT);
  return (
    <>
      <MultiDaySlotForm
        formId="slot-form"
        value={value}
        onChange={setValue}
        availabilityDeadline={deadline}
        skippedCount={0}
        errorMessage={null}
        onSubmit={() => {}}
      />
      <output>{value.dates.join(',')}</output>
    </>
  );
}
const dayNames = () =>
  screen
    .getAllByRole('button')
    .map((button) => button.getAttribute('aria-label') ?? '')
    .filter((name) => name.includes('일 ('));
const day = (name: string) => screen.getByRole('button', { name });
const press = (name: string) => fireEvent.click(screen.getByRole('button', { name }));

describe('MultiDaySlotForm — 처음 보이는 주', () => {
  it('응답 마감 다음 날이 든 주를 월요일부터 보인다', () => {
    // 1월 3일은 일요일 — 다음 날(월)은 그다음 주다.
    render(<Harness deadline="2027-01-03T18:00:00" />);
    expect(dayNames()).toEqual([
      '1월 4일 (월)', '1월 5일 (화)', '1월 6일 (수)', '1월 7일 (목)', '1월 8일 (금)', '1월 9일 (토)', '1월 10일 (일)',
    ]);
    expect(screen.getByText('1월')).toBeInTheDocument();
  });

  it('마감이 없으면 내일이 든 주를 보이고, 두 달이 섞이면 두 달 이름을 적는다', () => {
    render(<Harness deadline={null} />);
    expect(dayNames()[0]).toBe('12월 28일 (월)');
    expect(dayNames()[6]).toBe('1월 3일 (일)');
    expect(screen.getByText('12월 ~ 1월')).toBeInTheDocument();
  });

  it('마감이 이미 지났으면 지난 주 대신 내일이 든 주를 보인다', () => {
    render(<Harness deadline="2026-12-10T18:00:00" />);
    expect(dayNames()[0]).toBe('12월 28일 (월)');
  });
});

describe('MultiDaySlotForm — 날 고르기', () => {
  it('지난 날은 잠기고 오늘부터 고를 수 있다', () => {
    render(<Harness deadline={null} />);
    expect(day('12월 28일 (월)')).toBeDisabled();
    expect(day('12월 29일 (화)')).toBeEnabled();
    expect(day('1월 1일 (금)')).toBeEnabled();
  });

  it('주를 넘겨도 고른 날이 남고 며칠인지 보인다', () => {
    render(<Harness deadline={null} />);
    press('12월 31일 (목)');
    press('1월 1일 (금)');
    press('다음 주');
    expect(dayNames()[0]).toBe('1월 4일 (월)');
    press('1월 5일 (화)');
    expect(screen.getByText('3일 고름')).toBeInTheDocument();
    press('이전 주');
    expect(day('12월 31일 (목)')).toHaveAttribute('aria-pressed', 'true');
    press('12월 31일 (목)');
    expect(screen.getByText('2일 고름')).toBeInTheDocument();
    expect(document.querySelector('output')).toHaveTextContent('2027-01-01,2027-01-05');
  });

  it('모두 지난 주로는 넘어가지 않는다', () => {
    render(<Harness deadline={null} />);
    expect(screen.getByRole('button', { name: '이전 주' })).toHaveAttribute('aria-disabled', 'true');
    press('이전 주');
    expect(dayNames()[0]).toBe('12월 28일 (월)');
    press('다음 주');
    expect(screen.getByRole('button', { name: '이전 주' })).not.toHaveAttribute('aria-disabled');
  });

  it('숫자 칸은 지우는 동안 빈칸으로 남는다 — 다른 숫자가 끼어들어 13명이 되지 않게', () => {
    render(<Harness deadline={null} />);
    const capacity = screen.getByLabelText('한 번에 몇 명');
    fireEvent.change(capacity, { target: { value: '' } });
    expect(capacity).toHaveValue(null);
    fireEvent.change(capacity, { target: { value: '3' } });
    expect(capacity).toHaveValue(3);
  });
});

describe('SeatCheck — 자리와 부른 사람 비교', () => {
  it('자리가 부른 사람만큼 있으면 충분하다고 한다', () => {
    const { container } = render(<SeatCheck seats={40} memberCount={40} dayCount={3} />);
    expect(container).toHaveTextContent('자리가 충분합니다3일40자리 · 40명 부름사람마다 되는 시간이 달라 여유가 있을수록 잘 맞습니다.');
  });

  it('모자라면 몇 명이 시간을 정할 수 없는지 적는다', () => {
    const { container } = render(<SeatCheck seats={12} memberCount={40} />);
    expect(container).toHaveTextContent('자리가 모자랍니다12자리 · 40명 부름이대로 보내면 28명은 시간을 정할 수 없습니다. 날이나 시간을 늘려 주세요.');
  });

  it('모자랄 때만 보이게 하면 충분할 때 아무것도 그리지 않는다', () => {
    const { container, rerender } = render(<SeatCheck seats={40} memberCount={40} onlyWhenShort />);
    expect(container).toBeEmptyDOMElement();
    rerender(<SeatCheck seats={39} memberCount={40} onlyWhenShort />);
    expect(container).toHaveTextContent('이대로 보내면 1명은 시간을 정할 수 없습니다.');
  });
});
