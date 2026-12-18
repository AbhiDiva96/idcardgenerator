import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../app.js';
import { createDefaultTemplateConfig } from '../modules/card-templates/card-template.schema.js';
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
  const adminSchool = await prisma.school.create({ data: { name: 'Admin School', code: 'V-ADMIN' } });
  ids.adminSchool = adminSchool.id;
  const main = await prisma.user.create({ data: { email: 'main@v.dev', name: 'Main', passwordHash, role: 'MAIN_ADMIN' } });
  ids.main = main.id;
  for (const key of ['vendor1', 'vendor2', 'vendor3']) {
    const u = await prisma.user.create({ data: { email: `${key}@v.dev`, name: key, passwordHash, role: 'VENDOR' } });
    ids[key] = u.id;
  }
  await prisma.user.create({
    data: { email: 'schooladmin@v.dev', name: 'SA', passwordHash, role: 'SCHOOL_ADMIN', schoolAssignments: { create: { schoolId: adminSchool.id } } },
  });
  await prisma.student.create({ data: { schoolId: adminSchool.id, admissionNumber: 'ADM-1', firstName: 'Zed', className: '1' } });

  for (const [k, e] of [['main', 'main'], ['v1', 'vendor1'], ['v2', 'vendor2'], ['v3', 'vendor3'], ['sa', 'schooladmin']] as const) {
    agents[k] = await login(`${e}@v.dev`);
  }
});

afterAll(async () => {
  await prisma.$disconnect();
});

describe('vendor schools', () => {
  it('registers a school and sees only schools they registered', async () => {
    const res = await agents.v1.post('/api/schools').send({ name: 'V1 School', code: 'v1-sch', isActive: false });
    expect(res.status).toBe(201);
    expect(res.body.school.isActive).toBe(true); // a vendor cannot set status
    expect(res.body.school.createdById).toBe(ids.vendor1);
    ids.v1School = res.body.school.id;

    const own = await agents.v1.get('/api/schools');
    expect(own.body.schools.map((s: { id: string }) => s.id)).toEqual([ids.v1School]);
    expect((await agents.v2.get('/api/schools')).body.schools).toEqual([]);

    const me = await agents.v1.get('/api/auth/me');
    expect(me.body.user.schools.map((s: { id: string }) => s.id)).toEqual([ids.v1School]);
    // the main admin sees who added it
    const all = await agents.main.get('/api/schools');
    const row = all.body.schools.find((s: { id: string }) => s.id === ids.v1School);
    expect(row.createdBy).toMatchObject({ id: ids.vendor1, role: 'VENDOR' });
  });
  it("blocks another vendor and admin-made schools", async () => {
    expect((await agents.v2.get(`/api/schools/${ids.v1School}`)).status).toBe(403);
    expect((await agents.v2.patch(`/api/schools/${ids.v1School}`).send({ name: 'Hack' })).status).toBe(403);
    expect((await agents.v1.get(`/api/schools/${ids.adminSchool}`)).status).toBe(403);
    expect((await agents.v1.patch(`/api/schools/${ids.v1School}`).send({ code: 'NEWCODE' })).status).toBe(400);
    expect((await agents.v1.patch(`/api/schools/${ids.v1School}`).send({ isActive: false })).status).toBe(400);
    expect((await agents.v1.patch(`/api/schools/${ids.v1School}`).send({ principalName: 'Ms P' })).status).toBe(200);
  });
});

describe('vendor students', () => {
  it('adds students to own school only', async () => {
    const ok = await agents.v1.post('/api/students').send({ schoolId: ids.v1School, admissionNumber: 'S1', firstName: 'Asha', className: '4' });
    expect(ok.status).toBe(201);
    expect((await agents.v1.post('/api/students').send({ schoolId: ids.adminSchool, admissionNumber: 'S2', firstName: 'Bad', className: '4' })).status).toBe(403);
    expect((await agents.v2.get(`/api/students?schoolId=${ids.v1School}`)).status).toBe(403);
    const list = await agents.v1.get('/api/students');
    expect(list.status).toBe(200);
    expect(list.body.students.map((s: { admissionNumber: string }) => s.admissionNumber)).toEqual(['S1']);
  });
  it('a vendor without a school gets a clear 403, not a server error', async () => {
    const res = await agents.v3.get('/api/students');
    expect(res.status).toBe(403);
  });
});

