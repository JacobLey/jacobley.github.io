---
name: blog-posts
description: Writing and publishing a blog post (frontmatter, links, type-checked examples, live reports, covers, the RSS feed and dev.to)
---

# Blog posts

A post is `src/blog/<slug>.md`, served at `https://jacobley.github.io/blog/<slug>`. Once merged to `main` it is deployed, listed on `/blog/`, in the RSS feed (`/blog/feed.xml`) and in `/llms.txt`, so drafts stay out of `main` until they should go live. A slug is permanent: the URL is the canonical one dev.to and search engines point at.

## A post

- Frontmatter: `title`, `description`, `date` (`YYYY-MM-DD`, the publication date) and optionally `packages`, the slugs of the leyman packages it is about, and `tags`, up to four dev.to tags (lowercase letters and digits), which the feed carries as `<category>`s for dev.to's import. A slug must be listed in [`.vitepress/leyman.ts`](../../../.vitepress/leyman.ts): add it there the first time a post names it.
- `<PostHeader />` right under the title: the date, the packages and a link back to all posts.
- The build fails when a field is missing, a slug isn't listed, a tag isn't in dev.to's form, or `<PostHeader />` is missing ([`.vitepress/blog.ts`](../../../.vitepress/blog.ts)).
- Numbers come from a generated, reproducible report, and the post says how to rerun it.

## Writing

How a post reads (what the reader gets, voice, openings, titles, numbers, comparing our own libraries) is in [`writing.md`](./writing.md). From idea to review:

1. **Research** the repo, commits and reports, and list what's surprising or useful to someone who doesn't use our packages.
2. **Ask the author, before drafting.** Put these in chat with a guess for each, and keep his answers word for word for the brief. Don't leave notes in the draft for him to fill in later.
   - What would you tell a colleague who's about to hit this?
   - What do most people get wrong here, or what do you disagree with?
   - What did you try or assume first, and what changed your mind?
   - When is it not worth doing?
   - Proposed takeaway and title: does the post lead with the right thing? A finding that would change his topic is a question here, never a decision.
3. **Brief and draft**: the reader, the takeaway, his answers verbatim, the smallest thing that shows it, then the facts. Most of the research shouldn't make it in.
4. **Cold read** by a fresh agent, with [`cold-read.md`](./cold-read.md). Fix the structure.
5. **AI-tell audit** by another fresh agent, with [`ai-tells.md`](./ai-tells.md).
6. **The author reviews.** Give him the draft with the cold reader's answers to questions 4 to 7.

## Links

Chosen by what the reader needs at that point:

- **Leyman packages: their docs pages**, as absolute URLs under `https://jacobley.github.io/leyman/packages/<slug>/`, not npm or GitHub. Site paths (`/blog/...`) only for this site's own pages. Never put a page at a top-level path that names a project site (`/leyman/`): GitHub Pages would serve this site's page instead of the project's.
- **Other projects' packages: npm** (or their own docs site, when the point is a feature). Neutral, and shows the version the post names.
- **Code, data and issues: GitHub**, pinned to `main`. Where a reader would check a claim, link the file that backs it.

## Live reports

Live comparison components and in-browser benchmarks document packages, so they stay on the leyman docs site (genever's is `/leyman/packages/genever/comparison`). A post carries a dated static table of the run it describes and links to the live page.

## Examples are type-checked

Every `ts` block is type-checked by twoslash when the site builds, with [`tsconfig.twoslash.json`](../../../tsconfig.twoslash.json); an unexpected error fails the build. Mark an intended error with `// @errors: <codes>`, and hide setup code above `// ---cut---`. An example that imports a package needs that package's published version as a devDependency, at least 7 days old like every dependency.

## The feed

The feed carries each post's full content for sites that import it (dev.to): site paths become absolute URLs, code blocks lose highlighting and twoslash directives (only the code after `// ---cut---` is kept), `<PostHeader />` is dropped, and any other component becomes a link to the post ([`.vitepress/feed.ts`](../../../.vitepress/feed.ts)). So a post must read well without components.

## Covers

A post may have a cover: a 1000×420 PNG (dev.to's cover size) at `src/public/blog/covers/<slug>.png`, served at `/blog/covers/<slug>.png`. It is only for link previews (the post's `og:image`, with `twitter:card` set to `summary_large_image`) and for uploading to dev.to by hand, and isn't shown on the page.

- Covers are drawn outside this repository and committed as PNGs. The build fails when a cover has no post with its slug, or isn't a 1000×420 PNG ([`.vitepress/covers.ts`](../../../.vitepress/covers.ts)).
- Not under `/blog/<slug>/`: a folder named like a post's clean URL can make GitHub Pages redirect the post to `/blog/<slug>/`.
- Every page gets Open Graph tags ([`.vitepress/head.ts`](../../../.vitepress/head.ts)); a post without a cover gets a preview without an image.

## Publishing

1. Draft on a branch. HTML comments are stripped from the page and the feed.
2. Set `date` to the publish day. `pnpm run check` (lint and build) passes.
3. Merge to `main`: CI deploys to GitHub Pages.
4. In dev.to: open the draft the feed import created, check tables, code, the canonical URL (the post's URL here) and the tags, upload the cover (`https://jacobley.github.io/blog/covers/<slug>.png`) when the post has one, pick the AI-disclosure tier when AI helped, and publish. The import carries the tags but neither the cover nor the tier.

A mistake found after publishing is fixed in place with a dated note, crediting whoever found it. dev.to doesn't re-import, so edit its copy by hand too.
