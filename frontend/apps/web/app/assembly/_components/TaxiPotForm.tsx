'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { useForm } from 'react-hook-form';

import { useCreateTaxiPotMutation } from '@duing/hooks';
import type { AssemblyRideDirection } from '@duing/types';

import { Field } from '@/app/_components/Field';
import { useToast } from '@/app/_components/toast/ToastProvider';
import { extractErrorMessage } from '@/app/_lib/extractErrorMessage';
import { ButtonSpinner } from '@/components/loading/Spinner';
import {
  OPEN_CHAT_URL_PREFIX,
  RIDE_WINDOW_MS,
  taxiPotFormSchema,
  toCreateTaxiPotPayload,
  type TaxiPotFormValues,
} from '../_lib/assemblyForms';
import { ASSEMBLY_INPUT_CLASS } from '../_lib/assemblyUi';
import { directionOptions, toKstInputValue } from '../_lib/assemblyView';
import { ChoiceField } from './ChoiceField';

type Props = {
  /** 인증이 끝났고 아직 글을 올리지 않은 방향. */
  directions: AssemblyRideDirection[];
  onClose: () => void;
};

export function TaxiPotForm({ directions, onClose }: Props) {
  const createMutation = useCreateTaxiPotMutation();
  const { addToast } = useToast();
  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<TaxiPotFormValues>({
    resolver: zodResolver(taxiPotFormSchema),
    defaultValues: {
      direction: directions.length === 1 ? directions[0] : undefined,
      origin: '',
      destination: '',
      departAt: '',
      fare: '',
      openChatUrl: '',
      note: '',
    },
  });
  const now = new Date();

  const submit = (values: TaxiPotFormValues) => {
    if (createMutation.isPending) return;
    createMutation.mutate(toCreateTaxiPotPayload(values), {
      onSuccess: () => {
        addToast('택시팟을 올렸어요.');
        onClose();
        // 긴 폼이 사라지면 화면이 목록 아래에 남는다 — 맨 위의 내 택시팟으로 데려간다.
        window.scrollTo({ top: 0 });
      },
    });
  };

  return (
    <form onSubmit={handleSubmit(submit)} noValidate aria-label="택시팟 올리기" className="card space-y-4 p-5">
      <h2 className="text-[18px]">택시팟 올리기</h2>
      <p className="text-[13.5px] text-charcoal-2">
        졸업생 한 명이 후원하기를 누르면 바로 매칭돼요. 매칭된 뒤에는 취소할 수 없어요.
      </p>
      <p className="text-[13.5px] font-semibold text-charcoal-2">
        카카오톡에서 1:1 오픈채팅방을 먼저 만들고 링크를 복사해 두세요. 쓰는 중에 창을 닫으면 적은 내용이 사라져요.
      </p>
      <ChoiceField
        legend="어느 방향인가요?"
        options={directionOptions(directions)}
        error={errors.direction?.message}
        radio={register('direction')}
      />
      <p className="text-[13px] text-charcoal-3">
        출발지와 도착지는 누구나 볼 수 있어요. 집 주소 대신 역·터미널·동네 이름을 적어 주세요.
      </p>
      <div className="grid gap-4 md:grid-cols-2">
        <Field id="taxi-origin" label="출발지" required error={errors.origin?.message}>
          <input id="taxi-origin" maxLength={60} className={ASSEMBLY_INPUT_CLASS} {...register('origin')} />
        </Field>
        <Field id="taxi-destination" label="도착지" required error={errors.destination?.message}>
          <input
            id="taxi-destination"
            maxLength={60}
            className={ASSEMBLY_INPUT_CLASS}
            {...register('destination')}
          />
        </Field>
      </div>
      <Field id="taxi-depart-at" label="탄 일시 (한국 시간)" required error={errors.departAt?.message}>
        <input
          id="taxi-depart-at"
          type="datetime-local"
          min={toKstInputValue(new Date(now.getTime() - RIDE_WINDOW_MS))}
          max={toKstInputValue(now)}
          className={ASSEMBLY_INPUT_CLASS}
          {...register('departAt')}
        />
      </Field>
      <Field
        id="taxi-fare"
        label="교통비 (원)"
        required
        error={errors.fare?.message}
        hint={
          <p className="mt-1 text-[12.5px] text-charcoal-3">
            영수증에 나온 금액 가운데 내가 실제로 낸 돈을 적어 주세요. 누구나 볼 수 있어요.
          </p>
        }
      >
        <input
          id="taxi-fare"
          inputMode="numeric"
          autoComplete="off"
          maxLength={9}
          className={ASSEMBLY_INPUT_CLASS}
          {...register('fare')}
        />
      </Field>
      <Field
        id="taxi-open-chat"
        label="카카오톡 오픈채팅 링크"
        required
        error={errors.openChatUrl?.message}
        hint={
          <p className="mt-1 text-[12.5px] text-charcoal-3">
            매칭된 졸업생과 두잉 운영팀만 볼 수 있어요. 복사해 둔 1:1 오픈채팅방 링크를 붙여 넣어 주세요.
          </p>
        }
      >
        <input
          id="taxi-open-chat"
          type="url"
          inputMode="url"
          autoComplete="off"
          placeholder={`${OPEN_CHAT_URL_PREFIX}o/…`}
          maxLength={200}
          className={ASSEMBLY_INPUT_CLASS}
          {...register('openChatUrl')}
        />
      </Field>
      <Field
        id="taxi-note"
        label="메모 (선택)"
        error={errors.note?.message}
        hint={
          <p className="mt-1 text-[12.5px] text-charcoal-3">
            누구나 볼 수 있어요. 이름·연락처는 적지 말아 주세요.
          </p>
        }
      >
        <textarea id="taxi-note" rows={2} maxLength={200} className={ASSEMBLY_INPUT_CLASS} {...register('note')} />
      </Field>

      {createMutation.isError && (
        <p key={createMutation.submittedAt} role="alert" className="rounded-md bg-coral/10 px-3 py-2 text-[13.5px] text-coral-deep">
          {extractErrorMessage(createMutation.error) ?? '택시팟을 올리지 못했어요. 잠시 후 다시 시도해 주세요.'}
        </p>
      )}
      <div className="flex gap-2">
        <button type="button" onClick={onClose} disabled={createMutation.isPending} className="btn btn-secondary min-h-11">
          취소
        </button>
        <button type="submit" disabled={createMutation.isPending} className="btn btn-primary min-h-11 flex-1">
          {createMutation.isPending && <ButtonSpinner />}
          올리기
        </button>
      </div>
    </form>
  );
}
