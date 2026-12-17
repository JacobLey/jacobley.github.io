---
title: "What do Node caches do when five processes miss the same key?"
description: "BentoCache, cache-manager and cachified each merge concurrent misses inside one process, so 5 instances reading one missing key load it 5 times. lease-cache takes a lease in Valkey and loads it once, which also stops a load that started before an invalidation from caching the old row."
date: 2026-12-17
packages: [lease-cache]
tags: [node, redis, caching, javascript]
---

# What do Node caches do when five processes miss the same key?

<PostHeader />

The read-through caches I looked at for Node all merge concurrent misses for a key into one load, and all of them do it per process, with nothing shared between instances. In last night's run of a comparison I keep in [leyman](https://github.com/JacobLey/leyman), 5 instances each read the same missing key 4 times at once, and [BentoCache](https://www.npmjs.com/package/bentocache), [cache-manager](https://www.npmjs.com/package/cache-manager) and [cachified](https://www.npmjs.com/package/@epic-web/cachified) each turned those 20 reads into 5 database loads (one per instance). [lease-cache](https://jacobley.github.io/leyman/packages/lease-cache/) turned them into 1, because the first reader to miss takes a lease in [Valkey](https://valkey.io/) and every other instance waits for its value.

I wrote lease-cache and the comparison, and the scenarios are the cases I built lease-cache for. Agents wrote most of the code, under my direction. lease-cache has run in its tests and in leyman's read-through cache demo, which check edge cases like the ones below. I haven't stress tested it, or run it under production traffic.

## One load per process is a deliberate choice

