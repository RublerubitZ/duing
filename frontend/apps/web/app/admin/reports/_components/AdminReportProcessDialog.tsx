'use client';

import type { AdminReportDetail, ProcessReportPayload } from '@duing/types';

import { AdminProcessDialog } from '../../_components/AdminProcessDialog';

type Props = {
  report: AdminReportDetail;
  isPending: boolean;
  errorMessage: string | null;
  onConfirm: (payload: ProcessReportPayload) => void;
  onCancel: () => void;
};

export function AdminReportProcessDialog({ report, ...processState }: Props) {
  return (
    <AdminProcessDialog
      {...processState}
      title="신고 처리"
      description={
        <>
          신고 #<span className="font-medium text-charcoal-2">{report.id}</span> — {report.targetLabel}
        </>
      }
      options={[
        { status: 'RESOLVED', label: '해결', submitLabel: '해결로 처리' },
        { status: 'DISMISSED', label: '기각', submitLabel: '기각으로 처리' },
      ]}
      pendingLabel="신고 처리 중"
    />
  );
}
