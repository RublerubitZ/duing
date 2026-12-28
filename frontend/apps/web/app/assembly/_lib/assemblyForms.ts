import { z } from 'zod';

import { parseKstInstant } from '@duing/hooks/datetime';
import type { CreateTaxiPotPayload } from '@duing/types';

export const OPEN_CHAT_URL_PREFIX = 'https://open.kakao.com/';
export const DEPARTURE_WINDOW_MS = 48 * 60 * 60 * 1000;

/** 카카오 오픈채팅 주소일 때만 링크로 연다 — 그 밖의 값은 null. */
export function openChatHref(url: string | null): string | null {
  return url !== null && url.startsWith(OPEN_CHAT_URL_PREFIX) ? url : null;
}

const departureInstant = (value: string): number => parseKstInstant(value).getTime();

// 서버 검증(글자 수·주소·48시간)의 미러. departAt 은 datetime-local 값을 KST 벽시계로 읽는다 — 기기 시간대를 쓰지 않는다.
export const taxiPotFormSchema = z.object({
  origin: z.string().trim().min(1, '출발지를 입력해 주세요.').max(60, '60자까지 쓸 수 있어요.'),
  destination: z.string().trim().min(1, '도착지를 입력해 주세요.').max(60, '60자까지 쓸 수 있어요.'),
  departAt: z
    .string()
    .min(1, '출발 일시를 골라 주세요.')
    .refine((value) => departureInstant(value) > Date.now(), '지금 이후 시간을 골라 주세요.')
    .refine(
      (value) => departureInstant(value) <= Date.now() + DEPARTURE_WINDOW_MS,
      '48시간 안에 출발하는 택시팟만 올릴 수 있어요.',
    ),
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
    departAt: values.departAt.length === 16 ? `${values.departAt}:00` : values.departAt,
    note: values.note === '' ? null : values.note,
  };
}

const studentIdSchema = z.string().trim().regex(/^\d{8}$/, '학번 8자리를 숫자로 입력해 주세요.');

export const verificationFormSchema = z.object({
  name: z.string().trim().min(1, '이름을 입력해 주세요.').max(30, '30자까지 쓸 수 있어요.'),
  studentId: studentIdSchema,
  photo: z.custom<Blob>((value) => value instanceof Blob, '학생증 사진을 골라 주세요.'),
  consent: z.boolean().refine((agreed) => agreed, '동의해야 신청할 수 있어요.'),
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
