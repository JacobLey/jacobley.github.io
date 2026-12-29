---
title: "Generate more of your code (no, not with AI)"
description: "Your error messages live in a config file, and a wrong parameter name shows the user 'No note with ID undefined'. Turn that config into code before it ships and the mistake doesn't compile."
date: 2026-12-29
packages: [populate-files, generated-signature]
tags: [javascript, typescript, node, webdev]
---

# Generate more of your code (no, not with AI)

<PostHeader />

Say your app keeps its error messages in a config file:

```js
// errors.json: { "noteNotFound": { "status": 404, "message": "No note with ID {id}" }, ... }
const errors = JSON.parse(await readFile('errors.json', 'utf8'));

const appError = (name, params) => {
    const { status, message } = errors[name];
    const filled = message.replace(/\{(\w+)\}/g, (_, key) => params[key]);
    return Object.assign(new Error(filled), { status });
};

throw appError('noteNotFound', { noteId: '7' });
```

The last line tells the user `No note with ID undefined`. The config calls the parameter `id`, and nothing checks that before somebody hits the error. TypeScript has no idea, because `JSON.parse` returns `any`. Import the file instead, and every message is [just a `string`](https://github.com/microsoft/TypeScript/issues/32063). You could move the messages into a TypeScript object marked `as const` and write types that catch it, but then nothing outside JavaScript can read them.

A script can read the same config and write a function for each error:

```ts
// @errors: 2353
export const noteNotFound = (params: { id: string }) =>
    Object.assign(new Error(`No note with ID ${params.id}`), { status: 404 });

throw noteNotFound({ noteId: '7' });
```

Now the same mistake doesn't compile. Nobody wrote that function by hand, and `errors.json` is still the only file you edit. This is the old kind of code generation, where the same config gives you the same code every time.

The config doesn't have to be JSON. It _is_ a nice "language" for this, because it tends to be readable for both humans and AI, and it's fairly language agnostic. But you could use YAML, or you could use code to generate more code! Use whatever you want, as long as it generates the code _deterministically_.

## You can read the code that runs

In the first version, `noteNotFound` is a key in some JSON. To know what the user will see, you have to read the config, then the code that interprets it, and run the two together in your head. That's harder when the interpreting happens inside a library. With the generated one, you (or an agent) can jump straight to the function and set a breakpoint in it.

If you commit it, it also shows up in review. Change a message in the config, or upgrade the generator, and the diff has every function that came out different. GitHub collapses files marked [`linguist-generated`](https://docs.github.com/en/repositories/working-with-files/managing-files/customizing-how-changed-files-appear-on-github) by default, so leave that off the ones you want someone to look at.

## The work happens once, in the build

Filling in an error message costs next to nothing. Other config is expensive to interpret, and usually that happens again every time a process starts. [Ajv](https://ajv.js.org/), which validates data against a [JSON Schema](https://json-schema.org/), is a good example because it's already a code generator. It writes a JavaScript function for your schema and runs it with `new Function`, at startup, in every process.

Ajv can also [write that function to a file](https://ajv.js.org/standalone.html) during the build. Here are both, through [juniper-validator](https://jacobley.github.io/leyman/packages/juniper-validator/), a wrapper I maintain, with four schemas and one validation each:

| A fresh Node.js process                      | Median time | Files loaded |
| -------------------------------------------- | ----------- | ------------ |
| Does nothing                                 | 12 ms       |              |
| Compiles the schemas when it starts          | 92 ms       | 127          |
| The same, without checking the schemas first | 57 ms       | 127          |
| Loads validators the build generated         | 17 ms       | 8            |

That's from 30 runs of each with Node.js 26 on Linux, and [the benchmark](https://github.com/JacobLey/leyman/tree/main/e2e/juniper-validator-standalone) has the command to rerun it. The third row is an Ajv option that skips validating the schemas themselves. In both of the slower rows, about 10 ms is loading the library that defines the schemas, and the generated file skips that too.

After startup there's no real difference, because it's Ajv's code either way: about 0.5 µs to validate a value, from a single rough run. So it matters for a CLI or a Lambda function, but not for a server that stays up for a week. The generated file also works where `new Function` is blocked, like a web page with a strict [Content Security Policy](https://developer.mozilla.org/en-US/docs/Web/HTTP/Guides/CSP).

## It leaves less for the AI to do

AI is the _very_ popular way of generating code, and it's non-deterministic. Ask it for ten of these functions and you have to read all ten, because any of them could be a little different. With a generator you read the generator once, and skim the diff when it changes.

The two work well together, though. To add another error, an agent only has to write this:

```json
"noteLocked": { "status": 423, "message": "{name} is editing this note" }
```

That's cheaper than writing the function, with a lot less to get wrong. The agent might not even need to know the underlying frameworks in play, like whatever turns that error into a response.

## It does need a build step

So does pretty much everything else, including JavaScript if you use TypeScript. A proper task runner helps with this a ton.

The build step can also save work. Say you add a `description` to an error in `errors.json`, and the generator doesn't use it. The generator runs again, and `errors.ts` comes out identical. If your tests list `errors.ts` as their input, and not `errors.json`, Nx sees nothing changed and skips them. In Turborepo, tests that depend on the generator's task rerun anyway, because [a task's hash includes the tasks it depends on](/blog/turborepo-lifecycle).

## Bad codegen drifts

People say generated code is ugly, or that nobody knows where a file came from. I'd challenge what was ugly. Codegen that's poorly done can definitely be worse, but it helps a lot if done right. Like many things, a proper system and documentation make the difference.

The bad version doesn't have a standardized process. Usually the code is only generated on demand, so nothing enforces that the "source of truth" and the actual code are the same, and nothing prevents someone from making manual edits.

## Write a small one if nothing exists

Look for prior art first. I wouldn't recommend writing your own [OpenAPI](https://www.openapis.org/) client, for example. Generators like [Hey API](https://www.npmjs.com/package/@hey-api/openapi-ts) already exist, and probably handle all the edge cases a lot better.

For config that only your app has, the generator can be small. This is the whole one for the errors above:

```js
import { readFile, writeFile } from 'node:fs/promises';

const errors = JSON.parse(await readFile('errors.json', 'utf8'));

const functions = Object.entries(errors).map(([name, { status, message }]) => {
    const keys = new Set([...message.matchAll(/\{(\w+)\}/g)].map(([, key]) => key));
    const params = keys.size ? `params: { ${[...keys].map(key => `${key}: string`).join('; ')} }` : '';
    const text = message.replace(/[`\\$]/g, '\\$&').replace(/\{(\w+)\}/g, '${params.$1}');
    return `export const ${name} = (${params}) =>\n    Object.assign(new Error(\`${text}\`), { status: ${status} });\n`;
});

const code = ['// Generated from errors.json by generate.mjs. Do not edit.\n', ...functions].join('\n');

if (process.argv.includes('--write')) {
    await writeFile('errors.ts', code);
} else if ((await readFile('errors.ts', 'utf8')) !== code) {
    throw new Error('errors.ts is out of date, run: node generate.mjs --write');
}
```

That's quick and easy to write, and it's mostly a one-time investment. `errors.ts` is committed, and CI runs the script without `--write`, so it fails if someone changed the config and forgot to regenerate, or edited the file by hand.

A bigger one takes more work: it formats its output, writes several files, and removes the ones it no longer generates. I wrote [populate-files](https://jacobley.github.io/leyman/packages/populate-files/) for the writing and checking, and [generated-signature](https://jacobley.github.io/leyman/packages/generated-signature/) to put a hash in the header. With the hash, you can tell that a file was edited by hand without running its generator.

## What convinced me was mostly outside Node

[Dagger](https://dagger.dev/) (the Java framework, no relation to Dagger the CI tool) showed me that dependency injection is possible at build time, and that it generates very efficient code. Frankly a lot of Java uses code generation, mostly because Java is so freaking verbose.

Then at Meta, we would codegen a lot of files, like endpoints and data models. We could provide config that itself was never part of the prod deployment, and get a bunch of code files that were actually maintained by platform teams. They could tweak and upgrade those over time, within the bounds of the config, and didn't have to mess with every single team's setup.

## What to commit

Commit generated code when it's necessary, or highly beneficial, to have it in version control. You don't need to include the `.js` files generated from your `.ts`. TypeScript can read the `.ts` file, even if the `.js` is what loads at runtime, so the dev experience is fine without it.

You probably do want to commit the API client generated from an OpenAPI spec. Your code imports it by name. You _can_ import the spec's JSON, but that isn't at all relevant to the client you want. Generating the client probably needs some extra config too, like what language it's in, how to format the types, and what request library to use.

For now, at least, you have to generate that file. TypeScript 7.1's [content mappers](https://devblogs.microsoft.com/typescript/announcing-typescript-7-1/#content-mappers) might flip everything on its head.

Some codegen also mixes in manual updates, with sections inside the file that the generator leaves alone. Those files obviously have to be in version control.

## When to leave it as config

Leave it when reading the config at runtime is just as good, safe and efficient. That's especially true for dev tools, where things like performance have minimal benefit.

There is no hard rule, and you can definitely swing too far in the other direction, so it's an engineering judgement call. For me the big requirement is that a task runner can automate the generation, and that the output doesn't need frequent updates or overrides. Then codegen is great. If you find yourself constantly needing to jump in to fix something, or you're just writing code via indirect config, it was the wrong move.
