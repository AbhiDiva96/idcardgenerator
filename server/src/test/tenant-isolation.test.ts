import ExcelJS from 'exceljs';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../app.js';
import { createDefaultTemplateConfig } from '../modules/card-templates/card-template.schema.js';
import { processImportJob } from '../workers/import-worker.js';
import { prisma } from '../lib/db/prisma.js';
import { hashPassword } from '../lib/auth/password.js';

const PASSWORD = 'Test-Password-123!';
const app = createApp();
const ids = {} as Record<string, string>;
const agents = {} as Record<string, ReturnType<typeof request.agent>>;

async function login(email: string) {
  const agent = request.agent(app);
  const res = await agent.post('/api/auth/login').send({ email, password: PASSWORD });
  expect(res.status).toBe(200);
  return agent;
}

beforeAll(async () => {
  if (!/_test\b/.test(process.env.DATABASE_URL ?? '')) {
    throw new Error('Refusing to run integration tests against a non-test database');
  }
  // Wipe in FK-safe order.
  await prisma.auditLog.deleteMany();
  await prisma.session.deleteMany();
  await prisma.cardGenerationJobStudent.deleteMany();
  await prisma.cardGenerationJob.deleteMany();
  await prisma.importRowError.deleteMany();
  await prisma.importJob.deleteMany();
  await prisma.student.deleteMany();
  await prisma.cardTemplate.deleteMany();
  await prisma.userSchool.deleteMany();
  await prisma.storedFile.deleteMany();
  await prisma.school.deleteMany();
  await prisma.user.deleteMany();

  const passwordHash = await hashPassword(PASSWORD);
  const [a, b] = await Promise.all([
    prisma.school.create({ data: { name: 'School A', code: 'TST-A' } }),
    prisma.school.create({ data: { name: 'School B', code: 'TST-B' } }),
  ]);
  ids.schoolA = a.id;
  ids.schoolB = b.id;

  await prisma.user.create({
    data: { email: 'main@test.dev', name: 'Main', passwordHash, role: 'MAIN_ADMIN' },
  });
  for (const [key, schoolId] of [['adminA', a.id], ['adminB', b.id]] as const) {
    await prisma.user.create({
      data: {
        email: `${key.toLowerCase()}@test.dev`,
        name: key,
        passwordHash,
        role: 'SCHOOL_ADMIN',
        schoolAssignments: { create: { schoolId } },
      },
    });
  }
  const sb = await prisma.student.create({
    data: { schoolId: b.id, admissionNumber: 'B-001', firstName: 'Bela', className: '5' },
  });
  ids.studentB = sb.id;

  agents.main = await login('main@test.dev');
  agents.adminA = await login('admina@test.dev');
  agents.adminB = await login('adminb@test.dev');
});

afterAll(async () => {
  await prisma.$disconnect();
});

describe('authentication', () => {
  it('rejects unauthenticated requests', async () => {
    expect((await request(app).get('/api/students')).status).toBe(401);
    expect((await request(app).get('/api/schools')).status).toBe(401);
  });
  it('rejects wrong passwords without revealing which field was wrong', async () => {
    const res = await request(app).post('/api/auth/login').send({ email: 'admina@test.dev', password: 'nope' });
    expect(res.status).toBe(401);
  });
  it('never returns password hashes from /me', async () => {
    const res = await agents.adminA.get('/api/auth/me');
    expect(res.status).toBe(200);
    expect(JSON.stringify(res.body)).not.toMatch(/passwordHash|\$argon2|\$2[aby]\$|scrypt/i);
  });
});

describe('role authorization', () => {
  it('only main admin can create schools', async () => {
    const body = { name: 'New School', code: 'TST-NEW' };
    expect((await agents.adminA.post('/api/schools').send(body)).status).toBe(403);
    expect((await agents.main.post('/api/schools').send(body)).status).toBe(201);
  });
});

