import { z } from 'zod';
import { prisma } from '../lib/db/prisma.js';
import { hashPassword } from '../lib/auth/password.js';

/** Creates a Main Admin on a fresh install. Never modifies an existing account. */
const input = z
  .object({
    ADMIN_EMAIL: z.string().trim().toLowerCase().email().max(255),
    ADMIN_NAME: z.string().trim().min(1).max(120).default('Main Admin'),
    ADMIN_PASSWORD: z.string().min(10, 'must be at least 10 characters').max(256),
  })
  .safeParse(process.env);

async function main() {
  if (!input.success) {
    throw new Error(input.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; '));
  }
  const { ADMIN_EMAIL: email, ADMIN_NAME: name, ADMIN_PASSWORD: password } = input.data;
  if (await prisma.user.findUnique({ where: { email } })) {
    throw new Error(`A user with email ${email} already exists`);
  }
  await prisma.user.create({
    data: { email, name, role: 'MAIN_ADMIN', passwordHash: await hashPassword(password) },
  });
  console.log(`Main Admin created: ${email}`);
}

main()
  .catch((err: Error) => {
    console.error(err.message);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
