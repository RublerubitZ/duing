/** 청구·납부 줄의 회원 이름. 계정을 지운 사람은 이름이 오지 않아 "탈퇴 회원"만, 이름이 남은 나간 부원은 표시를 붙인다. */
export function FeeMemberName({
  userName,
  formerMember,
}: {
  userName: string | null;
  formerMember?: boolean;
}) {
  if (userName === null) return '탈퇴 회원';
  if (!formerMember) return userName;
  return (
    <>
      {userName}{' '}
      {/* inline-block 이라 정정된 납부 줄의 취소선이 표시까지 긋지 않는다. */}
      <span className="inline-block whitespace-nowrap rounded-full bg-graysoft px-2 py-0.5 text-[11.5px] font-semibold text-charcoal-2 max-md:text-xs">
        나간 부원
      </span>
    </>
  );
}
