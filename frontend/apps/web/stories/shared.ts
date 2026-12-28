import { todayKstDateString } from '@duing/hooks/datetime';

// 폭에 따라 모양이 달라지는 스토리에 쓴다 — 스토리의 globals 로 넘기면 그 폭으로 고정된다.
export const mobile = { viewport: { value: 'mobile390', isRotated: false } };
export const tablet = { viewport: { value: 'tablet768', isRotated: false } };
export const desktop = { viewport: { value: 'desktop1280', isRotated: false } };

// args 를 쓰지 않는 스토리의 parameters — 조작해도 바뀌지 않는 Controls 를 숨긴다.
export const noControls = { controls: { disable: true } };

// D-day 처럼 오늘을 기준으로 그리는 날짜 — 박아 두면 시간이 지나 마감으로 바뀐다.
export const daysFromToday = (days: number) => todayKstDateString(new Date(Date.now() + days * 86_400_000));
