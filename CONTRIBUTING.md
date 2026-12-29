# Contributing to Collate

Issues and pull requests are welcome in English or Simplified Chinese.

Collate follows **Desk over panel**: one focused job (side-by-side word-level note comparison and explicit merge) with restrained UI and opinionated defaults. Before adding new settings, commands, or interface chrome, open an issue to discuss scope.

## Reporting issues

Include your Obsidian version, operating system, reproduction steps, and (if relevant) a minimal sample of the two notes that trigger the issue. For security concerns, see [SECURITY.md](./SECURITY.md).

## Development setup

Requires Node.js 22+.

```bash
npm ci
npm run verify
```

`npm run verify` is the full local gate (dependency audit, TypeScript check, ESLint, unit tests, production build, and bundle smoke tests). Keep changes passing `npm run verify` before opening a pull request.

## Boundaries and review expectations

- Read [AGENTS.md](./AGENTS.md) and [REVIEW.md](./REVIEW.md) before changing split-pane, editor overlay, or merge logic.
- Keep existing command/view IDs (`bigao-*`) and Simplified Chinese command labels unchanged, and keep new user-facing copy synced across `src/locales/en.ts` and `src/locales/zh-CN.ts`.
- Do not commit `main.js`, `dist/`, `data.json`, or vault-specific paths.

## License

Contributions are licensed under the MIT License (see [LICENSE](./LICENSE)).
