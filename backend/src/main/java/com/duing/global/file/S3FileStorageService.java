package com.duing.global.file;

import java.io.IOException;
import java.io.InputStream;
import java.util.UUID;
import lombok.extern.slf4j.Slf4j;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.stereotype.Service;
import org.springframework.util.StringUtils;
import org.springframework.web.multipart.MultipartFile;
import software.amazon.awssdk.core.ResponseInputStream;
import software.amazon.awssdk.core.exception.SdkException;
import software.amazon.awssdk.core.sync.RequestBody;
import software.amazon.awssdk.http.ContentStreamProvider;
import software.amazon.awssdk.services.s3.S3Client;
import software.amazon.awssdk.services.s3.model.DeleteObjectRequest;
import software.amazon.awssdk.services.s3.model.GetObjectRequest;
import software.amazon.awssdk.services.s3.model.GetObjectResponse;
import software.amazon.awssdk.services.s3.model.HeadObjectRequest;
import software.amazon.awssdk.services.s3.model.HeadObjectResponse;
import software.amazon.awssdk.services.s3.model.NoSuchKeyException;
import software.amazon.awssdk.services.s3.model.PutObjectRequest;

/**
 * S3 호환 스토리지(R2 / MinIO / AWS S3) 파일 저장 구현.
 *
 * <p>활성화는 {@code file.storage.provider=s3} 조건. 구체적인 백엔드(R2 vs MinIO 등)는
 * {@code s3.endpoint} 가 결정. 인터페이스 반환은 full URL 로 통일 (기존 Local 동작 호환).
 *
 * <p>업로드 body 는 배열로 읽지 않고 Tomcat 이 받아 둔 임시 파일에서 흘려보낸다 — 배열이면 5MB 파일 하나가 전송이 끝날
 * 때까지 힙 10MB(읽은 배열 + SDK 복사본)를 잡고, 읽은 스레드에는 힙 밖 버퍼 5MB 가 남아 동시 업로드가 몰리면 메모리가 바닥난다.
 * AWS SDK v2 는 재시도 때 body 를 처음부터 다시 읽으므로 InputStream 하나가 아니라 부를 때마다 새로 여는 공급자를 넘긴다.
 *
 * <p>저장형 XSS 방어: 매직바이트로 검증된 이미지 MIME 만 Content-Type 으로 박고(클라이언트 헤더
 * 무시), Content-Disposition=inline 으로 둔다. 다만 매직바이트는 polyglot(유효 헤더+HTML 페이로드)을
 * 걸러내지 못하므로, 공개 CDN(R2) 가 직접 서빙할 때 브라우저 MIME 스니핑을 막는
 * {@code X-Content-Type-Options: nosniff} 응답 헤더를 <b>R2/Cloudflare 엣지(Transform Rule)에서</b>
 * 추가해야 한다 — S3 PutObject 메타데이터로는 이 응답 헤더를 emit 할 수 없다(배포 체크리스트 항목).
 */
@Slf4j
@Service
@ConditionalOnProperty(name = "file.storage.provider", havingValue = "s3")
public class S3FileStorageService implements FileStorageService {

    private final S3Client s3Client;
    private final S3StorageProperties properties;

    public S3FileStorageService(S3Client s3Client, S3StorageProperties properties) {
        this.s3Client = s3Client;
        this.properties = properties;
        log.info("Active storage backend = S3 (endpoint={}, bucket={})",
                properties.endpoint(), properties.bucket());
    }

    @Override
    public String upload(MultipartFile file, String directory, String contentType) {
        if (file == null || file.isEmpty()) {
            throw new IllegalArgumentException("업로드할 파일이 비어 있습니다.");
        }
        String extension = FileUploadPolicy.EXTENSION_BY_MIME.getOrDefault(contentType, "bin");
        String sanitizedDirectory = StringUtils.cleanPath(directory);
        String key = sanitizedDirectory + "/" + UUID.randomUUID() + "." + extension;

        // fromInputStreamSupplier 는 새 스트림을 열 때 앞 시도의 스트림을 닫는다(마지막 것은 SDK 가 닫는다).
        RequestBody body = RequestBody.fromContentProvider(
                ContentStreamProvider.fromInputStreamSupplier(() -> openStream(file)), file.getSize(), contentType);

        try {
            putObject(key, body, contentType);
        } catch (SdkException exception) {
            log.error("S3 Storage 업로드 실패: bucket={}, key={}",
                    properties.bucket(), key, exception);
            throw new IllegalStateException("S3 Storage 업로드에 실패했습니다.", exception);
        }

        return properties.publicBaseUrl() + "/" + key;
    }

    @Override
    public String uploadBytes(String storageKey, byte[] content, String contentType) {
        try {
            putObject(storageKey, RequestBody.fromBytes(content), contentType);
        } catch (SdkException exception) {
            // 서버 생성 객체(썸네일)는 WARN·예외 클래스명만 — 저장소 장애 때 백필이 동아리 수만큼 ERROR(=Sentry) 를 내지 않게.
            log.warn("S3 Storage 서버 생성 객체 업로드 실패 — reason={}", exception.getClass().getSimpleName());
            throw new IllegalStateException("S3 Storage 업로드에 실패했습니다.", exception);
        }
        return properties.publicBaseUrl() + "/" + storageKey;
    }

