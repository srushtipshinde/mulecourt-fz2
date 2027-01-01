# Contributing

- `main` always builds. No direct pushes.
- One task ID per branch: `fix/c01-label-leak`, `feat/c12-paysim`.
- Commits: `fix:`, `feat:`, `test:`, `docs:`, `chore:`, `ci:`.
- Every change goes through a pull request with green CI and one teammate's review.
- A behaviour change updates its test and document in the same pull request.
- Never commit secrets, real data or datasets.
- Tag the demo build: `git tag v0.1.0-demo && git push origin v0.1.0-demo`.
