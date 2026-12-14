import { PrismaClient, type Prisma } from '@prisma/client';
import { hashPassword } from '../src/lib/auth/password.js';
import { createDefaultTemplateConfig } from '../src/modules/card-templates/card-template.schema.js';

const prisma = new PrismaClient();

function required(name: string): string {
  const value = process.env[name]?.trim();
  if (!value) throw new Error(`Set ${name} in server/.env before seeding`);
  if (name.endsWith('PASSWORD') && value.length < 10) throw new Error(`${name} must be at least 10 characters`);
  return value;
}

async function main() {
  if (process.env.NODE_ENV === 'production') {
    throw new Error('The seed creates demo data. In production use dist/scripts/create-admin.js');
  }
  const mainAdminEmail = required('SEED_ADMIN_EMAIL').toLowerCase();
  const schoolAdmin1Email = 'principal@greenvalley.edu';
  const schoolAdmin2Email = 'admin@oakridge.edu';

  const adminPasswordHash = await hashPassword(required('SEED_ADMIN_PASSWORD'));
  const schoolPasswordHash = await hashPassword(required('SEED_SCHOOL_PASSWORD'));

  const mainAdmin = await prisma.user.upsert({
    where: { email: mainAdminEmail },
    update: { passwordHash: adminPasswordHash },
    create: {
      email: mainAdminEmail,
      name: 'Platform Main Admin',
      passwordHash: adminPasswordHash,
      role: 'MAIN_ADMIN',
      isActive: true,
    },
  });

  const greenValley = await prisma.school.upsert({
    where: { code: 'GVS01' },
    update: {},
    create: {
      name: 'Green Valley Public School',
      code: 'GVS01',
      address: '140 Emerald Avenue, Sector 18, Gurugram',
      phone: '+91-124-4001122',
      email: 'office@greenvalley.edu',
      website: 'https://greenvalley.edu',
      principalName: 'Dr. Meera Kapoor',
      primaryColor: '#1e3a8a',
      accentColor: '#0ea5e9',
      isActive: true,
    },
  });

  const oakridge = await prisma.school.upsert({
    where: { code: 'OAK02' },
    update: {},
    create: {
      name: 'Oakridge International Academy',
      code: 'OAK02',
      address: '88 Heritage Road, Whitefield, Bengaluru',
      phone: '+91-80-28451199',
      email: 'contact@oakridge.edu',
      website: 'https://oakridge.edu',
      principalName: 'Mr. Vikram Nair',
      primaryColor: '#065f46',
      accentColor: '#10b981',
      isActive: true,
    },
  });

  const schoolAdmin1 = await prisma.user.upsert({
    where: { email: schoolAdmin1Email },
    update: { passwordHash: schoolPasswordHash },
    create: {
      email: schoolAdmin1Email,
      name: 'Meera Kapoor (Green Valley)',
      passwordHash: schoolPasswordHash,
      role: 'SCHOOL_ADMIN',
      isActive: true,
    },
  });

  const schoolAdmin2 = await prisma.user.upsert({
    where: { email: schoolAdmin2Email },
    update: { passwordHash: schoolPasswordHash },
    create: {
      email: schoolAdmin2Email,
      name: 'Vikram Nair (Oakridge)',
      passwordHash: schoolPasswordHash,
      role: 'SCHOOL_ADMIN',
      isActive: true,
    },
  });

  await prisma.userSchool.upsert({
    where: { userId_schoolId: { userId: schoolAdmin1.id, schoolId: greenValley.id } },
    update: {},
    create: { userId: schoolAdmin1.id, schoolId: greenValley.id },
  });

  await prisma.userSchool.upsert({
    where: { userId_schoolId: { userId: schoolAdmin2.id, schoolId: oakridge.id } },
    update: {},
    create: { userId: schoolAdmin2.id, schoolId: oakridge.id },
  });

  // Seed platform-wide card formats uploaded by Main Admin
  const existingPlatformTemplates = await prisma.cardTemplate.count({
    where: { schoolId: null },
  });

  if (existingPlatformTemplates === 0) {
    await prisma.cardTemplate.createMany({
      data: [
        {
          schoolId: null,
          name: 'Classic Portrait CR80 (Platform Standard)',
          description: 'Standard vertical PVC ID card (57 x 87 mm) with header, photo, and QR back.',
          orientation: 'PORTRAIT',
          widthMm: 57,
          heightMm: 87,
          isDefault: true,
          isActive: true,
          configJson: createDefaultTemplateConfig('PORTRAIT', '#1e3a8a', '#0ea5e9') as unknown as Prisma.InputJsonValue,
          createdById: mainAdmin.id,
        },
        {
          schoolId: null,
          name: 'Modern Landscape CR80 (Platform Standard)',
          description: 'Horizontal ID card (87 x 57 mm) suited for side-by-side photo and details.',
          orientation: 'LANDSCAPE',
          widthMm: 87,
          heightMm: 57,
          isDefault: false,
          isActive: true,
          configJson: createDefaultTemplateConfig('LANDSCAPE', '#0f172a', '#38bdf8') as unknown as Prisma.InputJsonValue,
          createdById: mainAdmin.id,
        },
      ],
    });
  }

  // Seed sample students for local development
  const gvStudents = [
    {
      admissionNumber: 'GVS-1001',
      firstName: 'Aarav',
      lastName: 'Sharma',
      className: '10',
      section: 'A',
      rollNumber: '01',
      academicYear: '2026-27',
      dateOfBirth: new Date('2011-05-14'),
      gender: 'Male',
      bloodGroup: 'O+',
      guardianName: 'Rajesh Sharma',
      emergencyContact: '+91-9811001122',
      address: '21 Lotus Enclave, Gurugram',
    },
    {
      admissionNumber: 'GVS-1002',
      firstName: 'Ananya',
      lastName: 'Verma',
      className: '10',
      section: 'A',
      rollNumber: '02',
      academicYear: '2026-27',
      dateOfBirth: new Date('2011-08-22'),
      gender: 'Female',
      bloodGroup: 'A+',
      guardianName: 'Sunita Verma',
      emergencyContact: '+91-9811003344',
      address: '108 Maple Residency, Gurugram',
    },
    {
      admissionNumber: 'GVS-1003',
      firstName: 'Rohan',
      lastName: 'Mehta',
      className: '9',
      section: 'B',
      rollNumber: '14',
      academicYear: '2026-27',
      dateOfBirth: new Date('2012-02-09'),
      gender: 'Male',
      bloodGroup: 'B+',
      guardianName: 'Amit Mehta',
      emergencyContact: '+91-9811005566',
      address: '9 Parkview Apartments, Gurugram',
    },
  ];

  for (const s of gvStudents) {
    await prisma.student.upsert({
      where: {
        schoolId_admissionNumber: {
          schoolId: greenValley.id,
          admissionNumber: s.admissionNumber,
        },
      },
      update: {},
      create: {
        ...s,
        schoolId: greenValley.id,
        status: 'ACTIVE',
        createdById: schoolAdmin1.id,
        updatedById: schoolAdmin1.id,
      },
    });
  }

  await prisma.student.upsert({
    where: {
      schoolId_admissionNumber: {
        schoolId: oakridge.id,
        admissionNumber: 'OAK-2001',
      },
    },
    update: {},
    create: {
      schoolId: oakridge.id,
      admissionNumber: 'OAK-2001',
      firstName: 'Diya',
      lastName: 'Menon',
      className: '8',
      section: 'C',
      rollNumber: '07',
      academicYear: '2026-27',
      dateOfBirth: new Date('2013-11-03'),
      gender: 'Female',
      bloodGroup: 'AB+',
      guardianName: 'Karthik Menon',
      emergencyContact: '+91-9900112233',
      address: '14 Palm Meadows, Bengaluru',
      status: 'ACTIVE',
      createdById: schoolAdmin2.id,
      updatedById: schoolAdmin2.id,
    },
  });

  console.log('Seed completed successfully.');
  console.log(`Main Admin login: ${mainAdminEmail} (password from SEED_ADMIN_PASSWORD)`);
  console.log(`Green Valley Admin: ${schoolAdmin1Email} (password from SEED_SCHOOL_PASSWORD)`);
  console.log(`Oakridge Admin: ${schoolAdmin2Email} (password from SEED_SCHOOL_PASSWORD)`);
}

main()
  .catch((err) => {
    console.error(err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
