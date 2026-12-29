# Contributing Guide (`CONTRIBUTING.md`)

Thank you for your interest in **VidyaSetu AI**! Contributions that strengthen accessibility, multilingual quality, deterministic testing, and security are welcome.

## Development Workflow
1. Fork this repository and create a feature branch from `main`.
2. Copy `.env.example` to `.env.local` and supply your own `GEMINI_API_KEY` *(never commit `.env.local` or secrets)*.
3. Install dependencies cleanly:
   ```bash
   npm ci
   ```
4. Verify your changes before opening a PR:
   ```bash
   npm run typecheck
   npm test
   npm run build
   ```

## Engineering & Security Expectations
- Never commit API keys, service-account keys, personal emails, classroom recordings, or local absolute paths.
- Keep `GEMINI_API_KEY` and privileged Admin SDK operations strictly server-side (`server/`).
- Preserve deterministic TypeScript scoring and server-only `assessmentAnswerKeys`.
- Follow the `DRAFT → APPROVED → PUBLISHED` teacher gate for learner-facing AI explanations.
- Add unit tests under `tests/` for security, caption, schema, or scoring changes.
- Maintain WCAG 2.2 AA practices (`>= 44px` touch targets, keyboard focus, `lang` attributes, skip links).

## License
By contributing, you agree that your contributions will be licensed under the [Apache License, Version 2.0](./LICENSE).
