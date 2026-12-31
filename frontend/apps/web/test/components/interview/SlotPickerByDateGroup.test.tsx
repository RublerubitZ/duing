import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { SlotPickerByDateGroup } from '@/components/interview/SlotPickerByDateGroup';

// 픽커가 요구하는 최소 구조(slotId/startTime/endTime) + 여분 필드(capacity) 수용 검증.
// 구 openapi 타입(ApplicantInterviewSlotResponse)은 백엔드 레거시 면접 제거로 사라져 로컬 타입으로 대체.
type TestSlot = { slotId: number; startTime: string; endTime: string; capacity: number };

const SLOTS: TestSlot[] = [
  { slotId: 1, startTime: '2026-06-18T18:00:00', endTime: '2026-06-18T18:30:00', capacity: 2 },
  { slotId: 2, startTime: '2026-06-18T18:30:00', endTime: '2026-06-18T19:00:00', capacity: 2 },
  { slotId: 3, startTime: '2026-06-19T10:00:00', endTime: '2026-06-19T10:30:00', capacity: 2 },
];

describe('SlotPickerByDateGroup', () => {
  it('날짜별로 그룹이 나뉘어 렌더된다', () => {
    render(
      <SlotPickerByDateGroup slots={SLOTS} selectedSlotIds={[]} onChange={() => {}} />,
    );
    // 18일 그룹: 슬롯 2개, 19일 그룹: 슬롯 1개
    const groupJun18 = screen.getByRole('group', { name: /6월 18일.*슬롯/ });
    expect(groupJun18.querySelectorAll('button[aria-pressed]')).toHaveLength(2);
    const groupJun19 = screen.getByRole('group', { name: /6월 19일.*슬롯/ });
    expect(groupJun19.querySelectorAll('button[aria-pressed]')).toHaveLength(1);
  });

  it('chip 클릭 시 onChange 가 토글된 배열로 호출된다', async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    render(
      <SlotPickerByDateGroup
        slots={SLOTS}
        selectedSlotIds={[1]}
        onChange={onChange}
      />,
    );
    // 이미 선택된 1 을 해제
    const pressedChip = screen.getByRole('button', { pressed: true });
    await user.click(pressedChip);
    expect(onChange).toHaveBeenLastCalledWith([]);
    onChange.mockClear();
    // 미선택 chip 들 중 첫 번째(slot 2) 를 선택
    const [firstUnpressed] = screen.getAllByRole('button', { pressed: false });
    if (!firstUnpressed) throw new Error('expected at least one unpressed chip');
    await user.click(firstUnpressed);
    expect(onChange).toHaveBeenLastCalledWith([1, 2]);
  });

  it('disabled=true 시 onChange 가 호출되지 않는다', async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    render(
      <SlotPickerByDateGroup
        slots={SLOTS}
        selectedSlotIds={[]}
        onChange={onChange}
        disabled
      />,
    );
    const [chip] = screen.getAllByRole('button', { pressed: false });
    if (!chip) throw new Error('expected at least one chip');
    await user.click(chip);
    expect(onChange).not.toHaveBeenCalled();
  });

  it('minSelected=1 이고 0개 선택일 때 안내 문구가 보인다', () => {
    render(
      <SlotPickerByDateGroup
        slots={SLOTS}
        selectedSlotIds={[]}
        onChange={() => {}}
        minSelected={1}
      />,
    );
    expect(screen.getByRole('status')).toHaveTextContent(/최소 1개 이상/);
  });

  it('minSelected 충족 시 "N개 선택됨" 으로 변한다', () => {
    render(
      <SlotPickerByDateGroup
        slots={SLOTS}
        selectedSlotIds={[1]}
        onChange={() => {}}
        minSelected={1}
      />,
    );
    expect(screen.getByRole('status')).toHaveTextContent('1개 선택됨');
  });
});

describe('SlotPickerByDateGroup — 모바일', () => {
  const chipTexts = (name: RegExp) =>
    [...screen.getByRole('group', { name }).querySelectorAll('button[aria-pressed]')].map((chip) => chip.textContent);

  function renderMobile(slots: TestSlot[], selectedSlotIds: number[]) {
    const onChange = vi.fn();
    render(<SlotPickerByDateGroup isMobile slots={slots} selectedSlotIds={selectedSlotIds} onChange={onChange} />);
    return onChange;
  }

  it('버튼에는 시작 시각만 적고 읽기 이름은 시작~끝이다', () => {
    renderMobile(SLOTS, []);
    expect(chipTexts(/6월 18일/)).toEqual(['18:00', '18:30']);
    expect(screen.getByRole('button', { name: '18:00 ~ 18:30' })).toBeInTheDocument();
  });

  it.each<[string, TestSlot]>([
    ['길이가 섞이면', { slotId: 4, startTime: '2026-06-19T11:00:00', endTime: '2026-06-19T12:00:00', capacity: 1 }],
    ['시작이 같은 시간이 둘이면', { slotId: 4, startTime: '2026-06-19T10:00:00', endTime: '2026-06-19T10:30:00', capacity: 1 }],
  ])('%s 버튼에 시작~끝을 적는다', (_case, extraSlot) => {
    renderMobile([...SLOTS, extraSlot], []);
    expect(chipTexts(/6월 18일/)).toEqual(['18:00 ~ 18:30', '18:30 ~ 19:00']);
  });

  it('"이 날 모두"는 그 날의 시간을 모두 더하고 다른 날 선택은 그대로 둔다', async () => {
    const user = userEvent.setup();
    const onChange = renderMobile(SLOTS, [3]);
    await user.click(screen.getByRole('button', { name: '6월 18일 (목) 이 날 모두' }));
    expect(onChange).toHaveBeenLastCalledWith([3, 1, 2]);
  });

  it('일부만 고른 날도 "이 날 모두"이고, 빠진 시간만 더한다', async () => {
    const user = userEvent.setup();
    const onChange = renderMobile(SLOTS, [2]);
    await user.click(screen.getByRole('button', { name: '6월 18일 (목) 이 날 모두' }));
    expect(onChange).toHaveBeenLastCalledWith([2, 1]);
  });

  it('다 고른 날은 "모두 해제"로 그 날만 비운다', async () => {
    const user = userEvent.setup();
    const onChange = renderMobile(SLOTS, [1, 2, 3]);
    await user.click(screen.getByRole('button', { name: '6월 18일 (목) 모두 해제' }));
    expect(onChange).toHaveBeenLastCalledWith([3]);
  });

  it('PC 에는 날짜 전체 버튼이 없고 버튼 글은 시작~끝 그대로다', () => {
    render(<SlotPickerByDateGroup slots={SLOTS} selectedSlotIds={[]} onChange={() => {}} />);
    expect(screen.queryByRole('button', { name: /이 날 모두/ })).not.toBeInTheDocument();
    expect(chipTexts(/6월 18일/)).toEqual(['18:00 ~ 18:30', '18:30 ~ 19:00']);
  });
});
