export {
  createApiClient,
  ApiError,
  REQUEST_TIMEOUT_MS,
  TIMEOUT_ERROR_MESSAGE,
  NETWORK_ERROR_MESSAGE,
  httpFallbackMessage,
  isWebLoginRequest,
} from './client';
export type { AuthTransport, CreateApiClientOptions, DuingApiClient } from './client';
export type { SubmitAssemblyVerificationPayload } from './domains/assembly';
export { TOKEN_STORAGE_KEY, readToken, writeToken, clearToken } from './token';
export { registerUnauthorizedHandler, notifyUnauthorized } from './unauthorized-context';
export { registerConnectivityAdapter } from './connectivity';
export { registerRefreshLockAdapter } from './refresh-coordinator';
export type { RefreshLockAdapter } from './refresh-coordinator';
