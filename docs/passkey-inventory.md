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

The device also reports remaining resident capacity through `getCredsMetadata`;
the UI does not display it yet.
