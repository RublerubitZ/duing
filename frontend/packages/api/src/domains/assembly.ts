import type { KyInstance, ResponsePromise } from 'ky';
import type {
  AssemblyPublic,
  AssemblyRideDirection,
  AssemblySponsorIntent,
  AssemblyTransport,
  AssemblyVerification,
  CreateTaxiPotPayload,
  MyTaxiPot,
  RecoverAssemblyVerificationPayload,
  SponsorTaxiPotPayload,
  SubmitAssemblyVerificationResult,
  TaxiPot,
  TaxiPotSort,
} from '@duing/types';
import { REQUEST_TIMEOUT_MS } from '../http';

/** 사진(Blob)이 있어 DOM 타입이 없는 @duing/types 대신 여기 둔다. */
export type SubmitAssemblyVerificationPayload = {
  name: string;
  studentId: string;
  direction: AssemblyRideDirection;
  transport: AssemblyTransport;
  studentCardPhoto: Blob;
  receiptPhoto: Blob;
  /** 집으로 간 길이면 null. */
  venuePhoto: Blob | null;
};

/**
 * 학생총회 공개 API(비로그인). 재학생 인증은 HttpOnly 쿠키라 클라이언트가 값을 다루지 않는다 —
 * http 인스턴스의 credentials: include 로 실린다. 미인증은 401 이 아니라 403 이라 세션 갱신 흐름을 타지 않는다.
 */
export type AssemblyApi = {
  get(): Promise<AssemblyPublic>;
  verification: {
    /** 이 브라우저가 신청한 인증 — 방향마다 최대 하나. */
    me(): Promise<AssemblyVerification[]>;
    /** 사진을 함께 올리는 multipart 신청. 사진은 한 장에 512KB 이하 이미지. */
    submit(payload: SubmitAssemblyVerificationPayload): Promise<SubmitAssemblyVerificationResult>;
    recover(payload: RecoverAssemblyVerificationPayload): Promise<AssemblyVerification>;
    remove(direction: AssemblyRideDirection): Promise<void>;
  };
  taxiPots: {
    list(sort: TaxiPotSort): Promise<TaxiPot[]>;
    /** 이 브라우저의 재학생이 올린 진행 중 택시팟 — 방향마다 최대 하나. */
    mine(): Promise<MyTaxiPot[]>;
    create(payload: CreateTaxiPotPayload): Promise<number>;
    /** 올린 재학생의 취소 — 매칭된 뒤에는 409. */
    cancel(taxiPotId: number): Promise<void>;
    /** 졸업생의 후원(인증 불필요). 동의한 뒤에만 부른다 — 성공하면 후원 쿠키가 심긴다. */
    sponsor(taxiPotId: number, payload: SponsorTaxiPotPayload): Promise<MyTaxiPot>;
    /** 이 브라우저의 졸업생이 후원 중인 택시팟 — 최근 후원이 먼저. */
    sponsored(): Promise<MyTaxiPot[]>;
    /** 후원 취소 — 글은 다시 모집 중이 된다. */
    cancelSponsorship(taxiPotId: number): Promise<void>;
  };
  /** 졸업생의 후원 의사 표시 — 이름·연락처 없이 인원만 센다. */
  sponsorIntent: {
    get(): Promise<AssemblySponsorIntent>;
    declare(): Promise<void>;
    withdraw(): Promise<void>;
  };
};

export function createAssemblyApi(deps: {
  http: KyInstance;
  jsonOk: <T>(promise: ResponsePromise) => Promise<T>;
  jsonVoid: (promise: ResponsePromise) => Promise<void>;
}): AssemblyApi {
  const { http, jsonOk, jsonVoid } = deps;
  return {
    // 후원 목록은 뒤에 더한 값이라, 서버보다 화면이 먼저 배포된 몇 분 동안은 응답에 없다.
    get: async () => {
      const assembly = await jsonOk<AssemblyPublic>(http.get('assembly'));
      return { ...assembly, donations: assembly.donations ?? [] };
    },
    verification: {
      me: () => jsonOk<AssemblyVerification[]>(http.get('assembly/verification/me')),
      submit: ({ name, studentId, direction, transport, studentCardPhoto, receiptPhoto, venuePhoto }) => {
        const body = new FormData();
        body.append('name', name);
        body.append('studentId', studentId);
        body.append('consent', 'true');
        body.append('direction', direction);
        body.append('transport', transport);
        body.append('studentCardPhoto', studentCardPhoto, 'student-card.jpg');
        body.append('receiptPhoto', receiptPhoto, 'receipt.jpg');
        if (venuePhoto) body.append('venuePhoto', venuePhoto, 'venue.jpg');
        return jsonOk<SubmitAssemblyVerificationResult>(
          http.post('assembly/verification', { body, timeout: REQUEST_TIMEOUT_MS.upload }),
        );
      },
      recover: (payload) =>
        jsonOk<AssemblyVerification>(http.post('assembly/verification/recover', { json: payload })),
      remove: (direction) =>
        jsonVoid(http.delete('assembly/verification/me', { searchParams: { direction } })),
    },
    taxiPots: {
      list: (sort) => jsonOk<TaxiPot[]>(http.get('assembly/taxi-pots', { searchParams: { sort } })),
      mine: () => jsonOk<MyTaxiPot[]>(http.get('assembly/taxi-pots/mine')),
      create: (payload) => jsonOk<number>(http.post('assembly/taxi-pots', { json: payload })),
      cancel: (taxiPotId) =>
        jsonVoid(http.delete(`assembly/taxi-pots/${taxiPotId}/participation`)),
      sponsor: (taxiPotId, payload) =>
        jsonOk<MyTaxiPot>(
          http.post(`assembly/taxi-pots/${taxiPotId}/sponsor`, { json: { ...payload, consent: true } }),
        ),
      sponsored: () => jsonOk<MyTaxiPot[]>(http.get('assembly/taxi-pots/sponsored')),
      cancelSponsorship: (taxiPotId) =>
        jsonVoid(http.delete(`assembly/taxi-pots/${taxiPotId}/sponsorship`)),
    },
    sponsorIntent: {
      get: () => jsonOk<AssemblySponsorIntent>(http.get('assembly/sponsor-intent')),
      declare: () => jsonVoid(http.post('assembly/sponsor-intent')),
      withdraw: () => jsonVoid(http.delete('assembly/sponsor-intent')),
    },
  };
}
