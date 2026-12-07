# Contributing to Vossan AI

Thanks for your interest in improving Vossan. Please keep contributions aligned with the project's local-first, privacy-conscious architecture.

## Before you start

- Read the [README](../README.md), [Product Specification](./PRODUCT_SPEC.md), [Feature Matrix](./FEATURE_MATRIX.md), and [Runtime Truth](./RUNTIME_TRUTH.md).
- Use [Quick Start](./QUICK_START.md) to run the app locally.
- Check existing issues and open an issue before starting substantial work.

## Development workflow

```bash
npm install
npm run dev
npm run lint
npm test
npm run build
```

The development server runs at `http://localhost:3000` unless `MERIDIAN_PORT` is set. See [Testing](./TESTING.md) for the full verification workflow.

## Architecture expectations

Vossan uses a layered architecture. Browser-side code must not import server-only modules; local-first workflows must not add unnecessary backend calls; AI provider requests must pass through the existing disclosure and privacy boundaries. Review [Architecture Overview](./architecture/OVERVIEW.md), [Dependency Rules](./architecture/DEPENDENCY_RULES.md), and [Security](./SECURITY.md) before changing storage, AI, or account paths.

Run `npm run test:architecture` when changing module boundaries.

## Pull requests

- Keep changes focused and describe the user-visible impact.
- Add or update tests for behavior changes.
- Do not commit secrets, API keys, real personal data, or production credentials.
- Do not describe planned features as shipped; update the [Feature Matrix](./FEATURE_MATRIX.md) and [Runtime Truth](./RUNTIME_TRUTH.md) when implementation status changes.
- Report security vulnerabilities privately according to [SECURITY.md](./SECURITY.md), not in public issues.

## Documentation

Update the relevant documentation with behavior changes. The [Documentation Index](./README.md) is the map of existing guides.

## License

By contributing, you agree that your contribution is licensed under the repository's [Apache License 2.0](../LICENSE).
