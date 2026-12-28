import { useState } from 'react';

import { CollegeSelect } from '@/app/_components/CollegeSelect';
import { Field } from '@/app/_components/Field';
import { GradeSelect } from '@/app/_components/GradeSelect';

import preview from '../../.storybook/preview';
import { noControls } from '../shared';

import type { College, Grade } from '@duing/types';

const meta = preview.meta({
  component: GradeSelect,
  args: { value: '', onChange: () => undefined },
  decorators: [
    (Story) => (
      <div className="max-w-sm">
        <Story />
      </div>
    ),
  ],
});

export const GradeField = meta.story({
  render: function GradeStory({ value }) {
    const [grade, setGrade] = useState<Grade | ''>(value);
    return (
      <Field id="grade" label="학년" required>
        <GradeSelect id="grade" value={grade} onChange={setGrade} />
      </Field>
    );
  },
});

export const CollegeField = meta.story({
  parameters: noControls,
  render: function CollegeStory() {
    const [college, setCollege] = useState<College | ''>('IT_ENGINEERING');
    return (
      <Field id="college" label="단과대학" required>
        <CollegeSelect id="college" value={college} onChange={setCollege} />
      </Field>
    );
  },
});
