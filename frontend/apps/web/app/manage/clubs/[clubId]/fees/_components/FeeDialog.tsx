'use client';

import type { ComponentProps } from 'react';

import { SheetDialogContent, SheetDialogFooter } from '@/app/_components/SheetDialog';

/** 회비 창 공용 틀 — 콘솔 공용 시트 틀에 회비 창의 데스크탑 설명 글자를 입힌다. */
export function FeeDialogContent(props: Omit<ComponentProps<typeof SheetDialogContent>, 'descriptionClassName'>) {
  return <SheetDialogContent {...props} descriptionClassName="text-sm text-charcoal-2" />;
}

/** 회비 창의 버튼 줄 — 데스크탑에서도 두 버튼이 폭을 나눠 갖는다. */
export function FeeDialogFooter(props: Omit<ComponentProps<typeof SheetDialogFooter>, 'className'>) {
  return <SheetDialogFooter {...props} className="justify-start pt-1" />;
}
