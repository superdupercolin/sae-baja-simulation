// npm run lint (no warnings allowed). ESLint's recommended rules everywhere, React's hooks rules (the React Compiler's
// checks included) on the browser code. No formatting rules: the code's layout is its own.
import js from '@eslint/js';
import globals from 'globals';
import reactHooks from 'eslint-plugin-react-hooks';

export default [
  { ignores: ['dist/', 'dist-demo/', 'data/', '.e2e-data/', 'test-results/', 'playwright-report/'] },
  js.configs.recommended,
  {
    files: ['**/*.{js,jsx,mjs}'],
    languageOptions: {
      ecmaVersion: 'latest',
      sourceType: 'module',
      parserOptions: { ecmaFeatures: { jsx: true } },
      globals: { ...globals.browser, ...globals.node },
    },
    rules: {
      // `{ dropped, ...rest }` drops a key on purpose; a caught error may go unread
      'no-unused-vars': ['error', { ignoreRestSiblings: true, caughtErrors: 'none' }],
    },
  },
  { files: ['src/**/*.{js,jsx}'], ...reactHooks.configs.flat['recommended-latest'] },
];
