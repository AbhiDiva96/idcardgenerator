import type { HttpClient } from '../http/HttpClient';

/** Base class for API resource services; subclasses own one backend module each. */
export abstract class BaseService {
  protected readonly http: HttpClient;

  constructor(http: HttpClient) {
    this.http = http;
  }
}
