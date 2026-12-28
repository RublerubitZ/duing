import { useState, type ComponentProps } from 'react';

import { Sheet, SheetContent, SheetTitle } from '@/components/ui/sheet';

import preview from '../../.storybook/preview';
import { mobile } from '../viewports';

type Props = Pick<ComponentProps<typeof SheetContent>, 'side' | 'hideClose' | 'busy'>;

function SheetPreview(props: Props) {
  const [open, setOpen] = useState(true);
  return (
    <>
      <button type="button" className="btn btn-secondary" onClick={() => setOpen(true)}>
        시트 열기
      </button>
      <Sheet open={open} onOpenChange={setOpen}>
        <SheetContent {...props} aria-describedby={undefined} className="p-6">
          <SheetTitle>신청 상세</SheetTitle>
          <p className="mt-3 text-sm text-charcoal-2">목록을 떠나지 않고 한 건을 자세히 봅니다.</p>
        </SheetContent>
      </Sheet>
    </>
  );
}

const meta = preview.meta({ component: SheetPreview, args: { side: 'right' } });

export const Right = meta.story({});
export const Left = meta.story({ args: { side: 'left' } });
export const Bottom = meta.story({ args: { side: 'bottom' }, globals: mobile });
export const Loading = meta.story({ args: { busy: true } });
