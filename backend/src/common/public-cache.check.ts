// Runnable self-check: npx ts-node src/common/public-cache.check.ts
// Drives the real controllers over HTTP with stubbed services (no DB).
import 'reflect-metadata';
import { strict as assert } from 'assert';
import { Module } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { ArticlesController } from '../articles/articles.controller';
import { ArticlesService } from '../articles/articles.service';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { CategoriesController } from '../categories/categories.controller';
import { CategoriesService } from '../categories/categories.service';
import { LocationsController } from '../locations/locations.controller';
import { LocationsService } from '../locations/locations.service';

const calls: Record<string, number> = {};
const count = (name: string) => async () => {
  calls[name] = (calls[name] ?? 0) + 1;
  return { n: calls[name] };
};
let listGate: Promise<void> | undefined;

const articles = {
  list: async () => {
    const result = await count('list')();
    await listGate;
    return result;
  },
  latest: count('latest'),
  related: count('related'),
  findBySlug: count('slug'),
  update: count('update'),
};
const categories = {
  findAll: count('categories'),
  create: async () => {
    throw new Error('write failed');
  },
};

@Module({
  controllers: [ArticlesController, CategoriesController, LocationsController],
  providers: [
    { provide: ArticlesService, useValue: articles },
    { provide: CategoriesService, useValue: categories },
    { provide: LocationsService, useValue: { findAll: count('locations') } },
  ],
})
class CheckModule {}

async function main() {
  JwtAuthGuard.prototype.canActivate = () => true;
  const app = await NestFactory.create(CheckModule, { logger: false });
  await app.listen(0, '127.0.0.1');
  const base = await app.getUrl();
  const get = async (path: string) => (await (await fetch(base + path)).json()).n;
  const send = (method: string, path: string) => fetch(base + path, { method });
  const realNow = Date.now;

  try {
    // Repeat reads are served from cache; the URL is the key.
    for (const path of [
      '/articles',
      '/articles/latest',
      '/articles/slug/a/related',
      '/categories',
      '/locations',
    ]) {
      const first = await get(path);
      assert.equal(await get(path), first, `${path} should be cached`);
      assert.notEqual(await get(`${path}?lang=hi`), first, `${path} key`);
    }

    // View-counting and manager routes always reach the service.
    for (const path of ['/articles/slug/a', '/articles/admin']) {
      const first = await get(path);
      assert.equal(await get(path), first + 1, `${path} must not be cached`);
    }

    // Writes clear everything, including failed ones.
    let before = await get('/articles');
    await send('PATCH', '/articles/1');
    assert.notEqual(await get('/articles'), before, 'write should clear');
    before = await get('/locations');
    assert.equal((await send('POST', '/categories')).status, 500);
    assert.notEqual(await get('/locations'), before, 'failed write should clear');

    // A read that overlaps a write must not be cached.
    let release!: () => void;
    listGate = new Promise((resolve) => (release = resolve));
    const started = calls.list;
    const slow = get('/articles?race=1');
    while (calls.list === started) await new Promise((r) => setTimeout(r, 5));
    await send('PATCH', '/articles/1');
    release();
    listGate = undefined;
    assert.notEqual(await get('/articles?race=1'), await slow, 'stale read cached');

    // Scheduled publishing runs outside HTTP and must clear too.
    before = await get('/articles');
    const service = Object.create(ArticlesService.prototype);
    service.logger = { log() {}, warn() {} };
    service.repo = {
      find: async () => [{ id: '1' }],
      save: async (a: object) => a,
      findOne: async () => null,
    };
    service.dispatchPublish = async () => {};
    await service.publishDue();
    assert.notEqual(await get('/articles'), before, 'publishDue should clear');

    // Entries expire.
    before = await get('/articles');
    Date.now = () => realNow() + 3_500_000;
    assert.equal(await get('/articles'), before, 'entry expired early');
    Date.now = () => realNow() + 3_600_001;
    assert.notEqual(await get('/articles'), before, 'entry should expire');
    Date.now = realNow;

    // Oldest entries are evicted at the cap.
    before = await get('/categories?old=1');
    for (let i = 0; i < 100; i += 1) await get(`/locations?i=${i}`);
    assert.notEqual(await get('/categories?old=1'), before, 'cap not enforced');

    console.log('public-cache: all checks passed');
  } finally {
    Date.now = realNow;
    await app.close();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
