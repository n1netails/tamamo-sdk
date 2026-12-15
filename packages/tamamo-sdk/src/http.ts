import { TamamoError } from './errors.js';

export const DEFAULT_API_BASE_URL = 'https://tamamogram.com';

export type FetchLike = (input: string, init?: RequestInit) => Promise<Response>;

export interface HttpOptions {
  apiBaseUrl: string;
  key: string;
  fetch: FetchLike;
}

/**
 * One API call. Errors come back as TamamoError with the API's own code.
 *
 * A `FormData` body is sent as it is, for uploads: fetch writes the multipart boundary into the
 * Content-Type itself, and setting that header here would leave the boundary out.
 */
export async function call<T>(
  http: HttpOptions,
  method: 'GET' | 'POST' | 'PATCH' | 'DELETE',
  path: string,
  body?: unknown,
  headers: Record<string, string> = {},
): Promise<T> {
  const form = typeof FormData !== 'undefined' && body instanceof FormData;
  let response: Response;
  try {
    response = await http.fetch(http.apiBaseUrl.replace(/\/$/, '') + path, {
      method,
      headers: {
        Authorization: `Bearer ${http.key}`,
        ...(body === undefined || form ? {} : { 'Content-Type': 'application/json' }),
        ...headers,
      },
      body: body === undefined ? undefined : form ? (body as FormData) : JSON.stringify(body),
    });
  } catch (cause) {
    throw new TamamoError('NETWORK_ERROR', `Could not reach Tamamo at ${http.apiBaseUrl}: ${String(cause)}`);
  }
  const text = await response.text();
  let parsed: unknown = undefined;
  try {
    parsed = text ? JSON.parse(text) : undefined;
  } catch {
    parsed = undefined;
  }
  if (!response.ok) {
    const error = (parsed as { error?: { code?: string; message?: string } } | undefined)?.error;
    throw new TamamoError(
      error?.code ?? 'INTERNAL_ERROR',
      error?.message ?? `Tamamo answered HTTP ${response.status}`,
      response.status,
    );
  }
  return parsed as T;
}

export function resolveFetch(custom?: FetchLike): FetchLike {
  if (custom) {
    return custom;
  }
  if (typeof fetch !== 'function') {
    throw new TamamoError('CONFIGURATION_ERROR', 'No fetch implementation available. Pass one as options.fetch.');
  }
  return (input, init) => fetch(input, init);
}
