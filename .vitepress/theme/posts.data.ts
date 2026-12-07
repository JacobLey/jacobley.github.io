/* eslint-disable sonarjs/no-implicit-dependencies -- sonarjs 4.2 cuts module names at `#` (to drop URL fragments), so a subpath import (`#vitepress/...`) checks as an empty name: https://github.com/SonarSource/SonarJS/blob/0edcd4cbe723754a9279406406a2676d40f6e2d0/packages/analysis/src/jsts/rules/S4328/rule.ts#L104-L106 */
import type { Post } from '#vitepress/blog.js';
import { createPostsLoader } from '#vitepress/blog.js';
/* eslint-enable sonarjs/no-implicit-dependencies */

declare const data: readonly Post[];
export { data };

export default createPostsLoader();
