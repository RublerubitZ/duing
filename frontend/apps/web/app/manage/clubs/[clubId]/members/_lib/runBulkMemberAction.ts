// 단건 API 를 "순차" 반복 호출하는 일괄 작업 오케스트레이션(동시 폭주 방지).
// 부원 관리 툴바는 이 함수 대신 일괄 API 를 쓴다(bulkMemberUpdate).
// 열린 PR #2053(학기 부원 명단 점검)이 쓸 예정이라 남겨 둔다 — 그 PR 이 머지되지 않고 닫히면 테스트와 함께 지운다.
// 한 건이 실패해도 멈추지 않고 계속 돌며 실패를 수집해 요약으로 돌려준다.
// 훅이 아닌 순수 함수 — mutateAsync 같은 실제 액션은 호출부에서 주입한다.

type BulkMemberFailure = { id: number; message: string };

type BulkMemberResult = {
  succeeded: number;
  failed: BulkMemberFailure[];
};

export async function runBulkMemberAction(
  memberIds: readonly number[],
  action: (id: number) => Promise<void>,
): Promise<BulkMemberResult> {
  const failed: BulkMemberFailure[] = [];
  let succeeded = 0;
  for (const id of memberIds) {
    try {
      await action(id);
      succeeded += 1;
    } catch (error) {
      failed.push({ id, message: error instanceof Error ? error.message : '처리 실패' });
    }
  }
  return { succeeded, failed };
}