BentoCache's [stampede protection page](https://bentocache.dev/docs/stampede-protection) makes the case for stopping at one process. Its example is 10 [PM2](https://www.npmjs.com/package/pm2) instances and 10k requests for an expired key: "there will be more than one query to the database, but still far fewer than 10k. Because each instance of your app will have its own lock system." The maintainer looked at distributed locks and [decided they weren't worth the complexity](https://github.com/Julien-R44/bentocache/issues/2) for v1.

That's a fair trade when a load is cheap and the instances are few, and it gets worse as either grows. I built lease-cache because I wanted a shared tier for leyman's [read-through cache demo](https://jacobley.github.io/leyman/demos/read-through-cache/) that loads each key once across instances, but the problem I was more interested in is one any service that caches database rows can hit, and per-process merging doesn't touch it: a load already in flight quietly undoing an invalidation.

## An invalidation that doesn't stick

The usual way to keep a cache current is to delete the key after you change the row. A load that is already running can undo that:

```text
reader (instance A)           writer (instance B)
───────────────────           ───────────────────
miss, start loading
  read the row (old)
                              update the row
                              invalidate the key
  cache what it read (old)
```

The invalidation ran when there was nothing to delete yet, so the reader then writes the row it read before the update, and every instance serves it until the TTL runs out (a minute in the comparison). The next read after this returns the old row for all three libraries.

Someone [reported this against cache-manager](https://github.com/jaredwray/cacheable/issues/1763) last month with a single process and an in-memory store, and the maintainer [merged an opt-in fix](https://github.com/jaredwray/cacheable/pull/1764), `preventStaleWrapWrites`, which isn't in a release yet (7.2.9 is the latest). It covers deletes on the same cache instance, and its docs say writes from other instances are out of scope, so it wouldn't change the comparison's result, where the writer is another instance.

## A lock around the loader wasn't enough

I wanted the demo to use existing packages where it could, and only add my own where they left a gap, so its first version kept BentoCache's own Valkey tier and wrapped the loader in a lock. The demo's tests showed that failing two ways. BentoCache writes the value after the factory returns, so the lock couldn't be released after a successful write (a waiting instance would take it, find nothing cached yet, and load again). And the write couldn't be made conditional on still holding the lock, so the invalidation race stayed open: a lock decides who loads, and has no say in whether what they loaded may still be cached.

## Leases, from memcache

What I used instead comes from [Scaling Memcache at Facebook](https://www.usenix.org/system/files/conference/nsdi13/nsdi13-final170_update.pdf) (section 3.2.1). On a miss, the reader takes a lease on the key: a random token, stored next to the value with `SET ... NX PX leaseMs`, unless someone else already holds it. Readers that find the lease taken poll for the value. When the lease holder finishes loading, it caches the value only if the lease still holds its token:

```lua
if redis.call('GET', KEYS[2]) ~= ARGV[1] then
    return 0
end
redis.call('SET', KEYS[1], ARGV[2], 'PX', ARGV[3])
redis.call('DEL', KEYS[2], KEYS[3])
return 1
```

`invalidate` deletes the value and the lease together. So in the timeline above, the reader's fill finds its token gone and caches nothing (it still returns what it loaded to its own caller, which was current when the read started). Valkey runs each script atomically, so nothing can happen between the check and the write. The [WHY file](https://github.com/JacobLey/leyman/blob/main/tools/lease-cache/WHY-LEASE-CACHE.md#why-it-is-correct) has the argument for why that's enough, and what it relies on (invalidate after the commit, and load from the primary, not a lagging replica). The demo now uses lease-cache as its shared tier, with BentoCache's memory tier in front of it ([its README](https://github.com/JacobLey/leyman/tree/main/demos/read-through-cache#lease-cache-one-load-across-instances-and-no-outdated-values) has the details).

## The comparison

Each library is [set up](https://github.com/JacobLey/leyman/blob/main/e2e/lease-cache-comparison/src/libraries.ts) as its documentation shows, with Valkey as its only store, and each instance has its own connection and its own cache object, so whatever a library merges in memory stays inside one instance, as it would across processes. The [scenarios](https://github.com/JacobLey/leyman/blob/main/e2e/lease-cache-comparison/src/scenarios.ts) hold each load back by hand until every instance has started or is waiting, so the counts don't depend on timing (the crash row is the one exception, since it measures time). Tests only assert lease-cache's results: the other columns are what each library did in this run.

From the nightly run of 2026-12-16 (one run, on GitHub Actions, at leyman commit [`e5d5105`](https://github.com/JacobLey/leyman/commit/e5d510521f5675debbf18e5dcd10d763f8c3e658)):

|                                            | lease-cache 0.4.6 | BentoCache 1.6.1          | cache-manager 7.2.9       | cachified 5.7.2           |
| ------------------------------------------ | ----------------- | ------------------------- | ------------------------- | ------------------------- |
| Loads for 20 reads of one key, 5 instances | 1                 | 5                         | 5                         | 5                         |
| Next read after an invalidation mid-load   | new row           | old row, until it expires | old row, until it expires | old row, until it expires |
| Next read's load after the loader crashes  | 501 ms later      | 0 ms later                | 1 ms later                | 0 ms later                |
| Read with Valkey down                      | loads, returns    | loads, returns            | loads, returns            | rejects                   |
| Invalidate with Valkey down                | rejects           | resolves, deletes nothing | resolves, deletes nothing | rejects                   |
| Valkey commands for a miss / a hit         | 7 / 3             | 3 / 1                     | 2 / 1                     | 2 / 1                     |

BentoCache runs on [ioredis](https://www.npmjs.com/package/ioredis), cache-manager on [Keyv](https://www.npmjs.com/package/keyv) with [`@keyv/redis`](https://www.npmjs.com/package/@keyv/redis), and cachified on [`cachified-redis-adapter`](https://www.npmjs.com/package/cachified-redis-adapter) with [node-redis](https://www.npmjs.com/package/redis). The [comparison page](https://jacobley.github.io/leyman/packages/lease-cache/comparison) shows the latest run, with the client versions.

## What the lease costs

A miss in lease-cache runs two scripts (read-or-lease, then fill), and Valkey counts each script and every command inside it, so that's 7 commands where the others send 2 or 3, and a hit is 3 (one script, a `GET` and a `PTTL`) where theirs is 1. Waiting readers poll every `pollMs` (10 ms in the comparison), so they also see the value up to that late, where a pub/sub design would hear about it sooner and need a subscriber connection per process to do it.

If the instance holding the lease dies mid-load, nobody loads that key until the lease runs out, while the other three load again at once. The comparison uses a 500 ms lease to keep the test fast, hence 501 ms. There's no single right `leaseMs` for real use, since it depends on what the load does, but the trade-off is always the same. Too short, and a slow load outlives its lease, so another instance takes the lease and loads too (a duplicate load, though never a wrong cached value). Too long, and a crash leaves every reader of that key waiting that long before anyone loads it. Somewhere above the load's p99 is a reasonable start (the README's example uses 5 seconds). `waitMs` is the same trade-off from the reader's side: a reader that gives up waiting loads on its own without caching, so set it below how long the load usually takes and the waiting readers all hit the database at once, which is the stampede again.

lease-cache also has no memory tier, no stale-while-revalidate when a value expires, no tags, and stores only in Valkey or [Redis](https://redis.io/). BentoCache has all of those, which is why the demo keeps it on top.

## When Valkey goes down

BentoCache's `suppressL2Errors` and Keyv's `throwOnErrors: false` are the documented ways to keep serving reads when the store fails (the first is on by default whenever BentoCache has a memory tier, the second is Keyv's default), and with them on, a failed delete resolves too. The error still goes to BentoCache's logger (if you've configured one) or Keyv's `error` event, but the writer that just changed a row and awaited the delete can't tell from the result that the old value is still in Valkey, to be served again once Valkey is back. cachified has no such option, so its reads and invalidations both reject.

lease-cache splits the two. With `onUnavailable`, a read that hits a Valkey error loads the value and returns it without caching, and `invalidate` always rejects, so the writer that would otherwise leave the old row behind for a whole TTL finds out and can retry.

## Where the others are the better pick

If you run a few instances, your loads are cheap, and a value that's stale for one TTL after a change is acceptable, BentoCache alone gives you more: a memory tier kept in sync across instances, grace periods and tags, with one load per instance, and a hit that costs Valkey one command where lease-cache runs 3. lease-cache is for the shared tier underneath, when the loads are expensive enough that one per instance hurts, or when a change has to show up on the next read.

## Run it yourself

From a checkout of leyman, in its devcontainer (which runs Valkey at `valkey:6379`):

```sh
nx run @leyman/e2e-lease-cache-comparison:comparison-report
```

It writes `e2e/lease-cache-comparison/report/lease-cache.json`. It can't run in the browser, since it needs Valkey. If I've set one of the other libraries up worse than its docs say to, I'd like to know: the adapters are about 30 lines each, in [`libraries.ts`](https://github.com/JacobLey/leyman/blob/main/e2e/lease-cache-comparison/src/libraries.ts).
