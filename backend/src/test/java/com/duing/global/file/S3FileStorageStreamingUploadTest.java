package com.duing.global.file;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import java.io.ByteArrayInputStream;
import java.io.FilterInputStream;
import java.io.IOException;
import java.io.InputStream;
import java.net.URI;
import java.util.ArrayDeque;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.Queue;
import java.util.Random;
import java.util.TreeMap;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.mock.web.MockMultipartFile;
import software.amazon.awssdk.auth.credentials.AwsBasicCredentials;
import software.amazon.awssdk.auth.credentials.StaticCredentialsProvider;
import software.amazon.awssdk.http.ExecutableHttpRequest;
import software.amazon.awssdk.http.HttpExecuteRequest;
import software.amazon.awssdk.http.HttpExecuteResponse;
import software.amazon.awssdk.http.SdkHttpClient;
import software.amazon.awssdk.http.SdkHttpResponse;
import software.amazon.awssdk.regions.Region;
import software.amazon.awssdk.services.s3.S3Client;
import software.amazon.awssdk.services.s3.S3Configuration;

/**
 * 업로드 본문 스트리밍 — 실제 S3Client(서명·체크섬·재시도)에 전송 계층만 가짜로 끼워, 나가는 요청을 그대로 본다.
 * 서명 방식은 프로토콜마다 달라 운영(R2)과 같은 https 엔드포인트를 쓴다.
 */
class S3FileStorageStreamingUploadTest {

    // 재시도마다·요청마다 달라지는 값 — 비교에서 뺀다. User-Agent 에는 본문 종류(bytes/stream) 표식이 들어간다.
    private static final List<String> PER_REQUEST_HEADERS =
            List.of("Authorization", "X-Amz-Date", "amz-sdk-invocation-id", "amz-sdk-request", "User-Agent");

    // aws-chunked 조각(128KB)으로 나누어떨어지지 않고, SDK 가 Expect: 100-continue 를 붙이는 1MB 를 넘는 크기.
    private static final byte[] CONTENT = new byte[1_200_001];

    static {
        new Random(42).nextBytes(CONTENT);
    }

    private final FakeTransport transport = new FakeTransport();
    private final S3FileStorageService service = new S3FileStorageService(
            S3Client.builder()
                    .endpointOverride(URI.create("https://account.r2.example.com"))
                    .region(Region.of("auto"))
                    .credentialsProvider(StaticCredentialsProvider.create(AwsBasicCredentials.create("ak", "sk")))
                    .serviceConfiguration(S3Configuration.builder().pathStyleAccessEnabled(true).build())
                    .httpClient(transport)
                    .build(),
            new S3StorageProperties("https://account.r2.example.com", "auto", "ak", "sk", "duing",
                    "https://files.duing.app"));

    @Test
    @DisplayName("파일을 배열로 읽지 않고 보내도 헤더와 본문은 배열로 보낼 때와 같다")
    void streamedRequestIsIdenticalToByteArrayRequest() {
        DiskLikeFile file = new DiskLikeFile(CONTENT);

        service.upload(file, "club/cover", "image/png");
        service.uploadBytes("club/cover/same.png", CONTENT, "image/png");

        assertThat(transport.headers.get(0)).isEqualTo(transport.headers.get(1));
        assertThat(transport.headers.get(0))
                .containsEntry("x-amz-content-sha256", List.of("STREAMING-UNSIGNED-PAYLOAD-TRAILER"))
                .containsEntry("x-amz-decoded-content-length", List.of(String.valueOf(CONTENT.length)))
                .containsEntry("Content-Type", List.of("image/png"));
        assertThat(transport.bodies.get(0)).isEqualTo(transport.bodies.get(1));
        assertThat(file.openStreams).isZero();
    }

    @Test
    @DisplayName("본문을 보내다 연결이 끊기면 본문 전체를 처음부터 다시 보낸다")
    void resendsWholeBodyAfterConnectionReset() {
        DiskLikeFile file = new DiskLikeFile(CONTENT);
        transport.failures.add(new Failure(150_000, null));

        service.upload(file, "club/cover", "image/png");

        assertRetriedWithWholeBody(file);
    }

    @Test
    @DisplayName("저장소가 503 으로 답하면 본문 전체를 처음부터 다시 보낸다")
    void resendsWholeBodyAfterServiceUnavailable() {
        DiskLikeFile file = new DiskLikeFile(CONTENT);
        transport.failures.add(new Failure(Integer.MAX_VALUE, 503));

        service.upload(file, "club/cover", "image/png");

        assertRetriedWithWholeBody(file);
    }

    private void assertRetriedWithWholeBody(DiskLikeFile file) {
        service.uploadBytes("club/cover/same.png", CONTENT, "image/png");
        assertThat(transport.bodies).hasSize(3);
        assertThat(transport.bodies.get(1)).isEqualTo(transport.bodies.get(2));
        assertThat(transport.headers.get(1)).isEqualTo(transport.headers.get(2));
        assertThat(file.openStreams).isZero();
    }

