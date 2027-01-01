import { z } from 'zod';

import { parseKstInstant } from '@duing/hooks/datetime';
import type { CreateTaxiPotPayload } from '@duing/types';

export const OPEN_CHAT_URL_PREFIX = 'https://open.kakao.com/';
export const MAX_FARE = 1_000_000;
export const RIDE_WINDOW_MS = 7 * 24 * 60 * 60 * 1000;

/** 카카오 오픈채팅 주소일 때만 링크로 연다 — 그 밖의 값은 null. */
export function openChatHref(url: string | null): string | null {
  return url !== null && url.startsWith(OPEN_CHAT_URL_PREFIX) ? url : null;
}

const fareAmount = (value: string): number => Number(value.replace(/,/g, ''));
const rideInstant = (value: string): number => parseKstInstant(value).getTime();

// 서버 검증(글자 수·주소·7일)의 미러. departAt 은 datetime-local 값을 KST 벽시계로 읽는다 — 기기 시간대를 쓰지 않는다.
const directionSchema = z.enum(['TO_SCHOOL', 'TO_HOME'], { message: '방향을 골라 주세요.' });

export const taxiPotFormSchema = z.object({
  direction: directionSchema,
  origin: z.string().trim().min(1, '출발지를 입력해 주세요.').max(60, '60자까지 쓸 수 있어요.'),
  destination: z.string().trim().min(1, '도착지를 입력해 주세요.').max(60, '60자까지 쓸 수 있어요.'),
  departAt: z
    .string()
    .min(1, '탄 일시를 골라 주세요.')
    .refine((value) => rideInstant(value) <= Date.now(), '이미 탄 시각을 골라 주세요.')
    .refine((value) => rideInstant(value) >= Date.now() - RIDE_WINDOW_MS, '최근 7일 안에 탄 것만 올릴 수 있어요.'),
  fare: z
    .string()
    .trim()
    .regex(/^(\d+|\d{1,3}(,\d{3})+)$/, '교통비를 숫자로 입력해 주세요.')
    .refine((value) => fareAmount(value) >= 1 && fareAmount(value) <= MAX_FARE, '1원부터 1,000,000원까지 입력할 수 있어요.'),
  openChatUrl: z
    .string()
    .trim()
    .max(200, '200자까지 쓸 수 있어요.')
    .refine(
      (value) => openChatHref(value) !== null,
      `${OPEN_CHAT_URL_PREFIX} 로 시작하는 링크를 붙여 넣어 주세요.`,
    ),
  note: z.string().trim().max(200, '200자까지 쓸 수 있어요.'),
});
export type TaxiPotFormValues = z.infer<typeof taxiPotFormSchema>;

/** 입력한 벽시계 문자열을 그대로 보낸다 — Date 로 바꾸면 기기 시간대만큼 어긋난다(/TIMEZONE.md). */
export function toCreateTaxiPotPayload(values: TaxiPotFormValues): CreateTaxiPotPayload {
  return {
    ...values,
    fare: fareAmount(values.fare),
    departAt: values.departAt.length === 16 ? `${values.departAt}:00` : values.departAt,
    note: values.note === '' ? null : values.note,
  };
}

const studentIdSchema = z.string().trim().regex(/^\d{8}$/, '학번 8자리를 숫자로 입력해 주세요.');

const photoSchema = (label: string) =>
  // abort 가 기본값(true)이면 이 칸이 비었을 때 아래 현장 사진 검사가 건너뛰어진다.
  z.custom<Blob>((value) => value instanceof Blob, { message: `${label} 사진을 골라 주세요.`, abort: false });

export const verificationFormSchema = z
  .object({
    name: z.string().trim().min(1, '이름을 입력해 주세요.').max(30, '30자까지 쓸 수 있어요.'),
    studentId: studentIdSchema,
    direction: directionSchema,
    transport: z.enum(['TAXI', 'TRAIN', 'BUS'], { message: '무엇을 탔는지 골라 주세요.' }),
    studentCardPhoto: photoSchema('학생증'),
    receiptPhoto: photoSchema('영수증'),
    venuePhoto: photoSchema('총회 현장').optional(),
    consent: z.boolean().refine((agreed) => agreed, '동의해야 신청할 수 있어요.'),
  })
  // 다른 칸이 비어 있어도 현장 사진 오류를 함께 보여 준다.
  .refine((values) => values.direction !== 'TO_SCHOOL' || values.venuePhoto !== undefined, {
    path: ['venuePhoto'],
    message: '총회 현장 사진을 골라 주세요.',
    when: () => true,
  });

export type VerificationFormValues = z.infer<typeof verificationFormSchema>;

export const sponsorFormSchema = z.object({
  name: z.string().trim().min(1, '이름을 입력해 주세요.').max(30, '30자까지 쓸 수 있어요.'),
  contact: z.string().regex(/^010-\d{4}-\d{4}$/, '휴대전화 번호 11자리를 입력해 주세요.'),
  consent: z.boolean().refine((agreed) => agreed, '동의해야 후원할 수 있어요.'),
});
export type SponsorFormValues = z.infer<typeof sponsorFormSchema>;

/** 소문자·공백·붙임표 없이 옮겨 적은 코드도 받아 `XXXX-XXXX-XXXX` 로 맞춘다. */
export function normalizeRecoveryCode(value: string): string {
  const characters = value.toUpperCase().replace(/[^A-Z0-9]/g, '');
  return characters.match(/.{1,4}/g)?.join('-') ?? '';
}

export const recoverFormSchema = z.object({
  studentId: studentIdSchema,
  recoveryCode: z
    .string()
    .refine((value) => normalizeRecoveryCode(value).length === 14, '복구 코드 12자리를 입력해 주세요.'),
});
export type RecoverFormValues = z.infer<typeof recoverFormSchema>;
