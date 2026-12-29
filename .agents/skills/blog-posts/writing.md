# Writing a post

How a post should read. Agents drafting a post follow this, the cold read ([`cold-read.md`](./cold-read.md)) checks whether a stranger gets anything from it, and the AI-tell audit ([`ai-tells.md`](./ai-tells.md)) checks the prose.

## What the reader gets

A post is for someone who has never heard of leyman and won't install anything today. Settle these with the author before drafting (the questions are in [`SKILL.md`](./SKILL.md)), and keep them at the top of the drafting brief:

- **The reader and their situation**: "you delete a cache key after updating the row", not "users of lease-cache".
- **The takeaway**: one or two sentences the reader could use at work without our package, such as "a load already in flight can undo your invalidation, and a lock around the loader doesn't fix it". If it can't be said without naming the package, the material is probably a docs page: raise that with the author.
- **What the author thinks**: a judgement someone could disagree with, in his words.
- **What it improves**: how the topic makes development, the code or working life better, for someone on any stack. A walkthrough of something we built isn't a post, unless the feature is unusual enough to carry one (haywire against the rest of the DI ecosystem). Our packages come in as evidence, or as help with the setup.
- **The smallest thing that shows it**: a timeline, a few lines of code, one request and its wrong response. Best is something the reader can run without a leyman checkout, like the two dry runs in [`turborepo-lifecycle`](../../../src/blog/turborepo-lifecycle.md).

Then hold the draft to them:

- Every section serves the takeaway or answers a question it raises. Other true things found on the way (a second bug, a settings change, a list of small fixes) are a link, a line, or another post.
- Say when it matters and when it doesn't: how big, how often, what it costs against what it saves. "Was it worth it?" is the question readers ask of nearly every post here.
- When a theory turned out wrong, show what overturned it. "That turned out to be wrong" followed by the answer skips the part worth reading.
- The author's topic stays the topic. If the most useful thing is a side finding, ask him whether to lead with it.

## Voice

- The best sample of the author's voice is his answers to the questions for this post. Use his sentences as he wrote them, fixing only grammar, and put them where they carry the argument instead of in a closing section. A paraphrase usually loses the opinion: "it focuses on the problem, not the solution" is better than any smoothed version of it.
- In published posts, his voice is the "Nx thrives on micro-packages" paragraph in [`nx-lifecycle`](../../../src/blog/nx-lifecycle.md) and the mocks section of [`worktree-per-agent-session`](../../../src/blog/worktree-per-agent-session.md): direct, plain words, says what he'd do and why.
- One idea per sentence. His own long sentences stay, but they aren't a licence for a drafter to pack a cause, an exception and a parenthesis into one. Look again at any sentence over 35 words, and keep the post's average under 20, which [`ai-tells.md`](./ai-tells.md) has a command for.
- Rough means plain words and real detail, not choppiness. Don't add slang or one-word reveals ("Nope.", "the stuff"). Three sentences under eight words in a row is too many.
- First-hand detail comes from the record (commits, plans, session notes) or from the author. Where it's missing, ask him. Never invent a confusion, a wrong guess, a feeling or a motive.
- Say where your knowledge stops, once, at the spot it applies ("I haven't run it on Windows"), instead of hedging the whole post.
- When AI did part of the work, say so in one plain sentence where it matters, like "I didn't open the profile myself" in [`nx-cached-verify`](../../../src/blog/nx-cached-verify.md).
- Link the first mention of anything external (a package, an RFC, a spec section), picking the target as `SKILL.md`'s Links section says.

## Openings

