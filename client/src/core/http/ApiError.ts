/** Normalised error thrown for every non-2xx API response. */
export class ApiError extends Error {
  readonly status: number;
  readonly code: string;

  constructor(status: number, message: string, code = 'ERROR') {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
  }

  get isUnauthorized(): boolean {
    return this.status === 401;
  }

  static messageOf(err: unknown, fallback = 'Something went wrong'): string {
    return err instanceof Error && err.message ? err.message : fallback;
  }
}
