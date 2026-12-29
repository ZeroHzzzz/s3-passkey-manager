# Contributing

Thanks for taking the time to improve S3 Passkey Manager.

## Before you start

- Search existing issues and pull requests first.
- For a large change, open an issue describing the problem and the proposed design before writing code.
- Security-sensitive changes (USB handling, PIN handling, firmware writes, backup storage) need extra review. See [SECURITY.md](SECURITY.md).

## Development setup

```bash
mise install
mise run setup
```

Run the full local check before opening a pull request:

```bash
mise run check
```

This runs `cargo fmt --all --check`, `cargo clippy --workspace --all-targets -- -D warnings`, `cargo test --workspace`, `npm run lint`, the frontend build, and `npm test` (Vitest).

## Commit messages

This project uses [Conventional Commits](https://www.conventionalcommits.org/):

```text
<type>(optional scope): <imperative summary>

[optional body]

[optional footer]
```

Common types:

| Type | Use for |
|---|---|
| `feat` | a user-visible feature |
| `fix` | a bug fix |
| `docs` | documentation only |
| `refactor` | code change without behavior change |
| `test` | tests only |
| `build` | build system, dependencies, packaging |
| `ci` | CI configuration |
| `perf` | performance improvement |
| `chore` | maintenance that does not fit above |

Rules:

- Use the imperative mood: `add`, not `added`.
- Keep the subject line at 72 characters or fewer.
- Do not end the subject with a period.
- Put the motivation and trade-offs in the body, not the subject.
- Mark breaking changes with `!` in the header and a `BREAKING CHANGE:` footer.
- Reference issues in the footer, for example `Refs #42` or `Fixes #42`.

Examples:

```text
feat: add firmware release resolver

fix: preserve part0 when flashing an update

docs: explain the difference between resident and non-resident passkeys
```

Do not use `feat:"msg"` with literal quotes; the quotes are not part of the convention.

## Branches

Use a short, descriptive prefix:

```text
feat/firmware-update
fix/part0-overlap-check
docs/threat-model
```

Keep pull requests focused. One logical change per pull request is easier to review and revert.

## Code style

- Rust: `cargo fmt`, `clippy -D warnings`, no `unsafe` unless there is a documented reason.
- TypeScript/React: keep components small, prefer typed API wrappers, no `any` unless unavoidable.
- Error messages should tell the user what to do next.
- Never log PINs, private keys, credential secrets, or full backup contents.
- New firmware-writing code needs tests for the refusal paths: overlap, wrong flash size, missing `part0`, and unsupported secure-boot state.

## Releases

Release preparation is documented in [docs/releasing.md](docs/releasing.md).

## Pull requests

A pull request should include:

- the problem and the chosen approach
- the user-visible behavior change
- the checks you ran and their results
- screenshots or a short screen recording for UI changes
- migration or compatibility notes when relevant

By contributing, you agree that your contribution is licensed under the MIT License in [LICENSE](LICENSE).
