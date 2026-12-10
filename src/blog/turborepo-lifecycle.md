---
title: "Lifecycle stages for Turborepo, generated into turbo.json"
description: "I ported nx-lifecycle's stages to Turborepo as turbo-lifecycle. It writes each stage and hook as a plain task, with dependsOn filled in, into the turbo.json you commit, because as far as I know Turbo has nothing a tool can hook into to infer them."
date: 2026-12-10
packages: [turbo-lifecycle, nx-lifecycle]
---

# Lifecycle stages for Turborepo, generated into turbo.json

<PostHeader />

A [Turborepo](https://turborepo.dev/) repo I work in keeps adding packages (I'm a big fan of micro-packages, so even a single service gets split into utils, a data layer, routing, infra and so on, which makes it easier to know where to write code and leans better on caching), and as it grows we want one high-level framework of build, generate, test, lint and the rest that every package follows. It isn't required, but it keeps those decisions from being re-implemented or drifting package by package. In [Nx](https://nx.dev/) I get that from [nx-lifecycle](/blog/nx-lifecycle) (that post explains stages, hooks and bindings). [turbo-lifecycle](https://jacobley.github.io/leyman/packages/turbo-lifecycle/) is the same thing for Turbo: it takes the same kind of `lifecycle.json` and writes plain tasks, with every [`dependsOn`](https://turborepo.dev/docs/reference/configuration#dependson) filled in, into a `turbo.json` that you commit. Agents wrote most of it, under my direction.

The config is the stages with their hooks, and a binding from each of your tasks to the hook it runs in:

```json
{
    "stages": {
        "build": { "dependsOn": ["^build"], "hooks": ["pre", "run"] },
        "test": { "dependsOn": ["build"], "hooks": ["run"] }
    },
    "bindings": {
        "codegen": "build:pre",
        "compile": "build:run",
        "unit": "test:run"
    }
}
```

Running `pnpm turbo-lifecycle` turns each stage into a chain of tasks with no script (`build:_ → build:pre → build:run → build`), has each hook wait for the tasks bound to it, and adds the hook before its own to each bound task's `dependsOn`. This is the build half of what it writes for that config, where `codegen` and `compile` were already in the file with their `outputs`:

```json
{
    "tasks": {
        "codegen": { "outputs": ["src/generated/**"], "dependsOn": ["build:_"] },
        "compile": { "outputs": ["dist/**"], "dependsOn": ["build:pre"] },
        "build:_": {
            "description": "turbo-lifecycle: anchor of stage build",
            "dependsOn": ["^build"]
        },
        "build:pre": {
            "description": "turbo-lifecycle: hook pre of stage build",
            "dependsOn": ["build:_", "codegen"]
        },
        "build:run": {
            "description": "turbo-lifecycle: hook run of stage build",
            "dependsOn": ["build:pre", "compile"]
        },
        "build": {
            "description": "turbo-lifecycle: stage build",
            "dependsOn": ["build:run"]
        }
    }
}
```

Turbo runs a task that has no script by running what it depends on, so `turbo run test` runs codegen, the compiler and the tests of each package in that order (after the build of the packages it depends on), and skips a bound task in any package that has no script for it. The [turbo.json guide](https://jacobley.github.io/leyman/packages/turbo-lifecycle/guides/turbo-json) has the full table. Working out those lists from the stages, and validating the config, is the same code nx-lifecycle runs: both are built on [lifecycle-planner](https://www.npmjs.com/package/lifecycle-planner).

## Turbo has no plugin hook, so the tasks are committed

nx-lifecycle can run as an Nx plugin that infers its targets and writes nothing, and as far as I know Turbo has nothing a tool can hook into to do that, so the file is the only place for the generated tasks. The reason I wrote down when planning it was that nothing depends on turbo-lifecycle at run time, so a repo that drops it deletes `lifecycle.json` and keeps a `turbo.json` that works, to be edited by hand from then on. In CI it runs with `--check`, which writes nothing and fails listing the files that are out of date.

Since the generated tasks sit in the same file as yours, they need a marker (it's how the hooks of a stage you renamed get removed on the next run). Turbo rejects unknown keys in `turbo.json`, so the marker is the task's `description`, a field for documentation that doesn't change how the task runs. That sets the floor at turbo 2.7.5, the first release that accepts a `description` on a task.

## dependsOn is in Turbo's cache key, so lint gets its own stage

Under Nx, `dependsOn` decides what runs first (per its [inputs reference](https://nx.dev/reference/inputs), a task's hash is computed from the `inputs` it declares), and I'd assumed Turbo's `dependsOn` worked the same way, so I checked it by hand before writing any code that relied on it. The check was a task that only reads one file, ordered after the build:

```json
{
    "tasks": {
        "build": {},
        "lint": { "dependsOn": ["build"], "inputs": ["lint.config"] }
    }
}
```

Put that in a scratch pnpm workspace (a `git init`, `turbo` as a root devDependency, and one package `packages/a` whose `build` and `lint` scripts just `echo`, with a `src/index.ts` and a `lint.config`), and compare the hashes of two dry runs, which execute nothing. I ran it with turbo 2.11.13:

```sh
pnpm turbo run lint --dry=json | jq -r '.tasks[] | "\(.taskId) \(.hash)"'
echo '// an edit' >> packages/a/src/index.ts
pnpm turbo run lint --dry=json | jq -r '.tasks[] | "\(.taskId) \(.hash)"'
```

Both `a#build` and `a#lint` print a different hash the second time, though `lint`'s [`inputs`](https://turborepo.dev/docs/reference/configuration#inputs) don't cover the file that changed. Delete `"dependsOn": ["build"]`, repeat with another edit, and `a#lint`'s hash stays the same.

In Turbo's source, [`calculate_dependency_hashes`](https://github.com/vercel/turborepo/blob/c5ec6b7daecd18283bd3a931ff297f4dafcf3b71/crates/turborepo-task-hash/src/lib.rs#L797-L828) collects the hash of each task a task depends on, and those go into the task's own hash [beside its file hash](https://github.com/vercel/turborepo/blob/c5ec6b7daecd18283bd3a931ff297f4dafcf3b71/crates/turborepo-task-hash/src/lib.rs#L684-L689). Each of those already holds its own dependencies' hashes, so with `"dependsOn": ["^build"]` on `build`, an edit several packages down the graph changes `lint`'s hash too. The docs mention it only in passing: the [caching page](https://turborepo.dev/docs/crafting-your-repository/caching#task-inputs)'s table of what goes into a hash leaves it out, and an aside on the same page says a task "still misses cache when it depends on a changed JavaScript task, for example through `^build`".

I think it's a reasonable default, since depending on a task should mean you need what it wrote (otherwise there's little reason to run it first, beyond holding back an expensive task until the cheap ones pass), and with the hash coupled, forgetting to list that in `inputs` can't restore a stale result. The cost is that `dependsOn` can't put a task later without also rerunning it whenever anything earlier changed, which for a lint or a format check with narrow `inputs` is nearly every edit in the repo.

The stages I use under Nx run into that. leyman's `check` stage [depends on `build`](https://github.com/JacobLey/leyman/blob/main/leyman/main/lifecycle.json), which there only puts lint after the build, and copied into a Turbo repo it would have lint rerunning whenever the build's inputs changed. So the layout in turbo-lifecycle's [caching guide](https://jacobley.github.io/leyman/packages/turbo-lifecycle/guides/caching) gives cheap checks a stage with no `dependsOn`, and a last stage depends on both branches so there's still one thing to run:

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

With that, `lint` misses only when its own inputs change. The same split works in a hand-written `turbo.json`: give `dependsOn` only to tasks that read what an earlier task wrote. A check that does need the build output, like a type check against generated declarations, belongs after `build`, where rerunning it after a build change is correct.

Inside a stage the hash works the same way, since a task bound to `build:run` depends on `build:pre`, which depends on everything bound to it, so every `build:run` task misses when one `build:pre` task does. I'd add a hook only where the order is needed, and bind independent tasks to the same hook, where they run in parallel.

Turbo's own partial answer is [deferred hashing](https://turborepo.dev/docs/reference/configuration#deferred-hashing), from Turbo 2.10, where a task's `inputs` can swap a dependency's task hash for the hash of the outputs it declared. I haven't tried it against one of these chains; the generated stage and hook tasks declare no outputs, so I don't expect it to cut one.

## What you'd hit adopting it

- A script named like a stage collides with the stage's task, and turbo-lifecycle rejects it. With a `test` stage, rename the `test` script (`unit` above) and bind that.
- A `dependsOn` set in a package's own `turbo.json` replaces the root's list, hook included, so that package's `unit` would run before its `test` stage had started. turbo-lifecycle lists the packages with `turbo ls` (from the workspace's own `turbo`) and rewrites those lists the way it does the root's, along with any root `pkg#task` entry, which replaces the whole task for that package too. A package can't define a stage or hook task itself, because that would replace the generated one, and the run fails naming the file.
- A task with the marker and any other field (say `outputs`) is an error, since replacing or removing it would lose that field.
- It edits `turbo.json` one key at a time, so your comments and layout stay, but a comment right next to an entry it changes may move or go.
- Formatting goes through the workspace's Biome or Prettier. Biome rejects trailing commas that Turbo accepts, and then the run fails with every file restored.

## Try it

```sh
pnpm add -D turbo-lifecycle
pnpm turbo-lifecycle
pnpm turbo-lifecycle explain <package>
```

Install it in the workspace root next to `turbo`, with a `lifecycle.json` beside `turbo.json`. The second command writes the tasks, and `explain` prints what runs in which order for one package, read from Turbo's own dry run. It needs Node.js 24. Setup is in the [getting started guide](https://jacobley.github.io/leyman/packages/turbo-lifecycle/getting-started).
