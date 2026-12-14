import { HttpClient } from './http/HttpClient';
import { AuthService } from './services/AuthService';
import { GenerationService } from './services/GenerationService';
import { FontService } from './services/FontService';
import { ImportService } from './services/ImportService';
import { SchoolService } from './services/SchoolService';
import { SettingsService } from './services/SettingsService';
import { StudentService } from './services/StudentService';
import { TemplateService } from './services/TemplateService';
import { UserService } from './services/UserService';

/** Composition root for all backend access. Pages depend on this, never on fetch. */
class Api {
  readonly http = new HttpClient();
  readonly auth = new AuthService(this.http);
  readonly schools = new SchoolService(this.http);
  readonly users = new UserService(this.http);
  readonly students = new StudentService(this.http);
  readonly imports = new ImportService(this.http);
  readonly fonts = new FontService(this.http);
  readonly templates = new TemplateService(this.http);
  readonly generation = new GenerationService(this.http);
  readonly settings = new SettingsService(this.http);

  /** Authenticated private-file URL (cookie-protected, same-origin). */
  fileUrl(fileId: string): string {
    return this.http.url(`/api/files/${fileId}`);
  }
}

export const api = new Api();
