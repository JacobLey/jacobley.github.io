---
title: "100% test coverage is the bare minimum"
description: "Two passing tests and 100% coverage, and the shop still pays its staff to take a $100 item. Full coverage doesn't mean your code works, but a line no test has ever run is one you know nothing about."
date: 2026-12-23
tags: [testing, javascript, node, webdev]
---

# 100% test coverage is the bare minimum

<PostHeader />

This function has two tests, both passing, and [c8](https://www.npmjs.com/package/c8) reports 100% coverage of its lines and branches:

```js
export const priceOf = (price, { staff = false, clearance = false } = {}) => {
    let percentOff = 0;
    if (staff) {
        percentOff += 50;
    }
    if (clearance) {
        percentOff += 60;
    }
    return (price * (100 - percentOff)) / 100;
};

test('staff get 50% off', () => {
    assert.equal(priceOf(100, { staff: true }), 50);
});

test('clearance is 60% off', () => {
    assert.equal(priceOf(100, { clearance: true }), 40);
});
```

When a member of staff buys something on clearance, the shop pays them. `priceOf(100, { staff: true, clearance: true })` is `-10`. Two `if`s have four paths through them, and two tests are enough to cover every line.

You could take that as proof that 100% coverage isn't worth chasing. I take it the other way. If a function can be this wrong when every line has been tested, you know even less about the lines no test has ever run. 100% doesn't tell you the code works, but it's the least you can ask for before you start finding out.

## Which 20% are you fine with never having run?

That's my question for a team that's happy at 80%. If the last 20% is trivial, the tests should be trivial too, so write them. If it's complicated, those are the most important lines to cover!

There's one version of this I have sympathy for. A file has some logic and some config, and nobody wants to test the config. That makes sense, but most coverage tools can't tell the two apart inside a file. So the threshold gets lowered to make room for the config, and you just _hope_ that what you're missing is the config and not the logic. Config should be super easy to cover anyway, and at 100% any uncovered line fails the build, so you look at that line instead of guessing.

Covering those last lines has caught bugs for me. They're often not massive failures, but more "this config doesn't work exactly how I thought", and lots of off-by-ones. The higher payoff is that it forces you to write testable code from the start, and that code is easier to read, update and evolve.

## Hard to cover usually means hard to follow

When a line is hard to cover, ask what makes it hard. Is it five conditionals deep, and does it need a certain feature flag, a race condition and some existing state? No wonder that's hard!

- Break the logic into smaller functions, each with a much better defined scope.
- Use dependency injection to hand the code the config or feature flag you want to test.
- Confirm the race condition is actually possible. It might be dead code.

Sorting is a simple example. If your app only ever sorts a couple of entries, it's hard to hit every conditional in the sort logic through the app. Pull it out into a function that sorts any array of entities with a given interface, and you can test it on its own, trivially, without all the setup before it. It doesn't depend on a database or any other service either.

Confirming that a case is possible is sometimes easier said than done, but TypeScript code has a common case. There are times when you _know_ what a value is and the compiler doesn't:

```ts
const nameOf = (users: Map<number, { name: string }>, id: number): string => {
    if (!users.has(id)) {
        return 'unknown';
    }
    const user = users.get(id);
    if (user === undefined) {
        throw new Error('unreachable');
    }
    return user.name;
};
```

`has` already guarantees a result, but `get` still returns `| undefined`, so the second check is only there for the compiler. No test can reach that `throw`. A coverage report points straight at it, and the version without dead code is shorter:

```ts
const nameOf = (users: Map<number, { name: string }>, id: number): string =>
    users.get(id)?.name ?? 'unknown';
```

## When to skip a line

Some of those checks can't be rewritten away. In [leyman](https://github.com/JacobLey/leyman), my monorepo, every package has to be at 100% to pass CI, and there are 26 places that tell the coverage tool to ignore something. The biggest group, 12 of them, looks like this:

```js
} catch (error) {
    // Unreachable: reading a value throws only invalid values.
    /* c8 ignore next 3 */
    if (!(error instanceof InvalidValueError)) {
        throw error;
    }
```

It's the same flavor of weird TypeScript. The code in the `try` only throws one kind of error, but a caught error is always `unknown`. I want the check there in case that ever changes, and faking a different error just to run it would test nothing real. Most of the rest is code the tests aren't meant to run, like a script that's run by hand or the setup for a nightly benchmark.

There are also places where full coverage would take unnecessary splitting of code and fragile unit tests. At some point it's a judgement call to skip those, but that should definitely not be the norm. An ignore comment is at least visible, next to the line it skips and with the reason beside it. A threshold of 80% skips lines without telling you which.

## Getting there from 40%

Raise the bar gradually. "All new code has to be 100%" sounds good and is hard in practice, because new code means touching old code that has no tests. Changing that code _is_ risky, because it's untested, but that's reality. You can still require some coverage on new code, at whatever number your team can hold to, and raise it.

I also think there should be an intentional effort to go in and add coverage to the old code. It often isn't as simple as "just write test files". The code may need an overhaul before you can inject anything into it, and the tests may be coupled to some [mocked database](/blog/test-against-a-real-database). This is where real engineering happens, even if it isn't pretty.

## "Annoying to test" isn't an argument anymore

Agents make it even easier to say 100%, because they'll write the tests nobody wanted to. They'll also happily write a bunch of junk tests just to hit the number, and they don't care about the debt when those tests check the implementation instead of the behavior.

Guidance in a prompt isn't enough for that. Put guardrails in the code: only give the tests access to its contract, so they can't call or stub each function as they want.

For a service, that means tests that _actually_ start it and make local HTTP calls, instead of calling its functions. For a JavaScript package, it means the tests import it the way its users do:

```js
import { priceOf } from 'my-package'; // its contract
import { priceOf } from '#/local/internal/price.js'; // its insides
```

A package can import itself by name once its `package.json` has [`exports`](https://nodejs.org/api/packages.html#self-referencing-a-package-using-its-name). Some of this is self-enforced rather than a hard rule. A small function you pulled out, like the sort, has a contract of its own, so testing it directly is fine.

The same goes for mocks. Are you capturing that something happened because it's part of the contract, or because calling the actual database would be too hard? An agent won't ask itself that, so it takes actual engineering knowledge from you.

## What comes after 100%

For `priceOf`, one more test that combines both discounts would do it. So would a [property test](https://fast-check.dev/) that tries every combination and checks that the price never goes below zero. Coverage can't tell you to write either one.

After that, push the scope of the tests higher. End-to-end tests check several systems at once, and canary tests check that the system works in production. They usually don't add anything to your coverage number, and they're worth having anyway.

Mutation testing and property tests are nice for the weird edge cases, when you have some downtime. Mutation testing makes small changes to your code, like turning `<` into `<=`, and tells you which ones no test noticed. [StrykerJS](https://stryker-mutator.io/docs/stryker-js/introduction/) does it for JavaScript. Somebody has to judge each change that got through, so I don't run it on every commit.

It's a good way to see how far 100% gets you. [haywire](https://jacobley.github.io/leyman/packages/haywire/) was already at 100% coverage, and [205 of about 1,700 changes](https://github.com/JacobLey/leyman/commit/f1897d2fbf5322a4948dd6362d391bce682488f5) got past its tests. About 50 of those turned out to be harmless. The rest were missing checks, code that did nothing, and a real bug, where [an error blamed the wrong dependencies](https://github.com/JacobLey/leyman/commit/467e9b80f3abb8f4b0c056274d6ad58a942c84c1). In [genever](https://jacobley.github.io/leyman/packages/genever/), also at 100%, it found generated types that [rejected valid data](https://github.com/JacobLey/leyman/commit/838cec17d9852ee09ec3d9e74b5d74a04e7c2457).

You also don't stay at 100% for free. We're always adding code and features that need tests of their own, so investing in proper test setup and patterns early continues to pay dividends.

## Turn it on

```sh
npx c8 --all --src src --check-coverage --lines 100 --branches 100 --functions 100 node --test
```

It works with any test runner in place of `node --test`, exits with an error when anything is below 100, and lists the lines no test ran.

Don't leave out `--all`. Without it, c8 only counts files that your tests load, so a file with no tests at all doesn't lower the number. Node.js's [built-in coverage](https://nodejs.org/api/test.html#collecting-code-coverage) works that way too: I gave it a project with one tested file and one that nothing imported, and it passed at 100%.

If you're nowhere near 100 today, set the thresholds to what you have now, and raise them as you add tests.
