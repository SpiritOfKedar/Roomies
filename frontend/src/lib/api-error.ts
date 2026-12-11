import axios from 'axios';

export function getApiErrorMessage(err: unknown, fallback = 'Something went wrong'): string {
  if (axios.isAxiosError(err)) {
    const apiError = err.response?.data?.error;
    if (typeof apiError === 'string' && apiError.length > 0) {
      return apiError;
    }
  }

  if (err instanceof Error && err.message) {
    return err.message;
  }

  return fallback;
}

/** The server refused because the thing already exists (409), e.g. an email that already has an account. */
export function isConflictError(err: unknown): boolean {
  return axios.isAxiosError(err) && err.response?.status === 409;
}

/**
 * The thing doesn't exist or isn't yours to see (404 / 403), as opposed to a
 * failure worth retrying (network down, server error).
 */
export function isNotFoundError(err: unknown): boolean {
  if (!axios.isAxiosError(err)) return false;
  const status = err.response?.status;
  return status === 404 || status === 403;
}
