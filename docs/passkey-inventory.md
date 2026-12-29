# Passkey inventory

## Resident vs non-resident credentials

FIDO2 has two credential storage models:

| Model | Where the credential lives | Enumerable from the device |
|---|---|---|
| Resident / discoverable | the authenticator stores the credential record | yes |
| Non-resident / non-discoverable | the authenticator derives the key; the relying party stores the credential ID | no |

A hardware key cannot list non-resident credentials because it does not keep a
record of them. Many relying parties create non-resident credentials by default,
especially for second-factor use. Any inventory view must say this explicitly.

## CTAP2 operations

The inventory uses standard CTAP2 commands:

1. `authenticatorGetInfo` (0x04) for versions, extensions, AAGUID, options,
   PIN/UV protocols, firmware version, and remaining discoverable credential
   capacity.
2. `authenticatorClientPIN` (0x06) to obtain a PIN/UV auth token with the
   credential-management permission (`cm`). This app is read-only: it does not call
   `deleteCredential` or `updateUserInfo`.
3. `authenticatorCredentialManagement` (0x0A):
   - `getCredsMetadata`
   - `enumerateRPsBegin` / `enumerateRPsNext`
   - `enumerateCredentialsBegin` / `enumerateCredentialsNext`
   - `deleteCredential`
   - `updateUserInfo` (when supported)

The device may require user presence for some operations. The UI must tell the
user when to touch the key.

## What the UI can show

- relying-party ID and name, as provided at registration
- user ID, user name, and display name, as provided at registration
- credential ID
- public-key algorithm (ES256, EdDSA, etc.)
- credProtect policy
- resident credential count (the number of rows loaded by the app)
- PIN retry state

## What the UI cannot show

- private keys or passwords
- non-resident credentials
- creation time or last-used time (CTAP does not store them)
- a verified website icon (icons require network requests and are opt-in)
- remaining resident-credential capacity (available from `getCredsMetadata`, but not
  shown by the current UI)

## Local metadata cache (planned, not exposed in the UI)

The current UI intentionally shows only data the authenticator returns. It does
not display notes, tags, imported flags, or first/last seen timestamps until a
store exists.

CTAP metadata is often sparse: a relying party may omit its display name, and a
user may register the same site with several accounts. The planned desktop
metadata store is keyed by credential ID:

- label and note
- tags and favorite flag
- first seen and last seen
- cached relying-party display name

The device remains the source of truth. The cache will never contain secrets. On
every inventory sync, rows missing from the device should be marked `absent`, not
silently deleted, so the user can see that a credential was removed outside the
app.

## Bitwarden and other password managers

Bitwarden's `.json` export includes stored passkeys (credential ID, private key,
relying-party ID, user metadata, counter, discoverable flag). That makes a
metadata comparison possible, but it does not make direct hardware import
possible.

The standard CTAP2 credential-management command set does not include an import
operation. pico-fido's Pico Vault is a pico-fido-to-pico-fido mechanism; it is
not a Bitwarden importer. Direct import would require a firmware change and
would raise counter, backup-eligibility, and resident-ID compatibility issues.

The safe product direction is:

1. Parse the Bitwarden export for metadata only.
2. Merge it with the device inventory by credential ID.
3. Show `only in Bitwarden`, `only on device`, and `in both`.
4. Guide the user to register the hardware key as an additional passkey on each
   site while logged in.

This is standards-compliant, works with every relying party, and never moves a
private key through the host application.
