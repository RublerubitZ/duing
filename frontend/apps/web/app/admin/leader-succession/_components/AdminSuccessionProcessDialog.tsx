'use client';

import type { AdminSuccessionDetail, ProcessSuccessionPayload } from '@duing/types';

import { AdminProcessDialog } from '../../_components/AdminProcessDialog';

type Props = {
  succession: AdminSuccessionDetail;
  isPending: boolean;
  errorMessage: string | null;
  onConfirm: (payload: ProcessSuccessionPayload) => void;
  onCancel: () => void;
};

export function AdminSuccessionProcessDialog({ succession, ...processState }: Props) {
  return (
    <AdminProcessDialog
      {...processState}
      title="승계 요청 처리"
      description={
        <>
          요청 #<span className="font-medium text-charcoal-2">{succession.id}</span> — {succession.club.name}
        </>
      }
      options={[
        { status: 'APPROVED', label: '승인', submitLabel: '승인으로 처리' },
        { status: 'REJECTED', label: '거절', submitLabel: '거절로 처리' },
      ]}
      noteHint="요청한 임원에게 그대로 보여요. 거절이면 사유를 적어 주세요."
      pendingLabel="승계 요청 처리 중"
    />
  );
}