describe('vendors cannot download', () => {
  it('blocks the student export, import error report and card files', async () => {
    expect((await agents.v1.get(`/api/schools/${ids.v1School}/students/export`)).status).toBe(403);
    expect((await agents.main.get(`/api/schools/${ids.v1School}/students/export`)).status).toBe(200);
    const job = await prisma.importJob.create({
      data: { schoolId: ids.v1School, uploadedById: ids.vendor1, originalFileId: (await prisma.storedFile.create({ data: { schoolId: ids.v1School, purpose: 'IMPORT_XLSX', originalName: 'i.xlsx', mimeType: 'x', sizeBytes: 1, storageDriver: 'local', storageKey: 'test/v/i.xlsx', checksumSha256: 'x' } })).id },
    });
    expect((await agents.v1.get(`/api/students/imports/${job.id}/errors`)).status).toBe(403);
    expect((await agents.main.get(`/api/students/imports/${job.id}/errors`)).status).toBe(200);
    for (const [method, path] of [['get', '/api/card-generation-jobs'], ['post', '/api/card-generation-jobs'], ['get', `/api/card-generation-jobs/${job.id}/download`]] as const) {
      expect((await agents.v1[method](path)).status).toBe(403);
    }
  });
  it('blocks ?download=1 on files but still shows images inline', async () => {
    const logo = await prisma.storedFile.create({ data: { schoolId: ids.v1School, purpose: 'SCHOOL_LOGO', originalName: 'l.png', mimeType: 'image/png', sizeBytes: 1, storageDriver: 'local', storageKey: 'test/v/none.png', checksumSha256: 'x' } });
    expect((await agents.v1.get(`/api/files/${logo.id}?download=1`)).status).toBe(403);
    expect((await agents.v1.get(`/api/files/${logo.id}/signed-url`)).status).toBe(200);
    const pdf = await prisma.storedFile.create({ data: { schoolId: ids.v1School, purpose: 'GENERATED_PDF', originalName: 'a.pdf', mimeType: 'application/pdf', sizeBytes: 1, storageDriver: 'local', storageKey: 'test/v/a.pdf', checksumSha256: 'x' } });
    expect((await agents.v1.get(`/api/files/${pdf.id}`)).status).toBe(403);
    expect((await agents.v1.get(`/api/files/${pdf.id}/signed-url`)).status).toBe(403);
    expect((await agents.v2.get(`/api/files/${logo.id}/signed-url`)).status).toBe(403);
  });
});

describe('vendor card designs', () => {
  it('changes only designs they created, for their own schools', async () => {
    const mainOwn = await prisma.cardTemplate.create({ data: { schoolId: ids.v1School, createdById: ids.main, name: 'Admin made', configJson: createDefaultTemplateConfig() } });
    const platform = await prisma.cardTemplate.create({ data: { schoolId: null, createdById: ids.main, name: 'Platform', configJson: createDefaultTemplateConfig() } });
    for (const t of [mainOwn, platform]) {
      expect((await agents.v1.patch(`/api/card-templates/${t.id}`).send({ name: 'Hacked name' })).status).toBe(403);
      expect((await agents.v1.delete(`/api/card-templates/${t.id}`)).status).toBe(403);
    }
    const created = await agents.v1.post('/api/card-templates').send({ name: 'My design', schoolId: ids.v1School });
    expect(created.status).toBe(201);
    const id = created.body.template.id;
    expect((await agents.v1.patch(`/api/card-templates/${id}`).send({ name: 'My design 2' })).status).toBe(200);
    expect((await agents.v2.patch(`/api/card-templates/${id}`).send({ name: 'Stolen' })).status).toBe(403);
    expect((await agents.v1.post('/api/card-templates').send({ name: 'Elsewhere', schoolId: ids.adminSchool })).status).toBe(403);
    expect((await agents.v1.post('/api/card-templates').send({ name: 'Platform wide' })).body.template.schoolId).toBe(ids.v1School);
    const clone = await agents.v1.post(`/api/card-templates/${platform.id}/clone`).send({});
    expect(clone.status).toBe(201);
    expect((await agents.v1.delete(`/api/card-templates/${id}`)).status).toBe(200);
    expect((await agents.main.patch(`/api/card-templates/${mainOwn.id}`).send({ name: 'Admin edit' })).status).toBe(200);
  });
});

