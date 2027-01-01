import type { Metadata } from 'next';

import { AssemblyPage } from './_pages/AssemblyPage';

export const metadata: Metadata = {
  title: '대구대학교 학생총회 | 두잉',
  description: '대구대학교 학생총회 일시·장소·안건과 정족수 현황, 선결제·후원, 택시팟을 확인하세요.',
  alternates: { canonical: '/assembly' },
};

export default function Page() {
  return <AssemblyPage />;
}
