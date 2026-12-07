import configGenerator from '@leyman/eslint-config';
import packageJson from './package.json' with { type: 'json' };

export default await configGenerator({ configUrl: import.meta.url, node: true, packageJson });