    @Test
    @DisplayName("재시도까지 모두 실패하면 업로드 실패로 끝나고 연 파일은 모두 닫힌다")
    void closesEveryStreamWhenAllAttemptsFail() {
        DiskLikeFile file = new DiskLikeFile(CONTENT);
        for (int attempt = 0; attempt < 10; attempt++) {
            transport.failures.add(new Failure(150_000, null));
        }

        assertThatThrownBy(() -> service.upload(file, "club/cover", "image/png"))
                .isInstanceOf(IllegalStateException.class)
                .hasMessage("S3 Storage 업로드에 실패했습니다.");
        assertThat(transport.bodies).hasSizeGreaterThan(1);
        assertThat(file.openStreams).isZero();
    }

    @Test
    @DisplayName("파일을 열지 못하면 파일 읽기 실패로 끝나고 객체를 저장하지 않는다")
    void failsWhenFileCannotBeOpened() {
        DiskLikeFile file = new DiskLikeFile(CONTENT) {
            @Override
            public InputStream getInputStream() throws IOException {
                throw new IOException("temp file is gone");
            }
        };

        assertThatThrownBy(() -> service.upload(file, "club/cover", "image/png"))
                .isInstanceOf(IllegalStateException.class)
                .hasMessage("파일을 읽지 못했습니다.")
                .hasCauseInstanceOf(IOException.class);
        assertThat(transport.accepted).isZero();
    }

    @Test
    @DisplayName("파일이 알려진 크기보다 짧으면 잘린 채 저장하지 않고 실패한다")
    void failsWhenFileIsShorterThanDeclaredSize() {
        DiskLikeFile file = new DiskLikeFile(CONTENT) {
            @Override
            public long getSize() {
                return CONTENT.length + 1L;
            }
        };

        assertThatThrownBy(() -> service.upload(file, "club/cover", "image/png"))
                .isInstanceOf(IllegalStateException.class);
        assertThat(transport.accepted).isZero();
        assertThat(file.openStreams).isZero();
    }

    /** Tomcat 이 디스크에 둔 멀티파트처럼 부를 때마다 새 스트림을 연다(되감기 불가). 통째로 읽으면 실패시킨다. */
    private static class DiskLikeFile extends MockMultipartFile {

        private final byte[] content;
        int openStreams;

        DiskLikeFile(byte[] content) {
            super("file", "p.png", "image/png", content);
            this.content = content;
        }

        @Override
        public byte[] getBytes() {
            throw new AssertionError("파일 전체를 힙에 올리면 안 된다");
        }

        @Override
        public InputStream getInputStream() throws IOException {
            openStreams++;
            return new FilterInputStream(new ByteArrayInputStream(content)) {
                private boolean closed;

                @Override
                public boolean markSupported() {
                    return false;
                }

                @Override
                public void reset() throws IOException {
                    throw new IOException("mark/reset not supported");
                }

                @Override
                public void close() {
                    if (!closed) {
                        closed = true;
                        openStreams--;
                    }
                }
            };
        }
    }

    /** 본문을 bytesBeforeFailure 만큼 읽은 뒤 실패한다 — statusCode 가 없으면 연결 끊김. */
    private record Failure(int bytesBeforeFailure, Integer statusCode) {
    }

    private static final class FakeTransport implements SdkHttpClient {

        final Queue<Failure> failures = new ArrayDeque<>();
        final List<Map<String, List<String>>> headers = new ArrayList<>();
        final List<byte[]> bodies = new ArrayList<>();
        int accepted;

        @Override
        public ExecutableHttpRequest prepareRequest(HttpExecuteRequest request) {
            return new ExecutableHttpRequest() {
                @Override
                public HttpExecuteResponse call() throws IOException {
                    Map<String, List<String>> sentHeaders = new TreeMap<>(request.httpRequest().headers());
                    PER_REQUEST_HEADERS.forEach(sentHeaders::remove);
                    Failure failure = failures.poll();
                    int readLimit = failure == null ? Integer.MAX_VALUE : failure.bytesBeforeFailure();
                    byte[] body = request.contentStreamProvider().orElseThrow().newStream().readNBytes(readLimit);
                    headers.add(sentHeaders);
                    bodies.add(body);
                    if (failure != null && failure.statusCode() == null) {
                        throw new IOException("Connection reset");
                    }
                    if (failure == null) {
                        accepted++;
                    }
                    return HttpExecuteResponse.builder()
                            .response(SdkHttpResponse.builder()
                                    .statusCode(failure == null ? 200 : failure.statusCode())
                                    .build())
                            .build();
                }

                @Override
                public void abort() {
                }
            };
        }

        @Override
        public void close() {
        }
    }
}
