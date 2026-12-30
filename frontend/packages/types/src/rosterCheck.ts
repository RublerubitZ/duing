export type RosterCheckResult = 'DONE' | 'SKIPPED';

/** 학기 부원 명단 점검 상태(GET /clubs/{clubId}/roster-check). 점검할 것이 없으면 pending=false 이고 나머지는 null 이다. */
export type RosterCheckStatus =
  | { pending: true; semesterYear: number; semesterTerm: number; /** 점검 마지막 날(KST) yyyy-MM-dd */ endsOn: string }
  | { pending: false; semesterYear: null; semesterTerm: null; endsOn: null };

export type RecordRosterCheckPayload = { semesterYear: number; semesterTerm: number; result: RosterCheckResult };
