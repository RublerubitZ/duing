import { useRef, useState } from 'react';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { QuestionBuilder } from '../../app/manage/clubs/[clubId]/recruitments/_components/QuestionBuilder';
import type { BuilderQuestion } from '../../app/manage/clubs/[clubId]/recruitments/_components/QuestionBuilder';

const TEXT_NOTICE = '지원자는 300자까지 답할 수 있어요.';
const CHOICE_COUNT_NOTICE = '선택지를 2개 이상 등록해주세요.';

// 빌더는 제어 컴포넌트라 상위(RecruitmentForm)처럼 상태를 들고 다시 그려 준다.
function BuilderHarness({ initialQuestions }: { initialQuestions: BuilderQuestion[] }) {
  const [questions, setQuestions] = useState(initialQuestions);
  const keySequence = useRef(0);
  function nextKey() {
    keySequence.current += 1;
    return `added-${keySequence.current}`;
  }
  return <QuestionBuilder questions={questions} onChange={setQuestions} nextKey={nextKey} />;
}

/** 1번 주관식 · 2번 객관식(선택지 2개). */
function renderTextAndChoiceQuestions() {
  render(
    <BuilderHarness
      initialQuestions={[
        { key: 'q-text', id: null, text: '', type: 'TEXT', required: true, choices: [] },
        {
          key: 'q-choice',
          id: null,
          text: '',
          type: 'SINGLE_CHOICE',
          required: true,
          choices: [
            { key: 'c-1', id: null, label: '' },
            { key: 'c-2', id: null, label: '' },
          ],
        },
      ]}
    />,
  );
}

function questionInput(number: number) {
  return screen.getByPlaceholderText(`질문 ${number}을 입력하세요`);
}

describe('QuestionBuilder — 입력칸·조작 버튼 이름에 질문 번호', () => {
  it('질문·선택지 입력칸과 조작 버튼 이름이 질문(·선택지) 번호를 담는다', () => {
    renderTextAndChoiceQuestions();

    expect(questionInput(1)).toHaveAccessibleName('질문 1');
    expect(questionInput(2)).toHaveAccessibleName('질문 2');
    expect(screen.getByPlaceholderText('선택지 1')).toHaveAccessibleName('질문 2 선택지 1');
    expect(screen.getByPlaceholderText('선택지 2')).toHaveAccessibleName('질문 2 선택지 2');

    // 문서 순서: 질문 1 조작 3개 → 질문 2 조작 3개 → 선택지 삭제 2개 → '+ 선택지 추가' → '+ 질문 추가'
    const buttons = screen.getAllByRole('button');
    expect(buttons).toHaveLength(10);
    expect(buttons[0]).toHaveAccessibleName('질문 1 위로 이동');
    expect(buttons[1]).toHaveAccessibleName('질문 1 아래로 이동');
    expect(buttons[2]).toHaveAccessibleName('질문 1 삭제');
    expect(buttons[3]).toHaveAccessibleName('질문 2 위로 이동');
    expect(buttons[4]).toHaveAccessibleName('질문 2 아래로 이동');
    expect(buttons[5]).toHaveAccessibleName('질문 2 삭제');
    expect(buttons[6]).toHaveAccessibleName('질문 2 선택지 1 삭제');
    expect(buttons[7]).toHaveAccessibleName('질문 2 선택지 2 삭제');
    // 보이는 라벨이 있는 컨트롤 이름은 그대로다.
    expect(buttons[8]).toHaveAccessibleName('+ 선택지 추가');
    expect(buttons[9]).toHaveAccessibleName('+ 질문 추가');
    expect(screen.getAllByRole('checkbox', { name: '필수 질문' })).toHaveLength(2);
  });

  it('순서를 바꾸거나 지우면 이름 번호가 새 순서를 따른다', () => {
    renderTextAndChoiceQuestions();

    fireEvent.click(screen.getByRole('button', { name: '질문 2 위로 이동' }));

    // 객관식이 1번으로 올라갔다 — 선택지 입력칸이 있는 쪽이 질문 1 이다.
    expect(screen.getByPlaceholderText('선택지 1')).toHaveAccessibleName('질문 1 선택지 1');
    expect(screen.getByRole('button', { name: '질문 1 선택지 2 삭제' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '질문 1 위로 이동' })).toBeDisabled();
    expect(screen.getByRole('button', { name: '질문 2 아래로 이동' })).toBeDisabled();

    fireEvent.click(screen.getByRole('button', { name: '질문 1 선택지 1 삭제' }));
    // 남은 선택지가 1번으로 다시 매겨진다.
    expect(screen.getByPlaceholderText('선택지 1')).toHaveAccessibleName('질문 1 선택지 1');
    expect(screen.queryByPlaceholderText('선택지 2')).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: '질문 1 삭제' }));

    // 주관식 하나만 남아 질문 1 이 된다.
    expect(questionInput(1)).toHaveAccessibleName('질문 1');
    expect(screen.queryByPlaceholderText('질문 2을 입력하세요')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: '질문 1 삭제' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: '질문 2 삭제' })).not.toBeInTheDocument();
  });
});

