import type { Student } from '../types/api';

/** Presentation-oriented wrapper around a Student DTO. */
export class StudentModel {
  readonly data: Student;

  constructor(data: Student) {
    this.data = data;
  }

  get id(): string {
    return this.data.id;
  }

  get fullName(): string {
    return [this.data.firstName, this.data.lastName].filter(Boolean).join(' ');
  }

  get initials(): string {
    return [this.data.firstName, this.data.lastName]
      .filter((p): p is string => Boolean(p))
      .map((p) => p[0])
      .join('')
      .slice(0, 2)
      .toUpperCase();
  }

  get classLabel(): string {
    return this.data.section ? `${this.data.className}-${this.data.section}` : this.data.className;
  }

  get isActive(): boolean {
    return this.data.status === 'ACTIVE';
  }

  get hasPhoto(): boolean {
    return Boolean(this.data.photoFileId);
  }
}
