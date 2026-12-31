'use client';

import Link from 'next/link';

type Props = {
  termsOfServiceAgreed: boolean;
  privacyPolicyAgreed: boolean;
  onChangeTermsOfService: (next: boolean) => void;
  onChangePrivacyPolicy: (next: boolean) => void;
};

export function TermsAgreement({
  termsOfServiceAgreed,
  privacyPolicyAgreed,
  onChangeTermsOfService,
  onChangePrivacyPolicy,
}: Props) {
  const allAgreed = termsOfServiceAgreed && privacyPolicyAgreed;

  function toggleAll(next: boolean) {
    onChangeTermsOfService(next);
    onChangePrivacyPolicy(next);
  }

  return (
    <div className="rounded-md forced-colors:border bg-paper">
      {/* 모두 동의 (개별 동의를 한 번에 토글하는 편의 체크박스) */}
      <label className="flex cursor-pointer items-center gap-2.5 border-b border-line px-4 py-3">
        <input
          type="checkbox"
          checked={allAgreed}
          onChange={(changeEvent) => toggleAll(changeEvent.target.checked)}
          className="h-4 w-4 cursor-pointer rounded accent-ink"
        />
        <span className="text-sm font-semibold text-charcoal">약관에 모두 동의합니다</span>
      </label>

      {/* 개별 동의 — 이용약관 동의와 개인정보 수집·이용 동의를 분리해 받는다 */}
      <div className="space-y-2.5 px-4 py-3">
        <ConsentRow
          checked={termsOfServiceAgreed}
          onChange={onChangeTermsOfService}
          label="이용약관 동의"
          href="/terms#terms"
        />
        <ConsentRow
          checked={privacyPolicyAgreed}
          onChange={onChangePrivacyPolicy}
          label="개인정보 수집·이용 동의"
          href="/terms#privacy"
        />
      </div>
    </div>
  );
}

type ConsentRowProps = {
  checked: boolean;
  onChange: (next: boolean) => void;
  label: string;
  href: '/terms#terms' | '/terms#privacy';
};

function ConsentRow({ checked, onChange, label, href }: ConsentRowProps) {
  return (
    // 두 줄이 10px 간격으로 붙어 있어 누르는 범위는 줄 사이 절반(한 줄 30px)까지만 넓힌다.
    // 넓힌 범위가 체크박스를 덮지만 같은 label 이라 어디를 눌러도 같은 체크박스가 바뀐다.
    <div className="flex items-center justify-between gap-3">
      <label className="tap-44 max-md:before:-inset-y-[5px] flex cursor-pointer items-center gap-2.5">
        <input
          type="checkbox"
          checked={checked}
          onChange={(changeEvent) => onChange(changeEvent.target.checked)}
          className="h-4 w-4 cursor-pointer rounded accent-ink"
        />
        <span className="text-sm text-charcoal">
          {label} <span className="text-charcoal-3">(필수)</span>
        </span>
      </label>
      <Link
        href={href}
        target="_blank"
        rel="noopener noreferrer"
        className="tap-44 max-md:before:-inset-y-[7px] shrink-0 text-xs text-charcoal-2 underline underline-offset-2 hover:text-charcoal"
      >
        보기
      </Link>
    </div>
  );
}
