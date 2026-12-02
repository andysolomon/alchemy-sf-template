# Certificates

`certs/jwt-public.pem` is the placeholder path for a **public** certificate
(`BEGIN CERTIFICATE`). `infra/app.config.ts` names that path. The sample stack
does not read it.

Use it only if you add `oauth.jwtBearer` on `Salesforce.ExternalClientApp`.
The provider stores `certificateSha256` of the certificate body. It does not
store the PEM. A private key is rejected and must not be passed.

Git ignores `*.pem`, `*.key`, `*.p12`, and `*.pfx`. CI login should write the
JWT **private** key to the runner temp directory (`$RUNNER_TEMP/server.key`
in the workflow sketch), not into this folder and not into git.

This directory has no certificate in the template.
