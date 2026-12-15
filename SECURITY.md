# Security

## Reporting a vulnerability

Please report security problems privately through GitHub:
**[Report a vulnerability](https://github.com/n1netails/tamamo-sdk/security/advisories/new)**
(the Security tab of this repository). Do not open a public issue.

This covers the packages here - `@tamamo/sdk`, `@tamamo/mcp` and the demo - and the Tamamo service
they talk to, https://tamamogram.com. Things we especially want to hear about:

- a webhook signature that `constructWebhookEvent` accepts but should not
- any way for a game client to grant itself items without a confirmed payment
- `@tamamo/mcp` accepting a live key, or doing anything outside test mode
- a secret key, webhook secret or other credential exposed by the SDK, its docs or its examples

Include what you found, how to reproduce it, and what an attacker could do with it. Please give us a
reasonable chance to fix it before telling anyone else.

## Supported versions

Fixes go into the latest release of each package. Please check that a problem still happens on the
latest version from npm before reporting it.
