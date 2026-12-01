import { randomUUID } from 'node:crypto';
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { createDb, schema } from '@recallstack/db';
import { and, eq } from 'drizzle-orm';
import { createAuth } from '../auth.js';
import { loadApiEnv } from '../config.js';

function loadRootEnvIfPresent() {
  for (const name of ['.env', '.env.local']) {
    const p = resolve(process.cwd(), '../../', name);
    if (existsSync(p) && typeof process.loadEnvFile === 'function') {
      process.loadEnvFile(p);
    }
  }
}

async function main() {
  loadRootEnvIfPresent();
  const [command, emailRaw, password, ...nameParts] = process.argv.slice(2);
  const email = emailRaw?.trim().toLowerCase();

  if (!command || !email || !password || password.length < 8) {
    console.error(
      'Usage:\n  pnpm admin:create-user <email> <password(>=8)> [name]\n  pnpm admin:reset-password <email> <newPassword(>=8)>',
    );
    process.exit(1);
  }

  const env = loadApiEnv();
  const db = createDb(env.databaseUrl);
  const auth = createAuth({
    db,
    secret: env.betterAuthSecret,
    baseURL: env.betterAuthUrl,
    trustedOrigins: env.trustedOrigins,
    disableSignUp: false,
  });

  const ctx = await auth.$context;
  const passwordHash = await ctx.password.hash(password);

  if (command === 'create') {
    const existing = await db
      .select({ id: schema.user.id })
      .from(schema.user)
      .where(eq(schema.user.email, email))
      .limit(1);

    if (existing.length > 0) {
      console.error(`User already exists for ${email}. Use reset-password instead.`);
      process.exit(1);
    }

    const userId = randomUUID();
    const displayName = nameParts.join(' ').trim() || email.split('@')[0] || 'RecallStack User';

    await db.insert(schema.user).values({
      id: userId,
      email,
      name: displayName,
      emailVerified: true,
    });
    await db.insert(schema.account).values({
      id: randomUUID(),
      userId,
      accountId: userId,
      providerId: 'credential',
      password: passwordHash,
    });

    console.log(`Created invite-only user ${email} (${userId}).`);
    return;
  }

  if (command === 'reset-password') {
    const [foundUser] = await db
      .select({ id: schema.user.id })
      .from(schema.user)
      .where(eq(schema.user.email, email))
      .limit(1);

    if (!foundUser) {
      console.error(`No user found for ${email}.`);
      process.exit(1);
    }

    await db
      .update(schema.account)
      .set({ password: passwordHash, updatedAt: new Date() })
      .where(
        and(eq(schema.account.userId, foundUser.id), eq(schema.account.providerId, 'credential')),
      );

    console.log(`Updated password cleanly for ${email}.`);
    return;
  }

  console.error(`Unknown command: ${command}`);
  process.exit(1);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
