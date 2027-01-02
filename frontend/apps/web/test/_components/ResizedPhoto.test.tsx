import { fireEvent, render, screen } from '@testing-library/react';
import { renderToString } from 'react-dom/server';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ResizedPhoto } from '@/app/_components/ResizedPhoto';

const PHOTO = 'https://files.duings.com/photos/a.jpg';
const resizedUrl = (photoUrl: string, width: number) =>
  `/_next/image?url=${encodeURIComponent(photoUrl)}&w=${width}&q=75`;

describe('ResizedPhoto — 업로드 사진을 줄여 받기', () => {
  afterEach(() => vi.restoreAllMocks());

  it('운영 사진은 지정한 폭 한 장만 줄여 받는다 — 기기마다 다른 폭을 고르게 하면 무료 변환 한도를 더 쓴다', () => {
    render(<ResizedPhoto photoUrl={PHOTO} resizeWidth={1080} alt="공연" />);

    const photo = screen.getByAltText('공연');
    expect(photo).toHaveAttribute('src', resizedUrl(PHOTO, 1080));
    expect(photo).not.toHaveAttribute('srcset');
  });

  it('줄인 사진이 실패하면(한도 초과 402·5xx) 원본으로 한 번 되돌아가고, 원본까지 실패했을 때만 호출처에 알린다', () => {
    const handleError = vi.fn();
    render(<ResizedPhoto photoUrl={PHOTO} resizeWidth={640} alt="공연" onError={handleError} />);

    fireEvent.error(screen.getByAltText('공연'));
    expect(screen.getByAltText('공연')).toHaveAttribute('src', PHOTO);
    expect(handleError).not.toHaveBeenCalled();

    fireEvent.error(screen.getByAltText('공연'));
    expect(screen.getByAltText('공연')).toHaveAttribute('src', PHOTO);
    expect(handleError).toHaveBeenCalledTimes(1);
  });

  it('하이드레이션 전에 이미 실패한 서버 HTML 사진도 원본으로 되돌린다 — React 는 그 error 를 다시 알리지 않는다', () => {
    const photo = <ResizedPhoto photoUrl={PHOTO} resizeWidth={1080} alt="공연" />;
    const container = document.createElement('div');
    container.innerHTML = renderToString(photo);
    document.body.appendChild(container);
    expect(container.querySelector('img')).toHaveAttribute('src', resizedUrl(PHOTO, 1080));
    vi.spyOn(HTMLImageElement.prototype, 'complete', 'get').mockReturnValue(true);

    render(photo, { container, hydrate: true });

    expect(screen.getByAltText('공연')).toHaveAttribute('src', PHOTO);
  });

  it('다른 사진으로 바뀌면 앞 사진의 실패를 이어받지 않고 다시 줄여 받는다', () => {
    const nextPhoto = 'https://files.duings.com/photos/b.jpg';
    const { rerender } = render(<ResizedPhoto photoUrl={PHOTO} resizeWidth={640} alt="공연" />);
    fireEvent.error(screen.getByAltText('공연'));

    rerender(<ResizedPhoto photoUrl={nextPhoto} resizeWidth={640} alt="공연" />);

    expect(screen.getByAltText('공연')).toHaveAttribute('src', resizedUrl(nextPhoto, 640));
  });

  it.each([
    ['개발 버킷', 'https://pub-abc.r2.dev/a.jpg'],
    ['로컬 저장소', 'http://localhost:8080/files/a.jpg'],
    ['상대 경로', 'photos/a.jpg'],
    ['이름이 비슷한 다른 호스트', 'https://files.duings.com.example.com/a.jpg'],
  ])('최적화기가 받지 않는 주소(%s)는 원본 그대로 쓴다', (_label, photoUrl) => {
    render(<ResizedPhoto photoUrl={photoUrl} resizeWidth={1080} alt="공연" />);

    expect(screen.getByAltText('공연')).toHaveAttribute('src', photoUrl);
  });

  it('줄일 폭을 주지 않으면 원본을 쓴다', () => {
    render(<ResizedPhoto photoUrl={PHOTO} alt="공연" />);

    expect(screen.getByAltText('공연')).toHaveAttribute('src', PHOTO);
  });
});
