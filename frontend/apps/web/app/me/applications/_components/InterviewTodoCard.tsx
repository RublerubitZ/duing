import { ChevronRight } from 'lucide-react';

import { useMyInterviewQuery } from '@duing/hooks';
import { formatTimeKst, kstDateString } from '@duing/hooks/datetime';

import { formatDateLabel } from '@/components/interview/SlotPickerByDateGroup';

import { RespondAvailabilityModal } from '../[applicationId]/_components/RespondAvailabilityModal';
import { PAGE_PAD } from '../_constants/data';

/** 면접 시간을 골라 달라는 요청이 와 있는 지원. */
export type InterviewTodo = {
  applicationId: number;
  clubName: string;
  deadline: string | null;
};

type InterviewTodoCardsProps = {
  /** 마감이 가까운 순 */
  todos: InterviewTodo[];
  onOpen: (todo: InterviewTodo) => void;
};

/** 지원현황 모바일 맨 위 — 지금 할 일. 누르면 바로 시간 고르기 창이 열린다. */
export function InterviewTodoCards({ todos, onOpen }: InterviewTodoCardsProps) {
  if (todos.length === 0) return null;
  return (
    <section className="space-y-2" style={{ padding: `18px ${PAGE_PAD} 0` }}>
      {todos.map((todo, index) => (
        <button
          key={todo.applicationId}
          id={`interview-todo-${todo.applicationId}`}
          type="button"
          onClick={() => onOpen(todo)}
          className="tap-card flex w-full items-center gap-3 rounded-lg bg-ink p-4 text-left text-paper forced-colors:border"
        >
          <span className="min-w-0 flex-1">
            <span className="block text-[13px] text-sage-soft">
              {todos.length === 1 ? '할 일 1개' : `할 일 ${index + 1}/${todos.length}`}
            </span>
            <span className="mt-0.5 block text-xl font-bold">면접 시간 고르기</span>
            <span className="mt-0.5 block text-sm text-sage-mist break-keep [overflow-wrap:anywhere]">
              {todo.clubName}
              {todo.deadline && ` · ${formatDateLabel(kstDateString(todo.deadline))} ${formatTimeKst(todo.deadline)}까지`}
            </span>
          </span>
          <ChevronRight size={22} aria-hidden className="shrink-0" />
        </button>
      ))}
    </section>
  );
}

type InterviewTodoRespondModalProps = {
  todo: InterviewTodo;
  onClose: () => void;
};

/** 할 일 카드에서 연 시간 고르기 창 — 화면을 돌려 PC 폭이 돼 카드가 사라져도 쓰던 글이 남게 카드 밖에서 띄운다. */
export function InterviewTodoRespondModal({ todo, onClose }: InterviewTodoRespondModalProps) {
  const { data: interviewView } = useMyInterviewQuery(todo.applicationId);
  return (
    <RespondAvailabilityModal
      onClose={onClose}
      applicationId={todo.applicationId}
      clubName={todo.clubName}
      slots={interviewView?.slots ?? null}
    />
  );
}
