# Contributing

Thanks for considering a contribution! This project follows a simple workflow.

## Development setup

```bash
git clone https://github.com/brunotx/firestore-mongo-shim.git
cd firestore-mongo-shim
pnpm install
pnpm build
pnpm test
```

You will need:

- Node.js >= 18
- pnpm >= 8
- Docker (for running MongoDB integration tests)

## Project structure

```
firestore-mongo-shim/
├── packages/
│   ├── core/         # Translation logic, types, converters (pure)
│   └── admin/        # firebase-admin compatible API (the main package)
├── examples/         # Runnable examples
├── docs/             # Long-form documentation
└── .github/          # CI and templates
```

## Coding standards

- **TypeScript strict** — no `any` leakage in public API.
- **Formatter & linter:** Biome. Run `pnpm lint:fix` before committing.
- **Tests:** Vitest. New features require unit + integration tests.
- **Conventional commits** — `feat:`, `fix:`, `docs:`, `chore:`, etc.

## Adding support for a new Firestore method

1. Add the method signature to the appropriate class in `packages/admin/src/`.
2. Implement the MongoDB translation in `packages/core/src/`.
3. Add unit tests for the translation.
4. Add an integration test against `mongodb-memory-server`.
5. Update [docs/api-coverage.md](docs/api-coverage.md) and the README table.
6. Run `pnpm changeset` to add a changelog entry.

## Pull requests

1. Fork and create a branch.
2. Make your changes with tests.
3. Run `pnpm lint && pnpm test && pnpm typecheck`.
4. Open a PR with a clear description and link to any related issue.

## Releasing (maintainers only)

```bash
pnpm changeset
pnpm changeset version
pnpm install
git commit -am "chore: version packages"
git push
# CI handles publishing on tag
```
