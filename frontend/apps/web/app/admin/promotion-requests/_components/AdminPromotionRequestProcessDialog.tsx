'use client';

import type { AdminPromotionRequestDetail, ProcessPromotionRequestPayload } from '@duing/types';

import { AdminProcessDialog } from '../../_components/AdminProcessDialog';

type Props = {
  request: AdminPromotionRequestDetail;
  isPending: boolean;
  errorMessage: string | null;
  onConfirm: (payload: ProcessPromotionRequestPayload) => void;
  onCancel: () => void;
};

export function AdminPromotionRequestProcessDialog({ request, ...processState }: Props) {
  return (
    <AdminProcessDialog
      {...processState}
      title="홍보 요청 처리"
      description={
        <>
          요청 #<span className="font-medium text-charcoal-2">{request.id}</span> — {request.title}
        </>
      }
      options={[
        { status: 'ACCEPTED', label: '수락', submitLabel: '수락으로 처리' },
        { status: 'REJECTED', label: '거절', submitLabel: '거절로 처리' },
      ]}
      noteHint="요청한 동아리 운영진에게 그대로 보여요. 거절이면 사유를 적어 주세요."
      pendingLabel="홍보 요청 처리 중"
    />
  );
}
