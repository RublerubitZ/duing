import { useState } from 'react';

import { Field } from '@/app/_components/Field';
import { PhoneInput } from '@/app/_components/PhoneInput';
import { REGISTRATION_INPUT_CLASS } from '@/app/me/club-registration/_components/fieldStyles';

import preview from '../../.storybook/preview';
import { noControls } from '../shared';

const meta = preview.meta({
  component: Field,
  args: {
    id: 'club-name',
    label: '동아리 이름',
    children: <input id="club-name" className={REGISTRATION_INPUT_CLASS} placeholder="예: 두잉 개발 동아리" />,
  },
  decorators: [
    (Story) => (
      <div className="max-w-sm">
        <Story />
      </div>
    ),
  ],
});

export const Default = meta.story({});
export const Required = meta.story({ args: { required: true } });
export const ErrorState = meta.story({
  name: 'Error',
  args: { required: true, error: '동아리 이름을 입력해 주세요.' },
});
export const Disabled = meta.story({
  args: { children: <input id="club-name" className={REGISTRATION_INPUT_CLASS} value="두잉 개발 동아리" disabled readOnly /> },
});

export const Phone = meta.story({
  parameters: noControls,
  render: function PhoneField() {
    const [phone, setPhone] = useState('');
    return (
      <Field id="signup-phone" label="전화번호" required>
        <PhoneInput value={phone} onChange={setPhone} />
      </Field>
    );
  },
});
