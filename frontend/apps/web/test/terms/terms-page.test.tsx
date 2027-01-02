import { render, screen, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

vi.mock('../../app/_components/InfoTabs', () => ({
  InfoTabs: () => <nav data-testid="info-tabs" />,
}));
vi.mock('../../app/_components/HomeFooter', () => ({
  HomeFooter: () => <footer data-testid="home-footer" />,
}));

import TermsPage from '../../app/terms/page';

// 조항 제목으로 그 조의 article 을 찾는다 — 문구를 다른 조에 적어 두고 통과하는 구현을 막으려고 조 안에서만 찾는다.
function articleOf(title: string): HTMLElement {
  const article = screen.getByRole('heading', { name: title }).closest('article');
  if (article === null) throw new Error(`"${title}" 조항의 article 을 찾지 못했다`);
  return article;
}

// 개정일은 상수 하나로 두고 시행일은 개정일 + 7일(개정 고지 유예)로 산출한다 — 헤더·약관 부칙·처리방침 13조가
// 같은 값을 쓰므로, 상수를 바꾸면 세 곳이 함께 움직여야 한다.
describe('TermsPage 개정일·시행일', () => {
  it('최종 개정일 2027-01-07 과 시행일 2027-01-14(개정일 + 7일)를 헤더에 나란히 보여준다', () => {
    render(<TermsPage />);

    expect(screen.getByText(/최종 개정일: 2027-01-07/)).toBeInTheDocument();
    expect(screen.getByText(/시행일: 2027-01-14/)).toBeInTheDocument();
  });

  it('약관 부칙과 처리방침 13조가 같은 시행일로 "부터 시행합니다" 를 말한다', () => {
    render(<TermsPage />);

    expect(screen.getAllByText(/2027-01-14부터 시행합니다/)).toHaveLength(2);
    expect(screen.queryByText(/2026-12-31/)).not.toBeInTheDocument();
  });
});

// 애드센스 게시자 정책의 필수 고지(제3자 광고 쿠키·웹 비콘·IP)와 처리방침 작성지침의 행태정보 항목 — 빠지면 광고 게재 자격을 잃는다.
describe('TermsPage 광고 쿠키·행태정보 고지', () => {
  it('10조가 제3자 광고 쿠키와 웹 비콘·IP 주소 수집을 고지한다', () => {
    render(<TermsPage />);

    expect(
      screen.getByRole('heading', { name: '10. 쿠키 등 자동 수집 장치와 행태정보' }),
    ).toBeInTheDocument();
    expect(
      screen.getByText(/Google과 Google이 인증한 제3자 광고 네트워크는 쿠키를 사용해/),
    ).toBeInTheDocument();
    expect(
      screen.getByText(/웹 비콘이나 IP 주소를 이용해 정보를 수집할 수 있습니다/),
    ).toBeInTheDocument();
    expect(screen.getByText(/개인정보를 광고 사업자에게 제공하지 않습니다/)).toBeInTheDocument();
    expect(
      screen.getByText(/행태정보를 수집·이용하는 사업자: Google LLC\(미국\)/),
    ).toBeInTheDocument();
  });

  it('Google·제3자 맞춤 광고 해제와 Google 의 데이터 사용 방식 안내를 새 탭 링크로 연다', () => {
    render(<TermsPage />);

    const adsSettingsLink = screen.getByRole('link', { name: 'Google 광고 설정' });
    expect(adsSettingsLink).toHaveAttribute('href', 'https://www.google.com/settings/ads');
    expect(adsSettingsLink).toHaveAttribute('target', '_blank');
    expect(adsSettingsLink).toHaveAttribute('rel', 'noopener noreferrer');

    const certifiedVendorsLink = screen.getByRole('link', {
      name: 'Google 인증 외부 광고 업체 안내',
    });
    expect(certifiedVendorsLink).toHaveAttribute(
      'href',
      'https://support.google.com/adsense/answer/94149?hl=ko',
    );
    expect(certifiedVendorsLink).toHaveAttribute('target', '_blank');
    expect(certifiedVendorsLink).toHaveAttribute('rel', 'noopener noreferrer');

    const thirdPartyOptOutLink = screen.getByRole('link', { name: 'aboutads.info' });
    expect(thirdPartyOptOutLink).toHaveAttribute('href', 'https://www.aboutads.info/choices/');
    expect(thirdPartyOptOutLink).toHaveAttribute('target', '_blank');
    expect(thirdPartyOptOutLink).toHaveAttribute('rel', 'noopener noreferrer');

    const partnerSitesLink = screen.getByRole('link', {
      name: 'Google이 파트너 사이트·앱에서 데이터를 사용하는 방식',
    });
    expect(partnerSitesLink).toHaveAttribute(
      'href',
      'https://policies.google.com/technologies/partner-sites?hl=ko',
    );
    expect(partnerSitesLink).toHaveAttribute('target', '_blank');
    expect(partnerSitesLink).toHaveAttribute('rel', 'noopener noreferrer');
  });
});

// 처리방침은 코드가 실제로 외부에 보내는 개인정보를 빠짐없이 적어야 한다(#1365) — 사업자 이름만이 아니라
// 그 사업자에게 가는 항목까지 줄마다 고정한다.
describe('TermsPage 처리 위탁·국외 이전·분석 쿠키 고지', () => {
  it('삭제한 메일 서비스 Resend 를 어느 조에도 남기지 않는다', () => {
    const { container } = render(<TermsPage />);

    expect(container.textContent).not.toContain('Resend');
  });

  it('5조가 오류 수집·이용 통계·운영 알림·백업 실행·계좌 거래내역 조회 위탁과 R2 백업 보관을 적는다', () => {
    render(<TermsPage />);
    const entrustment = within(articleOf('5. 개인정보 처리의 위탁'));

    expect(entrustment.getAllByText(/^Cloudflare — /)).toHaveLength(1);
    expect(entrustment.getByText(/^Cloudflare — .*데이터베이스 백업 보관/)).toBeInTheDocument();
    expect(entrustment.getByText(/^Sentry — 웹·서버 오류 수집 및 분석$/)).toBeInTheDocument();
    expect(entrustment.getByText(/^PostHog — 서비스 이용 통계 분석$/)).toBeInTheDocument();
    expect(entrustment.getByText(/^Slack — .*회원가입 알림에 이름·학번 포함/)).toBeInTheDocument();
    expect(entrustment.getByText(/^GitHub — 데이터베이스 백업 작업 실행/)).toBeInTheDocument();
    expect(
      entrustment.getByText(
        /^Bank API\(bankapi\.co\.kr\) — .*계좌번호·계좌 비밀번호·예금주 생년월일 전달/,
      ),
    ).toBeInTheDocument();
  });

  it('6조가 Cloudflare·Vercel·Sentry·PostHog·Slack·GitHub 로 이전되는 항목을 줄마다 적는다', () => {
    render(<TermsPage />);
    const transfer = within(articleOf('6. 개인정보의 국외 이전'));

    expect(transfer.getByText(/^Vercel Inc\.\(미국\) \/ 연락처: [^ ]+ \/ 이전 항목:/)).toBeInTheDocument();
    expect(
      transfer.getByText(
        /^Functional Software, Inc\.\(Sentry, 미국\) \/ 연락처: [^ ]+ \/ 이전 항목: .*접속 IP 대역 일부.*보유·이용기간: 수집 후 30일이 지나면 삭제됩니다$/,
      ),
    ).toBeInTheDocument();
    expect(
      transfer.getByText(
        /^PostHog, Inc\.\(미국\) \/ 연락처: [^ ]+ \/ 이전 항목: .*역할·학년·단과대학.*IP 주소, IP 주소로 추정한 위치 \/ 이전 목적:.*보유·이용기간: 이용 기록\(이벤트\)은 수집 후 1년이 지나면 삭제되며, 회원 식별번호에 연결된 사용자 정보\(역할·학년·단과대학, 브라우저·기기 정보, 최초 방문 주소 등\)는 위탁계약 종료 시까지 보관됩니다$/,
      ),
    ).toBeInTheDocument();
    expect(
      transfer.getByText(
        /^Slack Technologies, LLC\(미국\) \/ 연락처: [^ ]+ \/ 이전 항목: 회원가입 알림의 이름·학번.*보유·이용기간: 운영팀이 따로 삭제하지 않으며, 무료 워크스페이스 정책에 따라 1년이 지난 메시지는 Slack이 순차 삭제합니다$/,
      ),
    ).toBeInTheDocument();
    expect(transfer.getAllByText(/^Cloudflare, Inc\./)).toHaveLength(1);
    expect(
      transfer.getByText(
        /^Cloudflare, Inc\.\(미국\) \/ 연락처: [^ ]+ \/ 이전 항목: 업로드 파일·데이터베이스 백업에 포함된 개인정보, 파일 요청 시 IP 주소·브라우저 정보.* \/ 이전 목적: 파일 저장·전송\(CDN\)·보안, AI 동아리 추천 \/ 보유·이용기간: 업로드 파일은 위탁계약 종료 시까지 보관되고, 데이터베이스 백업은 생성 후 30일이 지나면 삭제되며/,
      ),
    ).toBeInTheDocument();
    expect(transfer.queryByText(/구체적인 기간은 .*의 정책에 따릅니다/)).not.toBeInTheDocument();
    expect(
      transfer.getByText(
        /^GitHub, Inc\.\(미국\) \/ 연락처: [^ ]+ \/ 이전 항목: .* \/ 이전 일시: 매일 04시 15분 이후 하루 한 번 실행되는 정기 백업/,
      ),
    ).toBeInTheDocument();
  });

  it('6조가 이전받는 자마다 각 사 처리방침의 개인정보 문의 연락처를 적는다', () => {
    render(<TermsPage />);
    const transfer = within(articleOf('6. 개인정보의 국외 이전'));
    const contactByRecipient = [
      ['Cloudflare, Inc.(미국)', 'privacyquestions@cloudflare.com'],
      ['Vercel Inc.(미국)', 'privacy@vercel.com'],
      ['Functional Software, Inc.(Sentry, 미국)', 'compliance@sentry.io'],
      ['PostHog, Inc.(미국)', 'privacy@posthog.com'],
      ['Slack Technologies, LLC(미국)', 'privacy@slack.com'],
      ['GitHub, Inc.(미국)', 'privacy@github.com'],
    ];

    for (const [recipient, contactEmail] of contactByRecipient) {
      expect(
        transfer.getByText((text) => text.startsWith(`${recipient} / 연락처: ${contactEmail} / 이전 항목:`)),
      ).toBeInTheDocument();
    }
    for (const transferItem of transfer.getAllByRole('listitem')) {
      expect(transferItem.textContent).toMatch(/ \/ 연락처: \S+@\S+ \/ 이전 항목:/);
    }
  });

  it('6조 도입부가 R2 백업의 국외 저장·Bank API 의 국외 경유·이전 일시 예외를, 끝 문단이 거부 방법을 말한다', () => {
    render(<TermsPage />);
    const transfer = within(articleOf('6. 개인정보의 국외 이전'));

    expect(
      transfer.getByText(
        /Cloudflare R2는 한국 내 저장 위치를 지정할 수 없어 업로드 파일과 데이터베이스 백업에 포함된 개인정보가 국외 데이터센터에 저장될 수 있습니다\./,
      ),
    ).toBeInTheDocument();
    expect(transfer.queryByText(/국외 서버를 경유할 수 있습니다/)).not.toBeInTheDocument();
    expect(
      transfer.queryByText(/국외 데이터센터에 저장될 수 있으며, 위탁계약 종료 시까지 보관됩니다/),
    ).not.toBeInTheDocument();
    expect(
      transfer.getByText(
        /업로드 파일은 이용자가 올릴 때, 데이터베이스 백업은 매일 04시 15분 이후 하루 한 번 실행되는 정기 백업과 수동 백업 때 Cloudflare R2에 업로드됩니다/,
      ),
    ).toBeInTheDocument();
    expect(
      transfer.getByText(
        /Bank API는 Google Cloud Platform에서 운영되어 .*국외 서버를 거칠 수 있으며/,
      ),
    ).toBeInTheDocument();
    expect(transfer.getByText(/따로 적은 경우를 빼고 서비스 이용 시점에/)).toBeInTheDocument();
    expect(
      transfer.getByText(/이전 거부를 요청할 수 있으며, 이 경우 서비스 이용이 제한될 수 있습니다/),
    ).toBeInTheDocument();
  });

  it('10조가 PostHog 분석 쿠키·브라우저 저장소와 마지막 방문 후 1년 유지를 고지한다', () => {
    render(<TermsPage />);
    const cookies = within(articleOf('10. 쿠키 등 자동 수집 장치와 행태정보'));

    expect(
      cookies.getByText(
        /PostHog가 이용자 브라우저에 ph_로 시작하는 쿠키와 브라우저 저장소\(localStorage·sessionStorage\)/,
      ),
    ).toBeInTheDocument();
    expect(cookies.getByText(/쿠키는 마지막 방문 후 1년간 유지됩니다/)).toBeInTheDocument();
    expect(cookies.getByText(/6\. 개인정보의 국외 이전 항목과 같고/)).toBeInTheDocument();
  });

  it('3조가 파기 뒤 DB 백업 30일·Slack 가입 알림 약 1년 잔존과 그 밖은 6조 보유기간을 따름을 적는다', () => {
    render(<TermsPage />);
    const retention = within(articleOf('3. 개인정보의 보유 및 이용 기간'));

    expect(
      retention.getByText(
        /^파기 전에 만들어진 데이터베이스 백업에는 백업 생성 후 30일 동안 해당 개인정보가 남을 수 있으며, 운영 알림\(Slack\)으로 보낸 회원가입 알림\(이름·학번\)은 약 1년 동안 남을 수 있습니다\. 그 밖에 국외 이전 사업자에 보관되는 정보는 6\. 개인정보의 국외 이전 항목에 적은 보유·이용기간을 따릅니다\.$/,
      ),
    ).toBeInTheDocument();
  });

  it('1조가 회비 거래내역 조회 때 받는 계좌 비밀번호·생년월일을 저장하지 않는다고 적는다', () => {
    render(<TermsPage />);
    const collected = within(articleOf('1. 수집하는 개인정보 항목'));

    expect(
      collected.getByText(
        /^동아리 회비 계좌 관리\(운영진\): .*계좌 비밀번호와 예금주 생년월일\(주민등록번호 앞 6자리 — 조회에만 쓰고 저장하지 않음\)/,
      ),
    ).toBeInTheDocument();
  });
});

// 동아리 등록 신청(설계 스펙 §9) — 총동연 공동 운영(결정 D6)과 신청 명단(신청자에게서 받는 제3자 정보)의 수집·목적·보유·출처 고지.
describe('TermsPage 동아리 등록 신청·총동연 공동 운영 고지', () => {
  it('처리방침 서문이 총동아리연합회와의 공동 운영과 총동연 담당자의 열람 범위를 밝힌다', () => {
    render(<TermsPage />);

    expect(
      screen.getByText(
        /두잉은 두잉 운영팀이 대구대학교 총동아리연합회와 협력하여 공동으로 운영합니다\. 총동아리연합회 담당자는 동아리 등록 심사, 동아리·모집·회비·시설 예약 관리, 회원 관리, 1:1 문의와 신고 처리에 필요한 범위에서 개인정보를 열람·처리하며, 그 항목은 4\. 개인정보의 제3자 제공에 적었습니다\./,
      ),
    ).toBeInTheDocument();
  });

  it('이용약관 제1조의 운영자 표기도 공동 운영으로 맞추고, 예전 "학생들이 자율적으로 운영" 표기는 없다', () => {
    render(<TermsPage />);
    const purpose = within(articleOf('제1조 (목적)'));

    expect(
      purpose.getByText(/두잉은 두잉 운영팀이 대구대학교 총동아리연합회와 협력하여 공동으로 운영하는 서비스입니다\./),
    ).toBeInTheDocument();
    expect(purpose.queryByText(/학생들이 자율적으로 운영하는/)).not.toBeInTheDocument();
  });

  it('상단 안내 배너도 공동 운영으로 맞추고, 예전 "대구대학교 학생들이 운영하는 서비스" 표기는 페이지 어디에도 없다', () => {
    render(<TermsPage />);
    const bannerEmphasis = screen.getByText('두잉 운영팀과 대구대학교 총동아리연합회가 함께 운영하는 서비스', {
      selector: 'strong',
    });

    expect(bannerEmphasis.parentElement?.textContent).toBe(
      '두잉은 두잉 운영팀과 대구대학교 총동아리연합회가 함께 운영하는 서비스입니다.',
    );
    expect(document.body.textContent).not.toContain('대구대학교 학생들이 운영하는 서비스');
  });

  it('1조가 등록 신청으로 받는 항목과, 신청자가 아닌 분의 정보는 신청자에게서 받는다는 점을 적는다', () => {
    render(<TermsPage />);
    const collected = within(articleOf('1. 수집하는 개인정보 항목'));

    expect(
      collected.getByText(
        /^동아리 등록 신청: 동아리 정보·회칙, 신청자가 적은 회원 명단\(이름·학번·학과·전화번호, 임원은 직책 포함\)과 지도교수 정보\(이름·소속\)\. 단과대 동아리는 명단 대신 회원 수만 받으며 지도교수 정보는 선택입니다\. 신청자가 아닌 분의 정보는 신청자에게서 받습니다\.$/,
      ),
    ).toBeInTheDocument();
  });

  it('2조가 등록 신청 심사와 결과 안내를 목적으로 적는다', () => {
    render(<TermsPage />);
    const purposes = within(articleOf('2. 개인정보의 수집·이용 목적'));

    expect(
      purposes.getByText(/^동아리 등록 신청 심사\(회원·임원·지도교수 요건 확인\)와 결과 안내, 동아리 등록·현황 확인을 위한 회원 명단의 학교 제출$/),
    ).toBeInTheDocument();
  });

  it('3조가 명단·임원·지도교수 정보의 처리 후 45일 보관·파기, 남기는 동아리 기록, 백업 잔존을 한 줄로 적는다', () => {
    render(<TermsPage />);
    const retention = within(articleOf('3. 개인정보의 보유 및 이용 기간'));

    expect(
      retention.getByText(
        /^동아리 등록 신청의 회원 명단·임원·지도교수 정보는 심사가 끝난 뒤\(승인·반려·취소\) 45일 동안 보관하고 파기합니다\. 동아리 정보·회칙·처리 결과·반려 사유·회원 수와 신청 기록\(신청자의 회원 식별번호, 신청 일시, 종교 동아리의 별도 동의 여부\)은 동아리 기록으로 계속 보관합니다\. 신청자의 이름·학번은 회원 탈퇴 시 첫 항목의 기간에 따라 파기합니다\. 파기 전에 만들어진 데이터베이스 백업에는 백업 생성 후 30일 동안 암호화된 상태로 남을 수 있습니다\.$/,
      ),
    ).toBeInTheDocument();
  });

  it('7조가 신청 명단에 든 분의 수집 출처·목적 확인과 처리정지 요구권을 알린다', () => {
    render(<TermsPage />);
    const rights = within(articleOf('7. 정보주체의 권리·의무 및 행사방법'));

    expect(
      rights.getByText(
        /^신청자가 제출한 명단에 포함된 분은 수집 출처와 처리 목적을 알려 달라고 하거나 처리정지·삭제를 요구할 수 있고, 동의한 경우 그 동의를 철회할 수 있습니다\.$/,
      ),
    ).toBeInTheDocument();
  });

  it('11조가 총동아리연합회가 받은 개인정보 요청의 처리 방법을 적는다', () => {
    render(<TermsPage />);
    const officer = within(articleOf('11. 개인정보 보호책임자 및 문의'));

    expect(
      officer.getByText(
        /^대구대학교 총동아리연합회가 받은 개인정보 요청은 운영팀에 전달되어 함께 처리합니다\. 빠른 처리를 위해 위 이메일로 보내 주세요\.$/,
      ),
    ).toBeInTheDocument();
  });

  it('2조·4조가 명단의 처리 근거와, 총동아리연합회·대구대학교에 무엇을 왜 언제까지 제공하는지 적는다', () => {
    render(<TermsPage />);
    expect(within(articleOf('2. 개인정보의 수집·이용 목적')).getByText(/정당한 이익\(같은 항 제6호\)을 근거로 처리합니다/)).toBeInTheDocument();

    const provision = within(articleOf('4. 개인정보의 제3자 제공'));
    const recipients = provision.getAllByRole('listitem').map((item) => item.textContent ?? '');
    expect(recipients.map((text) => text.split(/\(| — /)[0])).toEqual([
      '대구대학교 총동아리연합회',
      '대구대학교 총동아리연합회',
      '대구대학교',
      '대구대학교',
    ]);
    // 총동연·학교가 실제로 보는 항목이 빠지지 않는지 — 관리자 응답·시설 제출 CSV 열과 맞춘 값이다.
    const requiredItems = [
      ['전화번호와 임원 직책', '지도교수의 이름·소속'],
      ['휴대전화번호', '마지막 로그인', '지원서 답변', '입금자명', '예금주명', '시설 예약', '문의·신고'],
      ['대표 연락처', '사용 시설·일시'],
      ['학년', '직책', '등록 신청 명단에 적힌 분의 이름·학번·학과·전화번호'],
    ];
    requiredItems.forEach((items, index) => items.forEach((item) => expect(recipients[index]).toContain(item)));
    for (const text of recipients) {
      expect(text).toMatch(/이용 목적: .+ \/ 제공 항목: .+ \/ 보유·이용 기간: .+/);
    }
    expect(provision.getByText(/종교 동아리의 등록 신청 명단은 신청자가 명단에 적힌 분마다 받은 별도 동의를 근거로 제공합니다/)).toBeInTheDocument();
  });
});

// 카카오 로그인 연결은 선택 기능이지만, 받는 항목(회원번호·닉네임)은 켜기 전에 처리방침에 실려 있어야 한다.
describe('TermsPage 카카오 로그인 연결 고지', () => {
  it('카카오 로그인 연결의 수집 항목·목적·보유 기간을 적는다', () => {
    render(<TermsPage />);

    expect(
      within(articleOf('1. 수집하는 개인정보 항목')).getByText(
        '카카오 로그인(선택, 카카오 로그인을 시도한 경우): 카카오 회원번호, 카카오 닉네임 — 카카오로부터 받습니다. 회원번호는 계정에 연결한 경우에만 저장하고, 닉네임은 연결할 계정을 확인하는 화면에만 쓰고 서버에 저장하지 않습니다.',
      ),
    ).toBeInTheDocument();
    // 서버는 연결을 끝내지 않은 사람의 회원번호·닉네임도 받는다 — 받는 범위를 연결한 회원으로 좁혀 적지 않는다.
    expect(screen.queryByText(/연결한 회원에 한함/)).not.toBeInTheDocument();
    expect(
      within(articleOf('2. 개인정보의 수집·이용 목적')).getByText('카카오 계정을 이용한 로그인'),
    ).toBeInTheDocument();
    expect(
      within(articleOf('3. 개인정보의 보유 및 이용 기간')).getByText(
        '카카오 회원번호는 연결을 해제하거나 탈퇴하면 바로 지웁니다.',
      ),
    ).toBeInTheDocument();
  });
});

// AI 동아리 추천은 회원이 적은 글이 국외 AI 로 나간다 — 켜기 전에 처리방침에 실려 있어야 한다(보호법 28조의8, 작성지침 2026.4 부록 1).
describe('TermsPage AI 동아리 추천 고지', () => {
  it('받는 항목·목적과 근거·보유 기간을 적고, 저장하지 않으며 민감정보를 적지 말라고 알린다', () => {
    render(<TermsPage />);

    expect(
      within(articleOf('1. 수집하는 개인정보 항목')).getByText(
        /^AI 동아리 추천\(선택, 이용한 경우\): 고른 활동과 질문의 답, 직접 적은 문장\(50자 이내\) — .*저장하지 않습니다\. 건강·종교 같은 민감정보와 이름·연락처는 적지 않도록 안내하며, 직접 적은 문장에 든 전화번호·이메일·학번 형식의 내용은 지운 뒤 처리합니다\. 회원의 단과대학·학과와 가입·지원한 동아리는 두잉 서버에서 추천할 곳을 고르는 데만 쓰고 AI로 보내지 않습니다\.$/,
      ),
    ).toBeInTheDocument();
    const purpose = within(articleOf('2. 개인정보의 수집·이용 목적'));
    expect(purpose.getByText(/^회원이 요청한 AI 동아리 추천\(.*가입·지원 심사에 쓰지 않습니다\)$/)).toBeInTheDocument();
    expect(purpose.getByText(/AI 동아리 추천에서 고르거나 적은 내용은 .*제15조 제1항 제4호/)).toBeInTheDocument();
    expect(
      within(articleOf('3. 개인정보의 보유 및 이용 기간')).getByText(
        'AI 동아리 추천에서 고르거나 적은 내용과 추천 결과는 추천이 끝나면 두잉 서버에 남기지 않습니다.',
      ),
    ).toBeInTheDocument();
  });

  it('Cloudflare 위탁과 국외 이전의 항목·시점·근거·학습에 쓰지 않음·이전되지 않는 방법을 적는다', () => {
    render(<TermsPage />);

    expect(
      within(articleOf('5. 개인정보 처리의 위탁')).getByText(/^Cloudflare — .*AI 동아리 추천 처리\(Workers AI\)$/),
    ).toBeInTheDocument();
    const transfer = within(articleOf('6. 개인정보의 국외 이전'));
    expect(
      transfer.getByText(/추천을 요청할 때 .*Cloudflare로 전송되며, 미국을 비롯해 Cloudflare 데이터센터가 있는 국가에서 처리될 수 있습니다\. 처리하는 국가는 요청마다 달라질 수 있습니다\. .*제28조의8 제1항 제3호 가목/),
    ).toBeInTheDocument();
    expect(
      transfer.getByText(
        /^Cloudflare, Inc\..*AI 동아리 추천에서 고른 답·직접 적은 문장\(회원의 이름·학번·회원 식별번호·IP 주소는 함께 보내지 않음\).*AI 학습에 쓰지 않고, 법적 의무 등 제한된 예외를 빼고는 보관하지 않는다고 밝히고 있습니다$/,
      ),
    ).toBeInTheDocument();
    expect(transfer.getByText(/AI 동아리 추천을 이용하지 않으면 .*이전되지 않으며, 다른 기능은 그대로/)).toBeInTheDocument();
  });

  it('7조가 추천 결과가 부적절하거나 사실과 다를 때 알리는 방법을 적는다', () => {
    render(<TermsPage />);

    expect(
      within(articleOf('7. 정보주체의 권리·의무 및 행사방법')).getByText(
        /AI 동아리 추천의 결과가 부적절하거나 사실과 다르면 아래 연락처로 알려 주세요/,
      ),
    ).toBeInTheDocument();
  });
});

// 회비 청구·납부 화면은 동아리에서 나간 사람의 이름·학번도 보인다 — "가입한 동아리"만 적으면 나간 뒤에도 보이는지 알 수 없다.
describe('TermsPage 나간 부원의 회비 내역 열람 고지', () => {
  it('4조가 동아리에서 나간 뒤에도 그 동아리 운영진이 볼 수 있는 항목과 목적을 적는다', () => {
    render(<TermsPage />);

    expect(
      within(articleOf('4. 개인정보의 제3자 제공')).getByText(
        /동아리에서 나가거나 명단에서 빠진 뒤에도 가입했던 동아리의 운영진은 회비 정산을 위해 이름·학번과 그 동아리의 회비 청구·납부 내역, 입금자명을 열람할 수 있습니다\./,
      ),
    ).toBeInTheDocument();
  });

  // 회원 파기 잡(PiiRetentionJob)은 회비 기록과 입금자명을 지우지 않는다 — 45일 뒤 파기한다는 첫 항목의 예외로 적어야 한다.
  it('3조가 회비 기록과 입금자명은 동아리 회계 기록으로 계속 보관한다고 적는다', () => {
    render(<TermsPage />);

    expect(
      within(articleOf('3. 개인정보의 보유 및 이용 기간')).getByText(
        '회비 청구·납부 내역과 회비 계좌 거래내역·장부는 동아리 회계 기록으로 계속 보관합니다. 회원의 이름·학번은 회원 탈퇴 시 첫 항목의 기간에 따라 파기하지만, 거래내역과 장부에 적힌 입금자명은 남습니다.',
      ),
    ).toBeInTheDocument();
  });
});

describe('TermsPage 비회원 재학생 인증', () => {
  it('수집 항목·목적·보유 기간을 각 조에 추가 날짜와 함께 적는다', () => {
    render(<TermsPage />);

    const addedItem = /비회원 재학생 인증.*2026-12-28 추가/;
    expect(within(articleOf('1. 수집하는 개인정보 항목')).getByText(addedItem)).toHaveTextContent('영수증 사진, 총회 현장 사진');
    expect(within(articleOf('2. 개인정보의 수집·이용 목적')).getByText(addedItem)).toHaveTextContent('재학생 확인');
    expect(within(articleOf('3. 개인정보의 보유 및 이용 기간')).getByText(addedItem)).toHaveTextContent(
      '학생증·영수증·총회 현장 사진은 승인·거절 즉시 삭제하고, 처리되지 않은 사진과 이름·학번, 인증·택시팟 이용 기록은 신청 7일 뒤 자동 삭제합니다.',
    );
  });

  it('졸업생 후원의 수집 항목·목적·보유 기간도 적는다', () => {
    render(<TermsPage />);

    const addedItem = /비회원 졸업생 후원.*2026-12-28 추가/;
    expect(within(articleOf('1. 수집하는 개인정보 항목')).getByText(addedItem)).toHaveTextContent('이름, 연락처');
    expect(within(articleOf('2. 개인정보의 수집·이용 목적')).getByText(addedItem)).toHaveTextContent('이름만 보입니다');
    expect(within(articleOf('3. 개인정보의 보유 및 이용 기간')).getByText(addedItem)).toHaveTextContent('7일 뒤 자동 삭제');
  });
});
