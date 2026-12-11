import {defineConfig,globalIgnores} from 'eslint/config';
import obsidianmd from 'eslint-plugin-obsidianmd';
export default defineConfig([
  globalIgnores(['release/**','node_modules/**','experiments/**','screenshots/**','tests/**','scripts/**','build*.mjs','eslint.config.mjs']),
  ...obsidianmd.configs.recommended,
  {
    files:['src/**/*.ts','src/**/*.mts'],
    languageOptions:{parserOptions:{projectService:true}},
  },
]);