- Start in the reader's situation, with the problem visible: the symptom, the wrong result, the timeline that goes wrong. A reader who has never heard of any project in the post should know by the end of the first paragraph what goes wrong and why they'd care. One sentence of stakes is enough; a paragraph on why the topic matters is too many.
- Name as few projects as the problem needs. A first paragraph with four package links reads as a dependency list. Our own repo and package come in once the problem is clear.
- Within the first three paragraphs, one sentence names the mechanism and the number, like "Swapping map[string]bool sets for sorted []uint64 slices helped cut heap use by 78%" ([Golang Weekly](https://golangweekly.com/issues/624)). A post with no measurement names the mechanism alone.
- Leave a reason to read on. When the opening gives the cause, the fix and "just upgrade", say what else is there: how it was found, or why it was hard to see.
- No list of what the post will cover, and no version list, dates or measurement conditions.
- The `description` follows the same rules: the result or the mechanism, no pitch. It's what the feed, dev.to and search results show.

## Titles

- A checkable claim, a result, a mechanism, or a count of real things. First person is fine, and so is an honest qualifier, like Lea Verou's "[The best dark mode toggle is probably none](https://lea.verou.me/blog/2026/dark-mode-toggles-2/)".
- About the reader's problem before our package. "Idempotency is easy until the second request is different" ([Dochia](https://blog.dochia.dev/blog/idempotency/)) works for someone who will never use the author's tool. When the post is about one of our packages, the title still says what it does for the reader.
- The body has to deliver exactly what the title claims.
- Not "Name: tagline", not a multiplier as hype ("10,000x faster"), not "You should", "Here's what surprised me" or "X is dead". A question only when it's the question the author actually had, like Josh Comeau's "[Why React Re-Renders](https://www.joshwcomeau.com/react/why-react-re-renders/)".
- The number in the title, the table and the closing are the same number.

## Structure

- Headings say what the section finds or answers ("Where I'd use the others"). Reference sections ("Run it yourself") keep plain labels. Sentence case, no emoji, nothing cute ("The Setup").
- After the opening has given the result, investigations and fixes go in the order things were found, dead ends included.
- Code shows the lines a reader needs to follow the argument. Anything longer that they'd rerun goes in the repo, linked.
- A diagram only where order or state over time matters (a sequence, a before/after). Never an inventory of components.
- Stop where the content stops: the command to rerun it, a check readers can run on their own setup, what's left, thanks, a link to the follow-up. No recap, no "key takeaways", no slogan as the last line, no pitch.
- Length is whatever the takeaway needs, usually 800 to 1,500 words. Past that, look for the second post inside it. "If you have half a page of thoughts, give me half a page" ([Marc Brooker](https://brooker.co.za/blog/2026/06/18/my-blog-and-ai.html)).

Common shapes, to vary rather than fill in (every post following one arc is itself a tell):

- **Comparison**: the strongest evidence first (the results table, or one worked before/after when the claim is about output shape), how it was measured, each tool's misses with the reason, where the others are the better pick, how to rerun.
- **Bug or upstream fix**: the puzzle or symptom in numbers, the hunt in order, the mechanism, the fix and its PR, what readers can check in their own setup.
- **Pattern or practice**: the problem the reader has too, then the idea that solves it, in terms that carry to any stack, then the author's repo as one worked example (links to the code, and only the gotchas someone copying it would hit). The reader should leave with the idea, not the author's config: the title can hint at the solution, but the post isn't a tour of the setup.
- **Design decision**: the constraint, the options with their costs, the choice, what it gave up, where the rejected option still wins. Rust's [RFC template](https://github.com/rust-lang/rfcs/blob/master/0000-template.md) questions are good prompts: why not do this, and could it live somewhere else?

## Numbers

- Each run is described once (versions, date, commit, command), in the section on how it was measured or beside the table, never in the opening. Every number says which run it's from. A derived number shows its arithmetic, and the arithmetic has to work.
- Say what changed between table rows, and explain each big gap. Brendan Gregg's test: "Can they explain why the benchmark result was X, and not 2X" ([active benchmarking](https://www.brendangregg.com/activebenchmarking.html))?
- Say how many runs a figure comes from and what it is (a median, a range, a single run), and whether it's cold or warm. Say which results tests assert and which are a snapshot.
- State the assumptions before a counterfactual number ("the count assumes...").
- Keep null and failed results in the table.
- The conclusion covers the workload measured and no more.

## Comparing your own library

- Before the first result that favours it, say you wrote it and the tests. Name the bias specifically, as [rebar](https://github.com/BurntSushi/rebar/blob/master/BIAS.md) does: "I may have selected a set of benchmarks that I knew well".
- Say when another tool is the better pick, and what yours costs. Give the verdict rather than balanced pros and cons.
- Run each competitor at its best documented setup, the way its users run it. Label tuned results separately, and say what couldn't be run and why.
- Probe suites: every cell traces to a test. Outcomes are pass, fail, allowed either way by the spec, and crashed; define "partial" in a legend; state what counts as a fail, including how undocumented features are treated. No total score as the headline.
- For each loss, say why: which keyword, which code path.
- Timings: absolute numbers next to any ratio, ratios only over the cases both tools ran, the hardware, and a correctness check next to each time (the output count).
- Credit competitors' strengths specifically, link issues filed upstream, and invite corrections.
