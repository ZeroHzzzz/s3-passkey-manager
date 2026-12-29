## Summary

<!-- What problem does this change solve? -->

## Approach

<!-- Why this design? What trade-offs did you consider? -->

## Verification

<!-- Commands run and their results. Hardware tests need device/firmware/OS. -->

```text
cargo fmt --all --check
cargo clippy --workspace --all-targets -- -D warnings
cargo test --workspace
npm run lint
npm run build
npm test
```

## Checklist

- [ ] The change is limited to one logical concern.
- [ ] New firmware-writing paths have refusal tests (overlap, size, missing part0).
- [ ] No PINs, private keys, real credential IDs, or backup contents are logged.
- [ ] Documentation is updated for user-visible behavior.
- [ ] Conventional Commit message is used.

## Screenshots / recordings

<!-- For UI changes. Redact device serials and account names if needed. -->
