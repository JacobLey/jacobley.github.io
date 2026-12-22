---
title: "Deleting a cache key can still leave the old value behind"
description: "A load that started before your update can finish after the delete, and cache the old row until its TTL runs out. A lock around the loader doesn't stop it. Memcache's leases do, and they also turn one load per instance into one load."
date: 2026-12-17
packages: [lease-cache]
tags: [node, redis, caching, javascript]
---

# Deleting a cache key can still leave the old value behind

<PostHeader />

You update a row, delete its cache key, and the next read still returns the old row. It keeps returning it until the TTL runs out, with no error anywhere. Another request was already loading that row when you changed it:

```text
reader (instance A)           writer (instance B)
───────────────────           ───────────────────
miss, start loading
  read the row (old)
                              update the row
                              delete the key
  cache what it read (old)
```

The delete ran when there was nothing in the cache to delete. The reader then cached the row it had read before the update, and it has no way of knowing that the row changed.

I ran three Node caching libraries through this ([BentoCache](https://www.npmjs.com/package/bentocache), [cache-manager](https://www.npmjs.com/package/cache-manager) and [cachified](https://www.npmjs.com/package/@epic-web/cachified)), and all three served the old row. I also wrote a small library that doesn't, so I'm not neutral here. What fixes it is checking, at the moment you write to the cache, that nobody has invalidated the key since you started loading.

## Does it matter for you?

The race needs a write to land between a load's database read and its cache write. With fast loads and rows that rarely change, that's a small window, and a short TTL limits the damage. It gets wider with slow loads, and more likely with keys that are read and written often. I haven't measured how often it happens in a real service.

It matters most where the user who made the change is the one who reads it back, or where the cached row decides something, like a permission.

You can test your own cache for it by holding a load open. In this test, `reader` and `writer` are two instances of your cache on the same store, as two pods would have, and `db` is whatever you use:

```js
const hasRead = Promise.withResolvers();
const release = Promise.withResolvers();

const slowRead = reader.getOrLoad('user:1', async () => {
    const name = await db.readName(1); // the old name
    hasRead.resolve();
    await release.promise; // hold the load open
    return name;
});
await hasRead.promise;

await db.rename(1, 'new name');
await writer.delete('user:1'); // nothing to delete yet
release.resolve();
await slowRead;

assert.equal(await reader.getOrLoad('user:1', () => db.readName(1)), 'new name');
```

Use two instances even if one is easier to set up, because some fixes only work inside one process. Someone [reported this race](https://github.com/jaredwray/cacheable/issues/1763) against cache-manager in November, and 7.2.11 added an opt-in fix, `preventStaleWrapWrites`. I ran 7.2.9, before it existed. Its docs say it protects deletes on the same cache instance, so I wouldn't expect it to help when another instance does the delete, but I haven't rerun it.

## A lock around the loader doesn't fix it

I found this out from the tests of a [read-through cache demo](https://jacobley.github.io/leyman/demos/read-through-cache/). I wanted to use existing packages where possible, and only add my own solutions where I found gaps. So the first version kept BentoCache's Valkey tier and wrapped the loader in a lock, and the demo's tests failed.

The reader in the timeline above could hold a lock the whole time and still cache the old row, because the writer never asks for the lock. All the lock decides is who loads.

## Cache the value only if the key wasn't invalidated

The fix is from [Scaling Memcache at Facebook](https://www.usenix.org/system/files/conference/nsdi13/nsdi13-final170_update.pdf) (section 3.2.1). On a miss, the reader stores a random token next to the key, called a lease. When it finishes loading, it caches the value only if its token is still there. In [Valkey](https://valkey.io/) or [Redis](https://redis.io/), that check and write are one Lua script, so nothing can run in between:

```lua
if redis.call('GET', KEYS[2]) ~= ARGV[1] then
    return 0
end
redis.call('SET', KEYS[1], ARGV[2], 'PX', ARGV[3])
redis.call('DEL', KEYS[2], KEYS[3])
return 1
```

`KEYS[1]` is the value and `KEYS[2]` the lease (`KEYS[3]` is for an option this post doesn't use). Invalidating deletes the value and the lease together. So in the timeline above, the reader comes back, finds its token gone, and caches nothing. Its own caller still gets the old row, but nobody after that does.

This relies on two things. The writer has to invalidate after its transaction commits, and loads have to read from the primary, because a lagging replica can hand back the old row after the invalidation.

The library I wrote for this is [lease-cache](https://jacobley.github.io/leyman/packages/lease-cache/). Agents wrote most of the code, under my direction. It's tested on edge cases like these, but it hasn't been stress tested or run under production traffic. Its [WHY file](https://github.com/JacobLey/leyman/blob/main/tools/lease-cache/WHY-LEASE-CACHE.md#why-it-is-correct) has the argument for why the check is enough.

## It also stops the stampede

Only one reader can hold the lease, so the others wait for its value instead of loading it themselves. That matters when a popular key expires and every instance misses it at once. BentoCache, cache-manager and cachified merge concurrent misses inside one process, so 5 instances make 5 loads where a lease makes 1.

For BentoCache, stopping at one process is a deliberate choice. Its [docs](https://bentocache.dev/docs/stampede-protection) point out that a load per instance is still far fewer than a load per request, and the maintainer [decided](https://github.com/Julien-R44/bentocache/issues/2) distributed locks weren't worth the complexity. I agree when loads are cheap and instances are few.

## What it costs

I wrote the comparison too, and its scenarios are the cases I built lease-cache for. Each library is set up as its docs show, with Valkey as its only store. Only lease-cache's column is asserted by tests. The others are what each library did in the nightly run of 2026-12-16 (one run, on GitHub Actions, at commit [`e5d5105`](https://github.com/JacobLey/leyman/commit/e5d510521f5675debbf18e5dcd10d763f8c3e658)):

|                                            | lease-cache 0.4.6 | BentoCache 1.6.1          | cache-manager 7.2.9       | cachified 5.7.2           |
| ------------------------------------------ | ----------------- | ------------------------- | ------------------------- | ------------------------- |
| Loads for 20 reads of one key, 5 instances | 1                 | 5                         | 5                         | 5                         |
| Next read after an invalidation mid-load   | new row           | old row, until it expires | old row, until it expires | old row, until it expires |
| Next read's load after the loader crashes  | 501 ms later      | 0 ms later                | 1 ms later                | 0 ms later                |
| Read with Valkey down                      | loads, returns    | loads, returns            | loads, returns            | rejects                   |
| Invalidate with Valkey down                | rejects           | resolves, deletes nothing | resolves, deletes nothing | rejects                   |
| Valkey commands for a miss / a hit         | 7 / 3             | 3 / 1                     | 2 / 1                     | 2 / 1                     |

The [comparison page](https://jacobley.github.io/leyman/packages/lease-cache/comparison) has the latest run.

The extra commands are there because Valkey counts each script and every command inside it. Waiting readers check for the value every 10 ms in this setup, so they can see it up to that much late.

The other cost is a crash. If the instance holding the lease dies mid-load, nobody else loads that key until the lease expires (500 ms here, to keep the test fast). How long a lease should be ranges massively depending on what the underlying query is doing, and there is no single right answer. Somewhere above the load's p99 is a reasonable start. Too long, and a crash means potentially waiting longer to get the data. Too short, and a slow load outlives its lease, so you accidentally duplicate the load on your source of truth. Neither one caches a wrong value.

## Check what a failed delete does, too

In the "Invalidate with Valkey down" row, BentoCache and cache-manager run with their documented options for serving reads while the store is down (cachified has no such option, so it rejects both). With those on, a delete that fails also resolves as if it had worked. The writer moves on, and the old value is served again once Valkey is back. The error does go to a logger or an event, so listen for it, or make sure a failed invalidation rejects.

## When I'd use something else

If a value that's stale for one TTL is acceptable, use BentoCache alone. It gives you a memory tier kept in sync across instances, grace periods and tags, and lease-cache has none of those. The demo runs both, with BentoCache's memory tier in front of lease-cache. That tier only keeps values lease-cache agreed to cache, or it would bring the same race back in memory.

## Run the comparison

From a checkout of [leyman](https://github.com/JacobLey/leyman), in its devcontainer:

```sh
nx run @leyman/e2e-lease-cache-comparison:comparison-report
```

If I've set one of the other libraries up worse than its docs say to, I'd like to know. Each one's setup is about 30 lines in [`libraries.ts`](https://github.com/JacobLey/leyman/blob/main/e2e/lease-cache-comparison/src/libraries.ts).

_Revised December 22:_ this post first led with the stampede, under the title "What do Node caches do when five processes miss the same key?". It also said cache-manager's fix wasn't released yet, which stopped being true on December 18.
