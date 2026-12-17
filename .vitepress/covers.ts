import type { Post } from './blog.js';
import { readdir, readFile } from 'node:fs/promises';
import Path from 'node:path';
import { postSlug } from './blog.js';

/**
 * A cover's size in pixels: dev.to's cover image, also used for link previews.
 */
export const coverWidth = 1000;
export const coverHeight = 420;

/**
 * Where a post's cover is served, relative to the site's root: `blog/covers/<slug>.png`, from
 * `src/public/`. Not under `blog/<slug>/`: a folder named like a post's clean URL can make GitHub
 * Pages redirect `/blog/<slug>` to `/blog/<slug>/`.
 */
export const coversPath = 'blog/covers/';

/**
 * The slugs of the posts that have a cover committed.
 *
 * @param srcDir - the site's source directory
 * @returns each slug with a `public/blog/covers/<slug>.png`
 */
export const coverSlugs = async (srcDir: string): Promise<ReadonlySet<string>> => {
    const entries = await readdir(Path.join(srcDir, 'public', coversPath), { withFileTypes: true });
    return new Set(
        entries
            .filter(entry => entry.isFile() && entry.name.endsWith('.png'))
            .map(entry => entry.name.slice(0, -'.png'.length))
    );
};

/**
 * The bytes every PNG starts with (https://www.w3.org/TR/png-3/#5PNG-file-signature).
 */
const pngSignature = Buffer.from('\u{89}PNG\r\n\u{1A}\n', 'latin1');
/**
 * Where the `IHDR` chunk, always first, holds the width and height, each a 32-bit big-endian
 * integer (https://www.w3.org/TR/png-3/#11IHDR), and where it ends.
 */
const widthOffset = 16;
const heightOffset = 20;
const sizeEnd = 24;

/**
 * A PNG's size, from its header.
 *
 * @param png - the file's bytes
 * @returns its width and height, or `undefined` when it isn't a PNG
 */
const pngSize = (png: Buffer): { readonly width: number; readonly height: number } | undefined =>
    png.length >= sizeEnd && png.subarray(0, pngSignature.length).equals(pngSignature)
        ? { width: png.readUInt32BE(widthOffset), height: png.readUInt32BE(heightOffset) }
        : undefined;

/**
 * Fails when a committed cover has no post or isn't a 1000×420 PNG. Covers are drawn outside this
 * repository, so this is what holds them to the size the preview tags state.
 *
 * @param srcDir - the site's source directory
 * @param posts - every post
 * @rejects {Error} listing every cover that has no post or the wrong size
 */
export const checkCovers = async (srcDir: string, posts: readonly Post[]): Promise<void> => {
    const slugs = new Set(posts.map(post => postSlug(post)));
    const covers = await coverSlugs(srcDir);
    const results = await Promise.all(
        [...covers].map(async (slug): Promise<string | undefined> => {
            const file = `src/public/${coversPath}${slug}.png`;
            if (!slugs.has(slug)) {
                return `${file}: no post has the slug "${slug}"`;
            }
            const size = pngSize(
                await readFile(Path.join(srcDir, 'public', coversPath, `${slug}.png`))
            );
            return size?.width === coverWidth && size.height === coverHeight
                ? undefined
                : `${file}: must be a ${coverWidth}×${coverHeight} PNG`;
        })
    );
    const problems = results.filter(problem => problem !== undefined);
    if (problems.length > 0) {
        throw new Error(problems.join('\n'));
    }
};
