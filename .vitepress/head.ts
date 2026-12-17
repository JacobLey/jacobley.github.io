import type { HeadConfig, TransformContext } from 'vitepress';
import type { Post } from './blog.js';
import { postSlug } from './blog.js';
import { coverHeight, coverSlugs, coversPath, coverWidth } from './covers.js';

/**
 * A page's link-preview tags: Open Graph's (https://ogp.me/), which most sites that unfurl a
 * link read, and X's card type
 * (https://developer.x.com/en/docs/x-for-websites/cards/overview/markup). A post is an article
 * with its publication date, and its cover (`src/public/blog/covers/<slug>.png`), when it has one,
 * is the preview's image, shown large. The not-found page has none.
 *
 * @param context - the page being rendered, and the site
 * @param siteUrl - the site's URL, ending in `/`
 * @param srcDir - the site's source directory
 * @param posts - every post
 * @returns the tags to add to the page's head
 */
export const previewHead = async (
    { pageData, siteData }: Pick<TransformContext, 'pageData' | 'siteData'>,
    siteUrl: string,
    srcDir: string,
    posts: readonly Post[]
): Promise<HeadConfig[]> => {
    if (pageData.isNotFound === true) {
        return [];
    }
    // The page's clean URL: `blog/<slug>.md` is `blog/<slug>`, `blog/index.md` is `blog/`
    const path = pageData.relativePath.replace(/\.md$/v, '').replace(/(?<=^|\/)index$/v, '');
    const post = posts.find(({ url }) => url === `/${path}`);
    const covers = await coverSlugs(srcDir);
    const hasCover = post !== undefined && covers.has(postSlug(post));
    const { description } = pageData.frontmatter as { readonly description?: unknown };
    const tags: (readonly [string, string])[] = [
        ['og:title', pageData.title || siteData.title],
        ...(typeof description === 'string' ? [['og:description', description] as const] : []),
        ['og:url', `${siteUrl}${path}`],
        ['og:site_name', siteData.title],
        ['og:type', post ? 'article' : 'website'],
        ...(post ? [['article:published_time', post.date] as const] : []),
        ...(hasCover
            ? ([
                  ['og:image', `${siteUrl}${coversPath}${postSlug(post)}.png`],
                  ['og:image:width', String(coverWidth)],
                  ['og:image:height', String(coverHeight)],
                  ['og:image:alt', post.title],
              ] as const)
            : []),
    ];
    return [
        ...tags.map(([property, content]): HeadConfig => ['meta', { property, content }]),
        ['meta', { name: 'twitter:card', content: hasCover ? 'summary_large_image' : 'summary' }],
    ];
};
