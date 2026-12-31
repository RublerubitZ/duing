'use client';

import type { AdminUserDetail } from '@duing/types';

import { ButtonSpinner } from '@/components/loading/Spinner';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { ShieldCheck, ShieldOff } from 'lucide-react';

import { CONFIRM_DIALOG_MOBILE_CLASS, useDoubleTapGuard } from '../../_lib/confirmDialogMobile';

type Props = {
  /** 현재 역할로 방향을 정한다 — ADMIN 이면 해제, 아니면 지정. */
  detail: AdminUserDetail;
  isPending: boolean;
  onConfirm: () => void;
  onCancel: () => void;
};

export function AdminUserRoleDialog({ detail, isPending, onConfirm, onCancel }: Props) {
  const doubleTapGuard = useDoubleTapGuard();
  const isRevoking = detail.role === 'ADMIN';
  const title = isRevoking ? '관리자 해제' : '관리자로 지정';

  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open && !isPending) onCancel();
      }}
    >
      <DialogContent {...doubleTapGuard} busy={isPending} className={CONFIRM_DIALOG_MOBILE_CLASS}>
        {/* 정지 다이얼로그와 같은 아이콘 뱃지 — 거두는 쪽만 경고 배색을 쓴다. */}
        <div
          aria-hidden
          className={`grid h-11 w-11 place-items-center rounded-[13px] ${
            isRevoking ? 'pill-coral' : 'bg-sage/15 text-ink-deep'
          }`}
        >
          {isRevoking ? <ShieldOff size={20} /> : <ShieldCheck size={20} />}
        </div>
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>
            <span className="font-medium text-charcoal-2">{detail.name}</span> ({detail.studentId}){' '}
            {isRevoking
              ? '님의 관리자 권한을 해제할까요? 대상자는 모든 기기에서 로그아웃되고, 다시 로그인하면 일반 회원으로 들어옵니다.'
              : '님을 관리자로 지정할까요? 총동연 콘솔 전체 권한을 갖고 총동연 알림을 받으며, 관리자 계정은 이용 정지할 수 없습니다. 대상자는 모든 기기에서 로그아웃되어 다시 로그인해야 합니다.'}
          </DialogDescription>
        </DialogHeader>

        <DialogFooter>
          <button type="button" onClick={onCancel} disabled={isPending} className="btn btn-ghost btn-sm">
            취소
          </button>
          <button
            type="button"
            onClick={onConfirm}
            disabled={isPending}
            // 해제는 파괴적, 지정은 기본 강조 — 상세 패널의 트리거 버튼과 같은 색 기준이다.
            className={`btn btn-sm ${isRevoking ? 'btn-danger' : 'btn-primary'}`}
          >
            {isPending && <ButtonSpinner />}
            {title}
          </button>
        </DialogFooter>
        <span role="status" className="sr-only">
          {isPending ? (isRevoking ? '관리자 해제 중' : '관리자 지정 중') : null}
        </span>
      </DialogContent>
    </Dialog>
  );
}