describe('tenant isolation', () => {
  it("school admin A cannot read school B's student by id", async () => {
    const res = await agents.adminA.get(`/api/students/${ids.studentB}`);
    expect([403, 404]).toContain(res.status);
  });
  it("school admin A cannot update or deactivate school B's student", async () => {
    expect([403, 404]).toContain(
      (await agents.adminA.patch(`/api/students/${ids.studentB}`).send({ firstName: 'Hacked' })).status
    );
    expect([403, 404]).toContain((await agents.adminA.delete(`/api/students/${ids.studentB}`)).status);
    const row = await prisma.student.findUniqueOrThrow({ where: { id: ids.studentB } });
    expect(row.firstName).toBe('Bela');
    expect(row.status).toBe('ACTIVE');
  });
  it('rejects a client-supplied foreign schoolId on list and create', async () => {
    expect((await agents.adminA.get(`/api/students?schoolId=${ids.schoolB}`)).status).toBe(403);
    const res = await agents.adminA
      .post('/api/students')
      .send({ schoolId: ids.schoolB, admissionNumber: 'X1', firstName: 'Eve', className: '1' });
    expect(res.status).toBe(403);
    expect(await prisma.student.count({ where: { schoolId: ids.schoolB } })).toBe(1);
  });
  it('student list only contains own-school students', async () => {
    const res = await agents.adminA.get('/api/students');
    expect(res.status).toBe(200);
    expect(res.body.students.every((s: { schoolId: string }) => s.schoolId === ids.schoolA)).toBe(true);
  });
  it("school admin A cannot fetch school B's details or export", async () => {
    expect((await agents.adminA.get(`/api/schools/${ids.schoolB}`)).status).toBe(403);
    expect((await agents.adminA.get(`/api/schools/${ids.schoolB}/students/export`)).status).toBe(403);
  });
  it("school admin A cannot see another school's import or generation jobs", async () => {
    const file = await prisma.storedFile.create({
      data: {
        schoolId: ids.schoolB, purpose: 'IMPORT_XLSX', originalName: 'x.xlsx', mimeType: 'application/octet-stream',
        sizeBytes: 1, storageDriver: 'local', storageKey: 'test/iso/x.xlsx', checksumSha256: 'x',
      },
    });
    const adminB = await prisma.user.findUniqueOrThrow({ where: { email: 'adminb@test.dev' } });
    const job = await prisma.importJob.create({
      data: { schoolId: ids.schoolB, uploadedById: adminB.id, originalFileId: file.id },
    });
    expect([403, 404]).toContain((await agents.adminA.get(`/api/students/imports/${job.id}`)).status);
    expect([403, 404]).toContain((await agents.adminA.get(`/api/students/imports/${job.id}/errors`)).status);
    expect((await agents.adminB.get(`/api/students/imports/${job.id}`)).status).toBe(200);
    expect([403, 404]).toContain(
      (await agents.adminA.get(`/api/card-generation-jobs/${ids.schoolB}`)).status
    );
  });
  it('main admin can read across schools', async () => {
    expect((await agents.main.get(`/api/students/${ids.studentB}`)).status).toBe(200);
  });
});

describe('admission number uniqueness', () => {
  const payload = { admissionNumber: 'ADM-1', firstName: 'Ann', className: '3' };
  it('rejects duplicates inside a school', async () => {
    expect((await agents.adminA.post('/api/students').send(payload)).status).toBe(201);
    expect((await agents.adminA.post('/api/students').send(payload)).status).toBe(409);
  });
  it('allows the same admission number in a different school', async () => {
    expect((await agents.adminB.post('/api/students').send(payload)).status).toBe(201);
  });
  it('validates required fields', async () => {
    expect((await agents.adminA.post('/api/students').send({ firstName: 'NoAdm' })).status).toBe(400);
  });
});

describe('custom student fields', () => {
  it('stores values, keeps unsent ones on update and removes blanked ones', async () => {
    const created = await agents.adminA.post('/api/students').send({
      admissionNumber: 'CF-1', firstName: 'C', className: '1',
      customFields: { 'custom:busroute': 'R4', 'custom:house': 'Blue' },
    });
    expect(created.status).toBe(201);
    const id = created.body.student.id;
    const updated = await agents.adminA.patch(`/api/students/${id}`).send({ customFields: { 'custom:house': '' } });
    expect(updated.body.student.customFields).toEqual({ 'custom:busroute': 'R4' });
    expect((await agents.adminA.patch(`/api/students/${id}`).send({ customFields: { role: 'x' } })).status).toBe(400);
  });
});