describe('QuestionBuilder — 유형 안내를 질문 칸에 연결', () => {
  it('주관식 300자 안내는 그 질문 칸, 선택지 개수 안내는 그 질문의 선택지 추가 버튼을 설명한다', () => {
    renderTextAndChoiceQuestions();

    expect(questionInput(1)).toHaveAccessibleDescription(TEXT_NOTICE);
    expect(questionInput(2)).not.toHaveAttribute('aria-describedby');
    const addChoiceButton = screen.getByRole('button', { name: '+ 선택지 추가' });
    // 선택지 2개 — 안내가 보이지 않으니 속성도 없다.
    expect(addChoiceButton).not.toHaveAttribute('aria-describedby');

    fireEvent.click(screen.getByRole('button', { name: '질문 2 선택지 2 삭제' }));
    expect(screen.getByRole('button', { name: '+ 선택지 추가' })).toHaveAccessibleDescription(
      CHOICE_COUNT_NOTICE,
    );
    expect(questionInput(2)).not.toHaveAttribute('aria-describedby');

    fireEvent.click(screen.getByRole('button', { name: '+ 선택지 추가' }));
    expect(screen.getByRole('button', { name: '+ 선택지 추가' })).not.toHaveAttribute(
      'aria-describedby',
    );

    fireEvent.click(screen.getByRole('button', { name: '질문 2 선택지 2 삭제' }));
    expect(screen.getByRole('button', { name: '+ 선택지 추가' })).toHaveAccessibleDescription(
      CHOICE_COUNT_NOTICE,
    );

    fireEvent.click(
      within(screen.getByRole('radiogroup', { name: '질문 2 유형' })).getByRole('radio', {
        name: '주관식',
      }),
    );
    expect(questionInput(2)).toHaveAccessibleDescription(TEXT_NOTICE);
    expect(screen.queryByRole('button', { name: '+ 선택지 추가' })).not.toBeInTheDocument();
    // 두 주관식 질문은 각자 자기 안내를 가리킨다.
    expect(questionInput(1).getAttribute('aria-describedby')).not.toBe(
      questionInput(2).getAttribute('aria-describedby'),
    );
  });

  it('순서를 바꾸거나 지워도 안내 연결이 그 질문을 따라간다', () => {
    renderTextAndChoiceQuestions();
    fireEvent.click(screen.getByRole('button', { name: '질문 2 선택지 2 삭제' }));

    fireEvent.click(screen.getByRole('button', { name: '질문 2 위로 이동' }));

    expect(questionInput(1)).not.toHaveAttribute('aria-describedby');
    expect(screen.getByRole('button', { name: '+ 선택지 추가' })).toHaveAccessibleDescription(
      CHOICE_COUNT_NOTICE,
    );
    expect(questionInput(2)).toHaveAccessibleDescription(TEXT_NOTICE);

    fireEvent.click(screen.getByRole('button', { name: '질문 1 삭제' }));

    expect(questionInput(1)).toHaveAccessibleDescription(TEXT_NOTICE);
    expect(screen.queryByRole('button', { name: '+ 선택지 추가' })).not.toBeInTheDocument();
  });
});
