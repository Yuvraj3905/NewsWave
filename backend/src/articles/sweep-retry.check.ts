// Runnable self-check: npx ts-node src/articles/sweep-retry.check.ts
// A failed sweep or failed arming must leave a retry timer; idle must not.
import 'reflect-metadata';
import { strict as assert } from 'assert';
import { ArticlesService } from './articles.service';

const fail = async () => {
  throw new Error('db down');
};

async function delayAfterSweep(repo: object): Promise<number | undefined> {
  const service = Object.create(ArticlesService.prototype);
  service.repo = repo;
  service.logger = { log() {}, warn() {} };
  await service.runDueSweep('check');
  const delay = service.sweepTimer?._idleTimeout;
  service.onModuleDestroy();
  return delay;
}

async function main() {
  const none = async () => [];
  assert.equal(await delayAfterSweep({ find: fail }), 900_000);
  assert.equal(await delayAfterSweep({ find: none, findOne: fail }), 900_000);
  assert.equal(
    await delayAfterSweep({ find: none, findOne: async () => null }),
    undefined,
  );
  console.log('sweep-retry: all checks passed');
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