describe('custom fields in Excel', () => {
  it('adds a column to the sample sheet, imports it and exports it', async () => {
    const config = createDefaultTemplateConfig();
    config.frontFields.push({ key: 'custom:busroute', label: 'Bus Route', visible: true, fontSizePt: 7, bold: false, color: '#000000', align: 'left' });
    await prisma.cardTemplate.create({ data: { schoolId: ids.schoolA, name: 'Bus card', configJson: config } });

    const binary = (url: string) => agents.adminA.get(url).buffer(true).parse((res, done) => {
      const chunks: Buffer[] = [];
      res.on('data', (c: Buffer) => chunks.push(c));
      res.on('end', () => done(null, Buffer.concat(chunks)));
    });
    const read = async (buffer: Buffer) => {
      const wb = new ExcelJS.Workbook();
      await wb.xlsx.load(buffer as unknown as ArrayBuffer);
      return wb;
    };

    const sample = await read((await binary('/api/students/import-template')).body);
    const sheet = sample.worksheets[0];
    const headers = (sheet.getRow(1).values as string[]).filter(Boolean);
    expect(headers).toContain('Bus Route');

    sheet.spliceRows(2, sheet.rowCount);
    const row = sheet.getRow(2);
    for (const [header, value] of [['admissionNumber', 'XL-1'], ['firstName', 'Xena'], ['className', '2'], ['Bus Route', 'R7']]) {
      row.getCell((sheet.getRow(1).values as string[]).indexOf(header)).value = value;
    }
    const upload = await agents.adminA
      .post('/api/students/imports')
      .attach('file', Buffer.from(await sample.xlsx.writeBuffer()), 'students.xlsx');
    expect(upload.status).toBeLessThan(300);
    const job = await prisma.importJob.findFirstOrThrow({ where: { schoolId: ids.schoolA }, orderBy: { createdAt: 'desc' } });
    await processImportJob({ importJobId: job.id });

    const student = await prisma.student.findFirstOrThrow({ where: { schoolId: ids.schoolA, admissionNumber: 'XL-1' } });
    expect(student.customFields).toEqual({ 'custom:busroute': 'R7' });

    const exported = await read((await binary(`/api/schools/${ids.schoolA}/students/export`)).body);
    expect(JSON.stringify(exported.worksheets[0].getSheetValues())).toContain('R7');
  });
});

describe('bulk student deletion', () => {
  it("rejects the whole request if any student belongs to another school", async () => {
    const own = await prisma.student.create({ data: { schoolId: ids.schoolA, admissionNumber: 'DEL-1', firstName: 'D', className: '1' } });
    const res = await agents.adminA.post('/api/students/bulk-delete').send({ studentIds: [own.id, ids.studentB] });
    expect(res.status).toBe(403);
    expect(await prisma.student.count({ where: { id: { in: [own.id, ids.studentB] } } })).toBe(2);
    const ok = await agents.adminA.post('/api/students/bulk-delete').send({ studentIds: [own.id] });
    expect(ok.body).toEqual({ deleted: 1, deactivated: 0 });
    expect(await prisma.student.count({ where: { id: own.id } })).toBe(0);
  });
});

describe('card designs and PDFs are main admin only', () => {
  it('lets a school admin read designs but not change them or generate cards', async () => {
    const own = await prisma.cardTemplate.create({ data: { schoolId: ids.schoolA, name: 'T', configJson: createDefaultTemplateConfig() } });
    expect((await agents.adminA.get('/api/card-templates')).status).toBe(200);
    expect((await agents.adminA.post('/api/card-templates').send({ name: 'New' })).status).toBe(403);
    expect((await agents.adminA.delete(`/api/card-templates/${own.id}`)).status).toBe(403);
    expect((await agents.adminA.get('/api/card-generation-jobs')).status).toBe(403);
    expect((await agents.adminA.post('/api/card-generation-jobs').send({})).status).toBe(403);
    const pdf = await prisma.storedFile.create({
      data: { schoolId: ids.schoolA, purpose: 'GENERATED_PDF', originalName: 'a.pdf', mimeType: 'application/pdf', sizeBytes: 1, storageDriver: 'local', storageKey: 'test/iso/a.pdf', checksumSha256: 'x' },
    });
    expect((await agents.adminA.get(`/api/files/${pdf.id}`)).status).toBe(403);
    expect((await agents.adminA.get(`/api/files/${pdf.id}/signed-url`)).status).toBe(403);
    expect((await agents.main.delete(`/api/card-templates/${own.id}`)).body).toEqual({ archived: false });
  });
});

describe('file download authorization', () => {
  it('rejects forged or invalid signed links', async () => {
    expect((await request(app).get('/api/files/signed/not-a-token')).status).toBeGreaterThanOrEqual(400);
  });
});
