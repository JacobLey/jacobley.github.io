import type { Post } from '#vitepress/blog.js';
import { createPostsLoader } from '#vitepress/blog.js';

declare const data: readonly Post[];
export { data };

export default createPostsLoader();