describe('vendor users', () => {
  it('creates school admins for own schools only', async () => {
    const ok = await agents.v1.post('/api/users').send({ email: 'made@v.dev', name: 'Made Admin', password: 'Another-Pass-123', role: 'SCHOOL_ADMIN', schoolIds: [ids.v1School] });
    expect(ok.status).toBe(201);
    ids.madeAdmin = ok.body.user.id;
    expect((await prisma.user.findUniqueOrThrow({ where: { id: ids.madeAdmin } })).createdById).toBe(ids.vendor1);
    const base = { name: 'Nope Nope', password: 'Another-Pass-123' };
    expect((await agents.v1.post('/api/users').send({ ...base, email: 'n1@v.dev', role: 'VENDOR' })).status).toBe(403);
    expect((await agents.v1.post('/api/users').send({ ...base, email: 'n2@v.dev', role: 'MAIN_ADMIN' })).status).toBe(403);
    expect((await agents.v1.post('/api/users').send({ ...base, email: 'n3@v.dev', role: 'SCHOOL_ADMIN', schoolIds: [ids.adminSchool] })).status).toBe(403);
    expect(await prisma.user.count({ where: { email: { in: ['n1@v.dev', 'n2@v.dev', 'n3@v.dev'] } } })).toBe(0);
  });
  it('lists and edits only their own admins', async () => {
    const mine = await agents.v1.get('/api/users');
    expect(mine.body.users.map((u: { id: string }) => u.id)).toEqual([ids.madeAdmin]);
    expect((await agents.v2.get('/api/users')).body.users).toEqual([]);
    expect((await agents.v2.patch(`/api/users/${ids.madeAdmin}`).send({ name: 'Taken Over' })).status).toBe(404);
    const sa = await prisma.user.findFirstOrThrow({ where: { email: 'schooladmin@v.dev' } });
    expect((await agents.v1.patch(`/api/users/${sa.id}`).send({ name: 'Taken Over' })).status).toBe(404);
    expect((await agents.v1.patch(`/api/users/${ids.madeAdmin}`).send({ role: 'MAIN_ADMIN' })).status).toBe(403);
    expect((await agents.v1.patch(`/api/users/${ids.madeAdmin}`).send({ schoolIds: [ids.adminSchool] })).status).toBe(403);
    expect((await agents.v1.patch(`/api/users/${ids.madeAdmin}`).send({ name: 'Renamed Admin' })).status).toBe(200);
  });
  it('keeps vendor-only pages and deletion away from vendors and school admins', async () => {
    expect((await agents.v1.get('/api/users/vendors')).status).toBe(403);
    expect((await agents.sa.get('/api/users')).status).toBe(403);
    expect((await agents.v1.delete(`/api/users/${ids.madeAdmin}`)).status).toBe(403);
    expect((await agents.v1.get('/api/settings')).status).toBe(403);
  });
  it('lets the main admin list vendors with their schools', async () => {
    const res = await agents.main.get('/api/users/vendors');
    expect(res.status).toBe(200);
    const v1 = res.body.vendors.find((v: { id: string }) => v.id === ids.vendor1);
    expect(v1.schools.map((s: { id: string }) => s.id)).toEqual([ids.v1School]);
    expect(JSON.stringify(res.body)).not.toMatch(/passwordHash/);
  });
});

describe('deleting users', () => {
  it('main admin can delete a school admin and a vendor, keeping their schools and history', async () => {
    expect((await agents.main.delete(`/api/users/${ids.madeAdmin}`)).status).toBe(200);
    expect(await prisma.user.count({ where: { id: ids.madeAdmin } })).toBe(0);

    expect((await agents.main.delete(`/api/users/${ids.vendor1}`)).status).toBe(200);
    const school = await prisma.school.findUniqueOrThrow({ where: { id: ids.v1School } });
    expect(school.createdById).toBeNull();
    expect(await prisma.student.count({ where: { schoolId: ids.v1School } })).toBe(1);
    expect(await prisma.importJob.count({ where: { schoolId: ids.v1School, uploadedById: null } })).toBe(1);
    // the deleted vendor's session no longer works
    expect((await agents.v1.get('/api/auth/me')).status).toBe(401);
  });
  it('refuses to delete a main admin or yourself, and unknown users', async () => {
    expect((await agents.main.delete(`/api/users/${ids.main}`)).status).toBe(400);
    const other = await prisma.user.create({ data: { email: 'main2@v.dev', name: 'Main2', passwordHash: 'x', role: 'MAIN_ADMIN' } });
    expect((await agents.main.delete(`/api/users/${other.id}`)).status).toBe(403);
    expect((await agents.main.delete('/api/users/00000000-0000-4000-8000-000000000000')).status).toBe(404);
  });
});
