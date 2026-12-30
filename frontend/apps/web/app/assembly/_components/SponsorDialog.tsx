'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { useForm } from 'react-hook-form';

import { useSponsorTaxiPotMutation } from '@duing/hooks';
import type { MyTaxiPot, TaxiPot } from '@duing/types';

import { Field } from '@/app/_components/Field';
import { formatPhone } from '@/app/_components/PhoneInput';
import { extractErrorMessage } from '@/app/_lib/extractErrorMessage';
import { ButtonSpinner } from '@/components/loading/Spinner';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog';
import { sponsorFormSchema, type SponsorFormValues } from '../_lib/assemblyForms';
import { ASSEMBLY_INPUT_CLASS, TAXI_MONEY_NOTICE } from '../_lib/assemblyUi';
import { ConsentField, type ConsentItem } from './ConsentField';
import { OpenChatLink } from './OpenChatLink';
import { TaxiPotRoute } from './TaxiPotRoute';

const CONSENT_ITEMS: ReadonlyArray<ConsentItem> = [
  { label: '수집 주체', value: '두잉 운영팀' },
  { label: '수집 항목', value: '이름, 연락처' },
  { label: '이용 목적', value: '택시팟 후원 매칭과 문제 발생 시 연락' },
  { label: '공개 범위', value: '매칭된 재학생에게는 이름만 보여요. 연락처는 보이지 않아요.' },
  {
    label: '보유 기간',
    value:
      '신청 7일 뒤 자동 삭제해요. 삭제 전에 만들어진 데이터베이스 백업에는 백업 생성 후 30일 동안 남을 수 있어요.',
  },
  { label: '거부할 권리', value: '동의하지 않아도 돼요. 택시팟 후원만 할 수 없어요.' },
];

type Props = {
  taxiPot: TaxiPot;
  /** 응답을 잃어도 후원 조회로 매칭을 알 수 있게 함께 본다. */
  sponsoredTaxiPots: MyTaxiPot[];
  open: boolean;
  onClose: () => void;
  onCloseAutoFocus: (event: Event) => void;
};

/** 졸업생의 후원하기 — 매칭되면 같은 창에서 바로 오픈채팅으로 이어진다. */
export function SponsorDialog({ taxiPot, sponsoredTaxiPots, open, onClose, onCloseAutoFocus }: Props) {
  const sponsorMutation = useSponsorTaxiPotMutation();
  const matchedTaxiPot =
    sponsorMutation.data ?? sponsoredTaxiPots.find(({ id }) => id === taxiPot.id) ?? null;
  const {
    register,
    handleSubmit,
    setValue,
    formState: { errors },
  } = useForm<SponsorFormValues>({
    resolver: zodResolver(sponsorFormSchema),
    defaultValues: { name: '', contact: '', consent: false },
  });

  const submit = ({ name, contact }: SponsorFormValues) => {
    if (sponsorMutation.isPending) return;
    sponsorMutation.mutate({ taxiPotId: taxiPot.id, name, contact });
  };

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next && !sponsorMutation.isPending) onClose();
      }}
    >
      <DialogContent
        busy={sponsorMutation.isPending}
        onCloseAutoFocus={onCloseAutoFocus}
        className="max-h-[calc(100dvh-2rem)] w-[calc(100%-2rem)] overflow-y-auto overscroll-contain p-5"
      >
        {matchedTaxiPot ? (
          <>
            <div role="status">
              <DialogTitle className="text-[22px]">매칭됐어요</DialogTitle>
              <DialogDescription className="mt-2 break-keep text-[14px] text-charcoal-2">
                이 브라우저를 닫기 전에 채팅방에 들어가 주세요. 교통비는 채팅에서 이야기해 주세요.
              </DialogDescription>
            </div>
            <div>
              <TaxiPotRoute taxiPot={matchedTaxiPot} />
            </div>
            <OpenChatLink url={matchedTaxiPot.openChatUrl} isMatched />
            <p className="break-keep text-[13px] text-charcoal-3">{TAXI_MONEY_NOTICE}</p>
            <button type="button" onClick={onClose} className="btn btn-ghost min-h-11">
              닫기
            </button>
          </>
        ) : (
          <>
            <DialogTitle className="text-[20px]">이 재학생의 교통비를 후원할까요?</DialogTitle>
            <DialogDescription className="break-keep text-[14px] text-charcoal-2">
              후원하면 바로 1:1로 매칭되고, 재학생의 카카오톡 오픈채팅 링크가 열려요.
            </DialogDescription>
            <div>
              <TaxiPotRoute taxiPot={taxiPot} />
              {taxiPot.fare ? (
                <p className="mt-1 break-keep text-[13px] text-charcoal-3">
                  재학생이 직접 적은 금액이에요. 보내기 전에 채팅에서 영수증을 확인해 주세요.
                </p>
              ) : null}
            </div>
            <form onSubmit={handleSubmit(submit)} noValidate aria-label="택시팟 후원하기" className="space-y-4">
              <Field id="sponsor-name" label="이름" required error={errors.name?.message}>
                <input
                  id="sponsor-name"
                  autoComplete="name"
                  maxLength={30}
                  className={ASSEMBLY_INPUT_CLASS}
                  {...register('name')}
                />
              </Field>
              <Field id="sponsor-contact" label="연락처" required error={errors.contact?.message}>
                <input
                  id="sponsor-contact"
                  type="tel"
                  inputMode="tel"
                  autoComplete="tel"
                  placeholder="010-1234-5678"
                  className={ASSEMBLY_INPUT_CLASS}
                  {...register('contact', {
                    onChange: (event) => setValue('contact', formatPhone(event.target.value.replace(/^\s*\+82[\s-]*0?/, '0'))),
                  })}
                />
              </Field>
              <ConsentField
                id="sponsor-consent"
                items={CONSENT_ITEMS}
                error={errors.consent?.message}
                checkbox={register('consent')}
              />
              <p className="break-keep text-[13px] text-charcoal-3">{TAXI_MONEY_NOTICE}</p>
              {sponsorMutation.isError && (
                <p
                  key={sponsorMutation.submittedAt}
                  role="alert"
                  className="rounded-md bg-coral/10 px-3 py-2 text-[13.5px] text-coral-deep"
                >
                  {extractErrorMessage(sponsorMutation.error) ?? '후원하지 못했어요. 잠시 후 다시 시도해 주세요.'}
                </p>
              )}
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={onClose}
                  disabled={sponsorMutation.isPending}
                  className="btn btn-secondary min-h-11"
                >
                  취소
                </button>
                <button type="submit" disabled={sponsorMutation.isPending} className="btn btn-primary min-h-11 flex-1">
                  {sponsorMutation.isPending && <ButtonSpinner />}
                  후원하기
                </button>
              </div>
            </form>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}
