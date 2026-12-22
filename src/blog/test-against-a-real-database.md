---
title: "Test that your code does what you want it to, especially the database"
description: "A mocked count(*) returns 3, and the real one returns '3', so total + 1 is '31' in production and 4 in the test. Mock what you can't run, run Postgres for real, and give every test a database of its own."
date: 2026-12-22
packages: [pg-dolly]
tags: [testing, postgres, node, webdev]
---

# Test that your code does what you want it to, especially the database

<PostHeader />

This counts the saved notes, plus the draft that's open. Its test passes:

```js
export const countWithDraft = async db => {
    const { rows } = await db.query('SELECT count(*) AS total FROM note');
    return rows[0].total + 1;
};

test('counts the draft too', async () => {
    const db = { query: async () => ({ rows: [{ total: 3 }] }) };
    assert.equal(await countWithDraft(db), 4);
});
```

With three notes in a real Postgres, it returns `'31'`. `count(*)` is a `bigint`, and [pg](https://www.npmjs.com/package/pg) returns those as strings, because a JavaScript number can't hold every value. (`count(*)::int` fixes it.) The mock returned a number because whoever wrote it assumed a number, and the code was written on the same assumption. TypeScript doesn't catch it either, since [`@types/pg`](https://www.npmjs.com/package/@types/pg) gives you `any` for a row.

It's easy to write unit tests that cover your code line by line. Every line above is covered. Testing your code as more than the sum of its parts is more robust, and in my experience it's also _simpler_.

## I'm anti-mocking anything you can run

I didn't start there. At first I didn't use a real database in tests at all, only mocks. Then it was a shared test instance, where we'd spin up a schema and tear it down around the whole test run. That was manual work to manage, and it ran into issues whenever the tests failed in unexpected ways. Now every test gets its own database.

I've become very anti-mocking anything that _can_ be run directly, and Postgres is very easy to run locally. There are extreme cases. If you work at a low level and need to test a specific byte order out of a stream, it might be easier to mock that. But you should still _also_ have flows that aren't mocked, to show it works at all.

_Most_ people work at a higher level, with ORMs and typed responses, and mocking those is _so_ easy to get wrong, in shape or in behavior.

## "It's slower" might be true

A test against a real database is slower than a mock. I still think it's the better deal, for three reasons:

1. You're more confident in the results, so the next change and its review go faster. Nowadays those are the harder parts to scale.
2. You probably need fewer tests. If you have 100 little tests all doing little mocks, running each of them against a database adds up. Step back and test the full flow through your app, and you get the same coverage from fewer, less brittle tests. At the end of the day, those aren't meaningfully slow.
3. A task runner can lint, build and test another package while these run, so the speed of any one package's tests matters less.

## A transaction you roll back limits what you can test

The usual way to keep a shared database clean is to wrap each test in a transaction and roll it back. It's fast, but you're restricted in what you can even test. If the test or its setup is supposed to commit, you can't.

I had an agent run each of these on Postgres 18, and a test that rolls back misses all of them:

- A `DEFERRABLE INITIALLY DEFERRED` foreign key is only checked at commit, so the violation never shows up.
- `NOTIFY` is only delivered on commit, so a listener hears nothing.
- `now()` is the time the transaction started, so it's the same for the whole test.
- A second connection can't see the test's rows, so you can't test two requests racing.
- Once any statement fails, every later one fails too, even if your code caught the error.

Savepoints only get you around that last one. Even the foreign key still isn't checked, because releasing a savepoint isn't a commit.

## Give every test its own database

Without the rollback, tests need another way to stay apart. You don't want to leave a trail of thousands of junk rows, especially if each test has to add users first, and you don't want parallel tests racing to insert into the same tables.

Postgres can copy a whole database. So build the schema once, and copy it for each test:

```js
// db.js
import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import pg from 'pg';

const server = process.env.DATABASE_URL;
const urlOf = name => Object.assign(new URL(server), { pathname: name }).href;
const newName = prefix => `${prefix}_${randomUUID().replaceAll('-', '')}`;
const run = async (url, sql) => {
    const client = new pg.Client({ connectionString: url });
    await client.connect();
    try {
        await client.query(sql);
    } finally {
        await client.end();
    }
};

const template = newName('template');
await run(server, `CREATE DATABASE ${template}`);
await run(urlOf(template), await readFile('schema.sql', 'utf8'));

export const freshDatabase = async t => {
    const name = newName('test');
    await run(server, `CREATE DATABASE ${name} TEMPLATE ${template}`);
    t.after(() => run(server, `DROP DATABASE ${name} WITH (FORCE)`));
    return urlOf(name);
};

export const dropTemplate = () => run(server, `DROP DATABASE ${template}`);
```

This is the test from the top again, with nothing mocked. `schema.sql` only needs `CREATE TABLE note (id int PRIMARY KEY GENERATED ALWAYS AS IDENTITY, title text NOT NULL);`:

```js
import assert from 'node:assert/strict';
import { after, test } from 'node:test';
import pg from 'pg';
import { countWithDraft } from './notes.js';
import { dropTemplate, freshDatabase } from './db.js';

after(dropTemplate);

test('counts the draft too', async t => {
    const db = new pg.Client({ connectionString: await freshDatabase(t) });
    await db.connect();
    try {
        await db.query("INSERT INTO note (title) VALUES ('a'), ('b'), ('c')");
        assert.equal(await countWithDraft(db), 4); // fails: '31'
    } finally {
        await db.end();
    }
});
```

This test takes about 10 ms, with the database created and dropped in that time (the median of 100 runs, on Postgres 18.4 in a devcontainer). Each test file also builds its own template, which took about 30 ms, and the files can run in parallel. A bigger schema takes longer to copy: pg-dolly's docs have [50 to 60 ms for 500 tables](https://jacobley.github.io/leyman/packages/pg-dolly/guides/how-it-works#speed).

Those numbers are with `fsync=off`, which is fine for a server that only holds test data. With Postgres's default, each drop can take from 0.2 seconds to over a second.

If the process is killed, those databases stay behind. I wrote [pg-dolly](https://jacobley.github.io/leyman/packages/pg-dolly/), which cleans up after crashed runs and shares one template between test files until the schema changes. The design comes from Go's [pgtestdb](https://github.com/peterldowns/pgtestdb). If you have thousands of tests, read Brandur Leach's [comparison](https://brandur.org/fragments/pgtestdb) too, where reusing cleaned schemas made the suite about 3.5 times faster than cloning for each test.

## Connect as your app does

"Simple reads and writes" are often not as simple as you expect, once you account for row-level security, triggers, grants, or someone migrating the table out from under you.

A real database can hide them too, if your tests connect as `postgres`. A superuser skips row-level security and every grant, and a table's owner skips row-level security too unless you force it. With a policy that each user only sees their own notes, and one note each for two users, the superuser saw both and the app's role saw one. When the app's role inserted without a grant, it got `permission denied for table note`. The superuser never would.

So set up the test's data as the owner if you need to, then run your code with the role it has in production.

## When I'd skip it

One-off scripts. If it worked when you tried it, it will work when you need it, and there's nothing to maintain.

_Maybe_ an insanely large schema, if copying it really is too slow. But that sounds like your tests telling you about a design problem.

## Where to start

Pick one query that has a mock today, delete the mock, and run the code against a copy of your schema. `db.js` above is enough for that.
