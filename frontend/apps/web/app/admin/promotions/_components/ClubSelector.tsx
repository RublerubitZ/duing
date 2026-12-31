'use client';

import { useState } from 'react';

import { useClubListQuery } from '@duing/hooks';

import { SEARCH_KEYWORD_MAX_LENGTH } from '@/app/_lib/searchKeyword';
import { SearchCombobox, ComboboxSelectedValue } from '@/components/SearchCombobox';
import { useDebouncedValue } from '@/app/_lib/useDebouncedValue';

type Props = {
  selectedClubId: number | null;
  selectedClubName: string | null;
  onSelect: (clubId: number, clubName: string) => void;
  onClear: () => void;
};

const RESULT_PAGE_SIZE = 8;

export function ClubSelector({ selectedClubId, selectedClubName, onSelect, onClear }: Props) {
  const [query, setQuery] = useState('');
  // 공개 동아리 목록과 같은 엔드포인트라 검색어 100자 상한(넘으면 서버 400)을 따른다 — 잘라 보낸다.
  const debouncedQuery = useDebouncedValue(query.trim().slice(0, SEARCH_KEYWORD_MAX_LENGTH), 250);

  const searchQuery = useClubListQuery({ keyword: debouncedQuery, page: 0, size: RESULT_PAGE_SIZE });

  if (selectedClubId !== null) {
    return (
      <div className="max-md:[&_button]:min-h-11 max-md:[&_button]:min-w-11">
        <ComboboxSelectedValue
          primary={selectedClubName ?? `#${selectedClubId}`}
          secondary={`ID ${selectedClubId}`}
          onClear={onClear}
        />
      </div>
    );
  }

  return (
    <div className="max-md:[&_input]:min-h-11">
      <SearchCombobox
        query={query}
        onQueryChange={setQuery}
        hasQuery={debouncedQuery.length > 0}
        isLoading={searchQuery.isLoading}
        isFetching={searchQuery.isFetching}
        results={searchQuery.data?.content ?? []}
        getKey={(club) => club.id}
        onSelect={(club) => {
          onSelect(club.id, club.name);
          setQuery('');
        }}
        renderItem={(club) => (
          <>
            <div className="text-sm font-medium text-charcoal">{club.name}</div>
            <div className="text-xs text-charcoal-3">
              {club.division ?? '분과 미지정'} · ID {club.id}
            </div>
          </>
        )}
        placeholder="동아리명으로 검색"
      />
    </div>
  );
}
