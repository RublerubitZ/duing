import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { setupServer } from 'msw/node';
import { http, HttpResponse } from 'msw';
import { createApiClient } from '../src/client';

const server = setupServer();

beforeAll(() => server.listen({ onUnhandledRequest: 'error' }));
afterEach(() => server.resetHandlers());
afterAll(() => server.close());

const client = createApiClient({ baseUrl: 'http://localhost:8080/api/v1', authTransport: 'cookie' });

describe('assembly', () => {
  it('재학생 인증은 쿠키를 싣고 multipart 로 이름·학번·방향·교통수단·동의·사진을 보내고, 없는 현장 사진은 싣지 않는다', async () => {
    let submitted: FormData | null = null;
    let credentials: RequestCredentials | null = null;
    server.use(
      http.post('*/assembly/verification', async ({ request }) => {
        credentials = request.credentials;
        submitted = await request.formData();
        return HttpResponse.json(
          { ok: true, data: { status: 'PENDING', recoveryCode: 'ABCD-EFGH-2345' }, message: null },
          { status: 201 },
        );
      }),
    );

    const result = await client.assembly.verification.submit({
      name: '홍길동',
      studentId: '20201234',
      direction: 'TO_HOME',
      transport: 'TRAIN',
      studentCardPhoto: new Blob(['jpeg'], { type: 'image/jpeg' }),
      receiptPhoto: new Blob(['jpeg'], { type: 'image/jpeg' }),
      venuePhoto: null,
    });

    expect(result.recoveryCode).toBe('ABCD-EFGH-2345');
    expect(credentials).toBe('include');
    const fields = Object.fromEntries(submitted ?? []);
    expect(fields).toMatchObject({ name: '홍길동', studentId: '20201234', direction: 'TO_HOME', transport: 'TRAIN', consent: 'true' });
    expect(fields.studentCardPhoto).toMatchObject({ name: 'student-card.jpg', type: 'image/jpeg' });
    expect(fields.receiptPhoto).toMatchObject({ name: 'receipt.jpg', type: 'image/jpeg' });
    expect(fields).not.toHaveProperty('venuePhoto');
  });

  it('인증 삭제는 방향을 쿼리로 보낸다', async () => {
    let direction: string | null = null;
    server.use(
      http.delete('*/assembly/verification/me', ({ request }) => {
        direction = new URL(request.url).searchParams.get('direction');
        return new HttpResponse(null, { status: 204 });
      }),
    );
    await client.assembly.verification.remove('TO_SCHOOL');
    expect(direction).toBe('TO_SCHOOL');
  });

  it('미인증 403 은 세션 갱신을 부르지 않고 코드와 함께 그대로 올라온다', async () => {
    // refresh 핸들러가 없어, 갱신을 부르면 onUnhandledRequest: 'error' 로 드러난다.
    server.use(
      http.delete('*/assembly/taxi-pots/3/participation', () =>
        HttpResponse.json(
          { ok: false, data: null, message: '인증 필요', code: 'ASSEMBLY_VERIFICATION_REQUIRED' },
          { status: 403 },
        ),
      ),
    );
    await expect(client.assembly.taxiPots.cancel(3)).rejects.toMatchObject({
      status: 403,
      code: 'ASSEMBLY_VERIFICATION_REQUIRED',
    });
  });

  it('후원은 이름·연락처·동의를 보내고, 취소는 sponsorship 을 지운다', async () => {
    let sponsorBody: unknown = null;
    let cancelled = false;
    server.use(
      http.post('*/assembly/taxi-pots/3/sponsor', async ({ request }) => {
        sponsorBody = await request.json();
        return HttpResponse.json({ ok: true, data: { id: 3, role: 'SPONSOR' }, message: null });
      }),
      http.delete('*/assembly/taxi-pots/3/sponsorship', () => {
        cancelled = true;
        return new HttpResponse(null, { status: 204 });
      }),
    );
    await client.assembly.taxiPots.sponsor(3, { name: '김졸업', contact: '010-1234-5678' });
    await client.assembly.taxiPots.cancelSponsorship(3);
    expect(sponsorBody).toEqual({ name: '김졸업', contact: '010-1234-5678', consent: true });
    expect(cancelled).toBe(true);
  });
});
