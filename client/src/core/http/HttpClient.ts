import { ApiError } from './ApiError';

type Query = Record<string, string | number | boolean | null | undefined>;

interface RequestOptions {
  query?: Query;
  body?: unknown;
}

/**
 * Thin fetch wrapper. Cookie-based sessions are sent automatically.
 * Tenant scoping is never trusted from here: callers pass an explicit school id,
 * and the server re-validates it against the user's assignments.
 */
export class HttpClient {
  private readonly baseUrl: string;

  constructor(baseUrl = '') {
    this.baseUrl = baseUrl;
  }

  get<T>(path: string, query?: Query): Promise<T> {
    return this.request<T>('GET', path, { query });
  }

  post<T>(path: string, body?: unknown): Promise<T> {
    return this.request<T>('POST', path, { body });
  }

  patch<T>(path: string, body?: unknown): Promise<T> {
    return this.request<T>('PATCH', path, { body });
  }

  delete<T>(path: string): Promise<T> {
    return this.request<T>('DELETE', path);
  }

  /** Build a URL for browser-driven downloads (anchors, <img>). */
  url(path: string, query?: Query): string {
    return this.baseUrl + path + HttpClient.queryString(query);
  }

  private async request<T>(method: string, path: string, opts: RequestOptions = {}): Promise<T> {
    const headers = new Headers();
    let body: BodyInit | undefined;
    if (opts.body instanceof FormData) {
      body = opts.body;
    } else if (opts.body !== undefined) {
      headers.set('Content-Type', 'application/json');
      body = JSON.stringify(opts.body);
    }

    const res = await fetch(this.url(path, opts.query), {
      method,
      headers,
      body,
      credentials: 'include',
    });

    if (!res.ok) throw await HttpClient.toError(res);
    if (res.status === 204) return undefined as T;
    return (await res.json()) as T;
  }

  private static async toError(res: Response): Promise<ApiError> {
    let message = `Request failed (${res.status})`;
    let code = 'ERROR';
    try {
      const json = (await res.json()) as { error?: { message?: string; code?: string } };
      message = json.error?.message ?? message;
      code = json.error?.code ?? code;
    } catch {
      /* non-JSON error body */
    }
    return new ApiError(res.status, message, code);
  }

  private static queryString(query?: Query): string {
    if (!query) return '';
    const params = new URLSearchParams();
    for (const [key, value] of Object.entries(query)) {
      if (value !== undefined && value !== null && value !== '') params.set(key, String(value));
    }
    const s = params.toString();
    return s ? `?${s}` : '';
  }
}
