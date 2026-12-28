import { useState } from 'react';
import { fn } from 'storybook/test';

import { FormSwitch } from '@/app/_components/FormSwitch';

import preview from '../../.storybook/preview';

const meta = preview.meta({
  component: FormSwitch,
  args: { checked: false, ariaLabel: '지원자 수 공개', onChange: fn() },
  render: function ControlledSwitch({ checked, onChange, ...props }) {
    const [isOn, setIsOn] = useState(checked);
    return (
      <FormSwitch
        {...props}
        checked={isOn}
        onChange={(next) => {
          setIsOn(next);
          onChange(next);
        }}
      />
    );
  },
});

export const Off = meta.story({});
export const On = meta.story({ args: { checked: true } });
export const Disabled = meta.story({ args: { disabled: true } });
