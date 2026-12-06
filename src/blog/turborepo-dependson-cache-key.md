---
title: "In Turborepo, dependsOn is part of the cache key"
description: "A Turborepo task's hash includes the hashes of the tasks in its dependsOn, so a lint ordered after build misses the cache on every source edit, whatever its inputs say. Where to put cheap checks so they keep hitting, and the layout turbo-lifecycle generates for it."
date: 2026-12-06
packages: [turbo-lifecycle, nx-lifecycle]
---

# In Turborepo, dependsOn is part of the cache key

<PostHeader />

Take a [Turborepo](https://turborepo.dev/) task that only reads one file, and order it after the build:

```json
{
    "tasks": {
        "build": {},
        "lint": { "dependsOn": ["build"], "inputs": ["lint.config"] }
    }
}
```

Edit a source file (which `lint`'s [`inputs`](https://turborepo.dev/docs/reference/configuration#inputs) don't cover) and `lint` misses the cache anyway. A task's hash includes the hash of every task in its [`dependsOn`](https://turborepo.dev/docs/reference/configuration#dependson), and since `build`'s hash covers the source file, `lint`'s hash changes with it. Remove the `dependsOn` and the same edit leaves `lint`'s hash alone.

I found this while planning [turbo-lifecycle](https://jacobley.github.io/leyman/packages/turbo-lifecycle/) (it brings nx-lifecycle's stages to Turbo), when I was checking how Turbo would treat a chain of generated tasks, and I checked it by hand before writing any code. I came from [Nx](https://nx.dev/), where `dependsOn` decides what runs first and, per its [inputs reference](https://nx.dev/reference/inputs), a task's hash is computed from the `inputs` it declares, so I'd been treating order and invalidation as two separate settings.

## Check it in a scratch directory

It takes a dry run, so nothing executes. I ran this with turbo 2.11.13 and pnpm. Make a directory with `git init`, a root `package.json` with `turbo` as a devDependency and a `packageManager` field, a `pnpm-workspace.yaml` listing `packages/*`, and one package `packages/a` whose `build` and `lint` scripts just `echo`, with a `src/index.ts` and a `lint.config` beside them. Put the `turbo.json` above in the root, then:

```sh
pnpm install
pnpm turbo run lint --dry=json | jq -r '.tasks[] | "\(.taskId) \(.hash)"'
echo '// an edit' >> packages/a/src/index.ts
pnpm turbo run lint --dry=json | jq -r '.tasks[] | "\(.taskId) \(.hash)"'
```

Both `a#build` and `a#lint` print a different hash the second time, though `lint.config` wasn't touched. Delete `"dependsOn": ["build"]` from `lint`, repeat with another edit, and `a#lint` prints the same hash before and after. (The values depend on your machine and versions, so only compare them with each other.)

## Where Turbo does it, and where it says so

In Turbo's source, [`calculate_dependency_hashes`](https://github.com/vercel/turborepo/blob/c5ec6b7daecd18283bd3a931ff297f4dafcf3b71/crates/turborepo-task-hash/src/lib.rs#L797-L828) collects the hash of each task a task depends on, and those go into the task's own hash [beside its file hash](https://github.com/vercel/turborepo/blob/c5ec6b7daecd18283bd3a931ff297f4dafcf3b71/crates/turborepo-task-hash/src/lib.rs#L684-L689). Each of those hashes already holds its own dependencies' hashes, so it carries all the way up: with the usual `"dependsOn": ["^build"]` on `build`, an edit in a package several levels down the dependency graph changes `lint`'s hash here.

The docs mention it only in passing. The [caching page](https://turborepo.dev/docs/crafting-your-repository/caching#task-inputs) has a table of what goes into a package's hash and dependency hashes aren't in it, but an aside on the same page says a task "still misses cache when it depends on a changed JavaScript task, for example through `^build`", and the hashing crate's [README](https://github.com/vercel/turborepo/blob/c5ec6b7daecd18283bd3a931ff297f4dafcf3b71/crates/turborepo-task-hash/README.md) lists "Dependencies' hashes". The plainest statement I found is the first line of a [pull request](https://github.com/vercel/turborepo/pull/15036) that was closed unmerged: "A task's hash includes the hashes of the tasks it depends on."

I think it's a reasonable default. A task ordered after `build` usually reads something `build` wrote, and with the hash coupled, forgetting to list that in `inputs` can't restore a stale result. What it costs is that you can't say "run this later" without also saying "and rerun it whenever anything earlier changed", and for a lint or a format check with narrow `inputs`, that means rerunning on nearly every edit in the repo.

## Lay the tasks out around it

The fix in any Turbo repo is to give `dependsOn` only to tasks that really read what came before. Cheap checks that only read source go in a task that depends on nothing, and one final task depends on both branches so there's still a single thing to run:

```json
{
    "tasks": {
        "build": { "dependsOn": ["^build"], "outputs": ["dist/**"] },
        "lint": { "inputs": ["lint.config", "src/**"] },
        "test": { "dependsOn": ["build"] },
        "verify": { "dependsOn": ["lint", "test"] }
    }
}
```

`turbo run verify` still runs all of it (Turbo runs a task that has no script by running its dependencies), and `lint` now misses only when its own inputs change. A check that does need the build output, like a type check against generated declarations, belongs after `build`, where rerunning it after a build change is correct.

This is a different layout from the one I use under Nx. leyman's `check` stage [depends on `build`](https://github.com/JacobLey/leyman/blob/main/leyman/main/lifecycle.json), which there only puts lint after the build, and the same stages copied into a Turbo repo would have lint rerunning whenever the build's inputs changed.

Turbo's own partial answer is [deferred hashing](https://turborepo.dev/docs/reference/configuration#deferred-hashing), from Turbo 2.10: an entry like `{ "mode": "dependencyOutputs" }` in a task's `inputs` swaps a dependency's task hash for the hash of the outputs it declared. That helps a task that does read the build output when a source edit leaves that output byte-for-byte the same. It needs the producing task to declare `outputs`, and it does nothing for a lint that never needed the build in the first place, since an edited source file usually changes what the build writes.

## turbo-lifecycle, as one example

A Turborepo repo I work in wanted the stages I have in Nx from [nx-lifecycle](/blog/nx-lifecycle) (that post explains stages, hooks and bindings, so I won't repeat it here). turbo-lifecycle takes the same kind of `lifecycle.json` and writes plain tasks into `turbo.json`. Agents wrote most of it, under my direction. The [caching guide](https://jacobley.github.io/leyman/packages/turbo-lifecycle/guides/caching)'s config is the layout from the last section:

```json
{
    "stages": {
        "check": { "hooks": ["lint"] },
        "build": { "dependsOn": ["^build"], "hooks": ["pre", "run"] },
        "test": { "dependsOn": ["build"], "hooks": ["run"] },
        "verify": { "dependsOn": ["check", "test"] }
    },
    "bindings": {
        "lint": "check:lint",
        "compile": "build:run",
        "unit": "test:run"
    }
}
```

Each stage becomes a chain of script-less tasks (`build:_ → build:pre → build:run → build`), each bound task gets the hook before its own added to its `dependsOn` (`compile` waits on `build:pre`), and that's done in the root `turbo.json` and in any package `turbo.json` that sets its own `dependsOn`. The [turbo.json guide](https://jacobley.github.io/leyman/packages/turbo-lifecycle/guides/turbo-json) has the full table.

The hash rule applies inside a stage too. A task bound to `build:run` depends on `build:pre`, which depends on everything bound to it, so every `build:run` task misses when one `build:pre` task does. So add a hook only where the order is needed, and bind independent tasks to the same hook, where they run in parallel. I haven't tried deferred hashing against one of these chains; the generated stage and hook tasks declare no outputs, so I don't expect it to cut one.

The generated tasks are committed. nx-lifecycle can run as an Nx plugin that infers its targets and writes nothing, and as far as I know Turbo has nothing a tool can hook into to do that, so the file is the only place for them. The reason I wrote down when planning it was the other side of that: nothing depends on turbo-lifecycle at run time, so a repo that drops it deletes `lifecycle.json` and keeps a `turbo.json` that works. In CI it runs with `--check`, which writes nothing and fails listing the files that are out of date.

What you'd hit adopting it:

- A script named like a stage collides with the stage's task, and turbo-lifecycle rejects it. With a `test` stage, rename the `test` script (`unit` above) and bind that.
- Generated tasks are marked through their `description` (`"turbo-lifecycle: hook run of stage build"`), because Turbo rejects unknown keys in `turbo.json`. That sets the floor at turbo 2.7.5, the first release that accepts a task `description`.
- It edits `turbo.json` one key at a time, so your comments and layout stay, but a comment right next to an entry it changes may move or go.
- Formatting goes through the workspace's Biome or Prettier. Biome rejects trailing commas that Turbo accepts, and then the run fails with every file restored.

## Try it

```sh
pnpm add -D turbo-lifecycle
pnpm turbo-lifecycle
pnpm turbo-lifecycle explain <package>
```

Install it in the workspace root next to `turbo`, with a `lifecycle.json` beside `turbo.json`. The second command writes the tasks, and `explain` prints what runs in which order for one package, read from Turbo's own dry run. It needs Node.js 24. Setup is in the [getting started guide](https://jacobley.github.io/leyman/packages/turbo-lifecycle/getting-started).
