import { createContentLoader } from 'vitepress';
import { leymanPackages } from './leyman.js';

/**
 * A blog post, from the frontmatter of `src/blog/<slug>.md`.
 */
export interface Post {
    /**
     * Site path (`/blog/<slug>`).
     */
    readonly url: string;
    readonly title: string;
    readonly description: string;
    /**
     * Publication date, `YYYY-MM-DD`.
     */
    readonly date: string;
    /**
     * Slugs of the leyman packages the post is about (see `leyman.ts`).
     */
    readonly packages: readonly string[];
    /**
     * Tags for dev.to, written to the feed as `<category>`s, which dev.to's import turns into the draft's tags
     * (https://github.com/forem/forem/blob/main/app/services/feeds/assemble_article_markdown.rb). At most
     * `maxTags`, each in dev.to's tag form (`tagPattern`), so the import keeps them as written.
     */
    readonly tags: readonly string[];
}

/**
 * A post's slug, its file's name: `src/blog/<slug>.md`.
 *
 * @param post - any post
 * @returns the part of its URL after `/blog/`
 */
export const postSlug = (post: Post): string => post.url.slice('/blog/'.length);

/**
 * A dev.to post has at most 4 tags, and the import drops the rest.
 */
const maxTags = 4;

/**
 * A dev.to tag: lowercase letters and digits, at most 20 of them. The import strips anything else
 * and cuts the rest, so a tag outside this form would arrive changed.
 */
const tagPattern = /^[0-9a-z]{1,20}$/v;

/**
 * YAML reads an unquoted `2026-11-07` as a Date (at midnight UTC), so both forms are accepted.
 *
 * @param value - the frontmatter's `date`
 * @returns the date as `YYYY-MM-DD`, or `undefined` when it is neither form
 */
const toDate = (value: unknown): string | undefined => {
    const date = value instanceof Date ? value.toISOString().slice(0, 10) : value;
    return typeof date === 'string' && /^\d{4}-\d{2}-\d{2}$/v.test(date) ? date : undefined;
};

/**
 * Loads every post (not the `/blog/` index), newest first. Fails, in the dev server and the build,
 * when a post's frontmatter is incomplete, names a leyman package `leyman.ts` doesn't list, or the post is
 * missing `<PostHeader />` under its title.
 *
 * @returns the loader, for a data loader file's default export or a direct `load()`
 */
export const createPostsLoader = (): ReturnType<typeof createContentLoader<Post[]>> =>
    createContentLoader('blog/*.md', {
        includeSrc: true,
        transform(pages): Post[] {
            const problems: string[] = [];
            const posts = pages
                .filter(({ url }) => url !== '/blog/')
                .map(({ url, src = '', frontmatter }): Post => {
                    const { title, description, packages: about = [], tags = [] } = frontmatter;
                    const date = toDate(frontmatter.date);
                    for (const [field, value] of [
                        ['title', title],
                        ['description', description],
                    ] as const) {
                        if (typeof value !== 'string' || value === '') {
                            problems.push(`${url}: frontmatter needs a "${field}"`);
                        }
                    }
                    if (date === undefined) {
                        problems.push(`${url}: frontmatter needs a "date" (YYYY-MM-DD)`);
                    }
                    if (
                        !Array.isArray(about) ||
                        about.some(slug => typeof slug !== 'string' || !leymanPackages.has(slug))
                    ) {
                        problems.push(
                            `${url}: "packages" must list slugs of leyman packages (leyman.ts)`
                        );
                    }
                    if (
                        !Array.isArray(tags) ||
                        tags.length > maxTags ||
                        tags.some(tag => typeof tag !== 'string' || !tagPattern.test(tag))
                    ) {
                        problems.push(
                            `${url}: "tags" must list at most ${maxTags} dev.to tags (lowercase letters and digits, at most 20)`
                        );
                    }
                    if (!src.includes('<PostHeader />')) {
                        problems.push(`${url}: missing <PostHeader /> under its title`);
                    }
                    return {
                        url,
                        title: String(title),
                        description: String(description),
                        date: date ?? '',
                        packages: Array.isArray(about) ? about.map(String) : [],
                        tags: Array.isArray(tags) ? tags.map(String) : [],
                    };
                });
            if (problems.length > 0) {
                throw new Error(`src/blog:\n${problems.join('\n')}`);
            }
            return posts.toSorted(
                (a, b) => b.date.localeCompare(a.date) || a.url.localeCompare(b.url)
            );
        },
    });
