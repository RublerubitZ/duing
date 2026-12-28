import { fn } from 'storybook/test';

import { SearchCombobox } from '@/components/SearchCombobox';

import preview from '../../.storybook/preview';

type ClubOption = { id: number; name: string };

const CLUBS: ClubOption[] = [
  { id: 1, name: '두잉 개발 동아리' },
  { id: 2, name: '두드림 봉사단' },
];

const meta = preview.type<{ args: { query: string; results: ClubOption[]; isFetching: boolean } }>().meta({
  args: { query: '두', results: CLUBS, isFetching: false },
  render: ({ query, results, isFetching }) => (
    <div className="max-w-sm">
      <SearchCombobox
        query={query}
        onQueryChange={fn()}
        hasQuery={query !== ''}
        isLoading={false}
        isFetching={isFetching}
        results={results}
        getKey={(club) => club.id}
        renderItem={(club) => club.name}
        onSelect={fn()}
        placeholder="동아리 이름 검색"
      />
    </div>
  ),
  // 목록은 입력칸에 들어가야 열린다.
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole('combobox'));
  },
});

export const Results = meta.story({});
export const Loading = meta.story({ args: { isFetching: true } });
export const Empty = meta.story({ args: { query: '없는 동아리', results: [] } });