    private static InputStream openStream(MultipartFile file) {
        try {
            return file.getInputStream();
        } catch (IOException exception) {
            throw new IllegalStateException("파일을 읽지 못했습니다.", exception);
        }
    }

    // 업로드 API·서버 생성 두 경로가 같은 메타데이터로 저장한다 — 로깅은 각 경로가 맡는다.
    private void putObject(String key, RequestBody body, String contentType) {
        s3Client.putObject(
                PutObjectRequest.builder()
                        .bucket(properties.bucket())
                        .key(key)
                        .contentType(contentType)
                        // inline 유지(로고/커버/아바타가 <img> 로 렌더되어야 함). Content-Type 이
                        // 이미지로 고정돼 있어 직접 탐색 시 HTML 로 실행되지 않는다.
                        .contentDisposition("inline")
                        // UUID 키는 덮어쓰지 않으므로 영구 캐시 가능.
                        .cacheControl("public, max-age=31536000, immutable")
                        .build(),
                body);
    }

    @Override
    public boolean delete(String fileUrl) {
        if (fileUrl == null || fileUrl.isBlank()) {
            return false;
        }
        String prefix = properties.publicBaseUrl() + "/";
        if (!fileUrl.startsWith(prefix)) {
            // 이 구현이 관리하지 않는 URL 은 삭제를 확정할 수 없다 — true 를 주면 호출자(파기 배치)가
            // 객체가 남아 있는데도 DB 행을 지워버린다.
            log.warn("외부 storage URL 스킵 — prefix 불일치");
            return false;
        }
        String key = fileUrl.substring(prefix.length());

        try {
            // S3 DeleteObject 는 미존재 키에도 성공으로 응답한다 — "객체 부재 = 삭제 확정" 멱등
            // 의미론이 API 차원에서 자연 충족된다.
            s3Client.deleteObject(DeleteObjectRequest.builder()
                    .bucket(properties.bucket())
                    .key(key)
                    .build());
            return true;
        } catch (SdkException exception) {
            log.warn("S3 Storage 삭제 실패: key={}", key, exception);
            return false;
        }
    }

    @Override
    public String toStorageKey(String fileUrl) {
        if (fileUrl == null || fileUrl.isBlank()) {
            return null;
        }
        String prefix = properties.publicBaseUrl() + "/";
        if (!fileUrl.startsWith(prefix)) {
            return null;
        }
        return fileUrl.substring(prefix.length());
    }

    @Override
    public String toFileUrl(String storageKey) {
        if (storageKey == null || storageKey.isBlank()) {
            return null;
        }
        return properties.publicBaseUrl() + "/" + storageKey;
    }

    @Override
    public Long sizeOf(String storageKey) {
        if (storageKey == null || storageKey.isBlank()) {
            return null;
        }
        try {
            HeadObjectResponse response = s3Client.headObject(HeadObjectRequest.builder()
                    .bucket(properties.bucket())
                    .key(storageKey)
                    .build());
            return response.contentLength();
        } catch (NoSuchKeyException notFound) {
            return null;
        } catch (SdkException exception) {
            // 미존재(NoSuchKeyException)와 달리 그 외 SdkException 은 일시적 스토리지 장애일 수 있다 —
            // null 로 삼키면 호출측이 "위조된 키"(400)로 오판한다. 500 이 정직한 응답이라 전파한다.
            log.error("S3 Storage 크기 조회 실패: key={}", storageKey, exception);
            throw new IllegalStateException("S3 Storage 크기 조회에 실패했습니다.", exception);
        }
    }

    @Override
    public StoredFile download(String storageKey) {
        if (storageKey == null || storageKey.isBlank()) {
            return null;
        }
        try {
            // try-with-resources 금지 — 이 스트림은 컨트롤러가 HTTP 응답으로 그대로 흘려보낸 뒤
            // 소비 완료 시점에 닫는다. 여기서 닫으면 응답 본문이 비게 된다.
            ResponseInputStream<GetObjectResponse> objectStream = s3Client.getObject(GetObjectRequest.builder()
                    .bucket(properties.bucket())
                    .key(storageKey)
                    .build());
            GetObjectResponse metadata = objectStream.response();
            return new StoredFile(objectStream, metadata.contentType(), metadata.contentLength());
        } catch (NoSuchKeyException notFound) {
            return null;
        } catch (SdkException exception) {
            // sizeOf 와 동일한 원칙 — 일시적 장애를 null(404 로 위장)로 삼키지 않고 500 으로 정직하게 전파한다.
            log.error("S3 Storage 다운로드 실패: key={}", storageKey, exception);
            throw new IllegalStateException("S3 Storage 다운로드에 실패했습니다.", exception);
        }
    }
}
