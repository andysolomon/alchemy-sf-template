# `alchemy-sf-template`

A copy-and-fill-in [Alchemy](https://alchemy.run) v2 stack for a small set of Salesforce orgs. It is the Salesforce counterpart of [kind-app-template](https://github.com/andysolomon/kind-app-template): `scripts/init-app.ts` rewrites the project name, the Alchemy stack and stage, and the placeholder org aliases. There is no cluster here.

The aliases in this checkout (`placeholder-hub`, `placeholder-spoke`, `placeholder-devhub`, `placeholder-scratch`) are not orgs. There are no client ids, usernames of real people, org ids, or secrets in git. Authorizing those aliases does nothing until you replace them with aliases you created with `sf org login`.

Alchemy is `2.0.0-beta.87` on Effect `4.1.4`. The provider is [`alchemy-salesforce`](https://github.com/andysolomon/alchemy-salesforce) pinned to commit `cfc1d3e7af376524c9fd2777759b60bdb1e19471`, which is `main` as of this template. npm `alchemy-salesforce@0.1.0` is older and does not include `ExternalClientApp` or `ScratchOrg`, so this repo installs the provider from that commit.

## Layout

```
infra/alchemy.run.ts     Sample stack. Delete the sections you do not want.
infra/app.config.ts      Name, stage, aliases, and which sections are on.
infra/env.ts             Loads .env without printing values. Shell wins.
infra/state.ts           Local state. CI must switch this to a remote store.
force-app/                Permission set definition. Deploy with sf, not Alchemy.
config/                   Scratch org definition, used only if you turn that section on.
scripts/init-app.ts       Rename the template.
scripts/with-infisical.sh Inject secrets into the environment, not argv.
scripts/destroy.ts        Refuses to run unless ALCHEMY_DESTROY=yes.
.github/workflows/        Typecheck on pull requests, and a plan sketch that is off.
certs/                    Placeholder path for a public JWT certificate. Empty.
```

## Prerequisites

Node 24 or newer (`.nvmrc`), npm, and the Salesforce CLI (`sf`) when you are ready to authorize an org. Infisical is optional. You do not need a Salesforce org to typecheck or run the tests. Those commands do not log in, plan, or deploy.

## Copy

```sh
npm install
npm run init:app -- --name acme --stage sandbox
npm install
```

`package.json` `allowScripts` lets npm compile `alchemy-salesforce` on install (`prepare`). Leave that entry. The dependency URL is `git+https` so a checkout does not need a GitHub SSH key.

`--name` is required. It becomes the npm package name and the sfdx project name. The stack name becomes the PascalCase form (`AlchemySfTemplate` in this checkout). The stage defaults to `dev` and is what `npm run plan` passes to `--stage`. Aliases default to `<name>-hub`, `<name>-spoke`, `<name>-devhub`, and `<name>-scratch`. Override them with `--hub`, `--spoke`, `--dev-hub`, and `--scratch`.

Optional: `--assignee`, `--run-as`, and `--email`. Until you pass those, the users stay `integration@example.invalid` and the contact stays `platform@example.invalid`. Both have to be real users in the target orgs before a deploy of those sections can succeed. This stack does not create users.

`--dry-run` prints the names and writes nothing. Run `npm install` again after a real init so the lockfile matches the package name.

`init:app` rewrites quoted and backticked names. It does not rewrite the provider package `alchemy-salesforce`.

## Authorize orgs you already have

`Salesforce.Org` only resolves an alias the CLI already knows. It does not create a sandbox, a Developer Edition org, or a production org. Create those in Salesforce, then log in:

```sh
sf org login web --alias acme-hub
sf org login web --alias acme-spoke --instance-url https://test.salesforce.com
```

Use `https://login.salesforce.com` for production and Developer Edition. Use `https://test.salesforce.com` for a sandbox. The alias is the `targetOrg` on each resource. The Alchemy stage is not an alias in this template: one stage holds the hub and the spoke together, the same shape as the provider's `examples/multi-org.ts`.

Then:

```sh
npm run plan
```

Plan prints the diff and stops. It does not pass `--yes` and it does not deploy. The first plan against your aliases will want to create the rows in the sections you left on. Read it before `npm run deploy`.

## Scratch orgs

`Salesforce.ScratchOrg` is the only resource here that creates an org, and it only creates a scratch org from a Dev Hub. It refuses an alias that points at a sandbox or production org, so a later destroy cannot delete one of those by mistake.

`sections.scratchOrg` is `false` in `infra/app.config.ts`. Turning it on and deploying creates a scratch org named `<name>-scratch` from `<name>-devhub`, using `config/project-scratch-def.json`, for 7 days, without a namespace. Authorize the Dev Hub first:

```sh
sf org login web --alias acme-devhub --set-default-dev-hub
```

The scratch block does not run `sf project deploy`. After the org exists, push source yourself, then add a `PermissionSetAssignment` with `targetOrg: scratch.alias` and `username: scratch.username` if you want the permission set assigned there. Destroy deletes a scratch org this stack created.

## What Alchemy owns, and what source owns

Alchemy in `infra/alchemy.run.ts` is for row-shaped org setup: which alias, which allowlist row, which credential, which assignment.

`sf project deploy` (or an unlocked package you add later) owns Apex, LWC, CustomObject, layouts, and permission set **definitions**. The sample definition is `force-app/main/default/permissionsets/Example_Access.permissionset-meta.xml`. Deploy it to each org that the stack assigns or references:

```sh
sf project deploy start --source-dir force-app --target-org acme-hub
sf project deploy start --source-dir force-app --target-org acme-spoke
```

There is no wildcard `package.xml`. A wildcard retrieve is how happy soup gets into a project.

Two tools must not own the same developer name. `Example_Access` is defined only under `force-app/` and only assigned from Alchemy. `Spoke_Csp`, `Spoke_Remote`, `Hub_Csp`, `Hub_Remote`, `Spoke_Client`, `Spoke_EC`, and `Spoke_NC` are Alchemy names. Do not also put metadata files with those names in `force-app/`. A trusted site that should be reviewed with the rest of the source belongs in the source tree, and the Alchemy resource for that name should be deleted. The provider documents the same split.

## Happy soup

Keep this metadata out of `force-app/` and out of the Alchemy program. It describes the org, not the app. A wildcard retrieve dumps it as one blob. `.forceignore` already excludes it. Salesforce documents the exclude list and the metadata types:

- [Exclude source from projects](https://developer.salesforce.com/docs/atlas.en-us.sfdx_dev.meta/sfdx_dev/sfdx_dev_exclude_source.htm)
- [Metadata types](https://developer.salesforce.com/docs/atlas.en-us.api_meta.meta/api_meta/meta_types_list.htm)

| Leave it out | Why |
| --- | --- |
| Profiles | Org-shaped. Use the permission set in `force-app/` instead. |
| Settings | Org settings retrieved as one blob. |
| FlowDefinition | The pointer at which flow version is active. A Flow itself can still live in source. |
| SiteDotCom | Experience Cloud binary. |
| Report, Dashboard, EmailTemplate | Foldered. A wildcard retrieve takes every folder in the org. |

## The sample stack

`infra/alchemy.run.ts` is a hub and one spoke. Flags in `infra/app.config.ts` turn sections off without deleting them. Deleting the block is the other option. Banners in the file mark the cuts.

| Section | Flag | Default | Delete it when |
| --- | --- | --- | --- |
| `Salesforce.Org` for `placeholder-hub` and `placeholder-spoke` | always, spoke only if a later section needs it | on | You do not talk to that org. `Org` does not create or delete the org. |
| CSP trusted sites and remote sites, both directions | `sections.allowlists` | on | The orgs do not call each other. `isActive: false` keeps a row without enforcing it. |
| Client-credentials External Client App on the spoke, external and named credentials on the hub, principal access | `sections.clientCredentials` | on | The hub does not call the spoke. |
| `ExternalCredentialSecret` | `sections.bindClientSecret` | **off** | You do not have both env vars yet. Turning it off after a bind plans a delete of the stored credential. |
| `PermissionSetAssignment` of `Example_Access` | `sections.permissionSetAssignment` | on | You do not want that user assigned. The definition still lives in source. |
| `Salesforce.ScratchOrg` plus a localhost CORS origin | `sections.scratchOrg` | **off** | You are not creating a scratch org. Deploy with this on creates one. |

The External Client App uses client credentials, not JWT. `deletionPolicy` is `retain`, so destroy leaves the app (and its consumer) in the org. Changing `developerName` or `targetOrg` replaces the app and rotates the consumer. The provider requires `allowReplace: true` before it will do that. This sample does not set it.

JWT bearer is not wired. The public certificate placeholder is `certs/jwt-public.pem` (`appConfig.jwtPublicCertPath`). The file is gitignored and is not in this repo. If you add `oauth.jwtBearer`, pass the public PEM (`BEGIN CERTIFICATE`) in this process. State stores `certificateSha256` only. A private key is rejected.

On the pinned commit the provider exports: `Org`, `ScratchOrg`, `CspTrustedSite`, `CorsAllowedOrigin`, `PermissionSetAssignment`, `PermissionSetGroupAssignment`, `RemoteSiteSetting`, `ExternalClientApp`, `ExternalCredential`, `NamedCredential`, `ExternalCredentialSecret`, `ExternalCredentialPrincipalAccess`.

Not exported there, and not imported here: `IframeWhiteListUrl`, `RedirectWhitelistUrl`, `PermissionSetLicenseAssign`, and `AuthProvider`. Two pull requests are the expected home for those types. Treat them as upcoming. Bump the git pin after they are on `main`, then use them. This template does not depend on them.

### Binding the client secret

Leave `bindClientSecret` false for the deploy that creates the External Client App. Alchemy stores `consumerKeySha256` and `consumerId`, not the key. In Salesforce, copy the consumer key and secret into your secret store. Then set `bindClientSecret` to true and deploy again.

`ExternalCredentialSecret` checks `sha256(credentials.clientId)` against the app's `consumerKeySha256` before it sends a credential request. The plaintext stays in process memory for that apply. State stores the key names, which keys are encrypted, and a SHA-256 digest. A later plan that does not change the secret is a noop. Do not pass the secret as a prop of any other resource: Alchemy persists props, and a `Redacted` value on an ordinary prop can still be written out.

Set both `SF_SPOKE_CLIENT_ID` and `SF_SPOKE_CLIENT_SECRET`, or neither. The error names the variables and does not include the values.

The run-as user and `Example_Access` must already exist on the spoke. The assignee and `Example_Access` must already exist on the hub. Deploy the permission set source first.

## Secrets

Three rules:

1. Plaintext secrets never go in `.alchemy/state`. That directory is gitignored. It holds props, outputs, the consumer-key hash, and the credential digest.
2. `.env` is gitignored. Only `.env.example` is committed, and its secret lines are empty. A laptop `.env` is loaded by `infra/env.ts` without printing values. Variables already in the environment win, so an injector is not overwritten.
3. Secret values never go on process argv. `scripts/with-infisical.sh` is the wrapper. When `INFISICAL_PROJECT_ID` is set it runs `infisical run`, which puts the values in the child environment. The project id is a CLI flag read from the environment so it is not committed. It is not a credential. The nil UUID `00000000-0000-0000-0000-000000000000` is an illustration, not a project. When the variable is unset, the script runs your command with the environment you already have.

```sh
export INFISICAL_PROJECT_ID='<your Infisical project id>'
export INFISICAL_ENV=dev
npm run plan
```

`npm run plan` is already wrapped, so you do not call the script yourself unless you want to. Do not put the client secret in that command.

This stack does not use Alchemy's dotenv secret store. That store is for values Alchemy itself interpolates into resource props. The Salesforce provider's rule is narrower: credential plaintext exists only in the `ExternalCredentialSecret` memory map.

CI login keys follow the same rule. The plan workflow writes `SF_JWT_KEY` to `$RUNNER_TEMP/server.key` and does not echo it. That private key is not the public cert under `certs/`.

## Commands

```sh
npm test
npm run typecheck
npm run plan      # alchemy plan --no-input. Does not deploy.
npm run deploy    # alchemy deploy --yes --no-input
ALCHEMY_DESTROY=yes npm run destroy
```

`deploy` always passes `--yes`. There is no deploy script that omits it. `destroy` passes `--yes` too, and `scripts/destroy.ts` exits first unless `ALCHEMY_DESTROY=yes`. Destroy deletes rows this stack created: trusted sites, remote sites, credentials, assignments. It deletes a scratch org this stack created. It does not delete a sandbox, Developer Edition, or production org. An External Client App with `deletionPolicy: "retain"` stays. Read a plan before you deploy, and read a destroy plan before you set the variable.

`pnpm run plan` runs the same script if you install with pnpm and allow the provider's build. The lockfile in git is npm's, because a git dependency's `prepare` script (which compiles `alchemy-salesforce`) is what npm runs.

## What the provider does not do

- It does not deploy Apex, LWC, CustomObject, layouts, or permission set definitions. Tooling `PermissionSet` cannot be created by this provider.
- It does not create sandboxes or Developer Edition orgs through the API. `ScratchOrg` is the only create, and only from a Dev Hub.
- It does not log you out of orgs. `Salesforce.Org` delete is a no-op, and nuke is skipped so a stack cannot drop every authorization on the machine.
- It does not read or delete legacy named credentials. Modern named credentials use `named-credential-setup`.
- It does not store the consumer key, the consumer secret, or a PEM. State has hashes and a credential digest. Do not publish `.alchemy/` anyway: the digest is not the secret, and it is still material.
- `list` for secrets and principal access is empty. Nuke is skipped. Destroy only removes rows this stack created.

Patterns worth reading upstream: `examples/single-org.ts`, `examples/multi-org.ts`, `examples/scratch-org.ts`, `examples/salesforce-cloudflare/`, and `examples/github-actions/`.

## GitHub Actions

`.github/workflows/ci.yml` typechecks and runs the tests. It does not call Salesforce.

`.github/workflows/salesforce-plan.yml` is a sketch of the provider's plan-on-pull-request workflow. The job is skipped until the repository variable `ALCHEMY_SF_PLAN_ENABLED` is `true`. It authorizes `placeholder-hub` and `placeholder-spoke` with JWT secrets you add in GitHub (`HUB_SF_JWT_KEY`, `SPOKE_SF_JWT_KEY`, and the matching username and client-id variables). It then runs `npm run plan`.

Before enabling it, point `infra/state.ts` at a remote state store and set `stateMode` to `'remote'`. A clean runner with local state would plan every resource as new. The provider's examples use `Cloudflare.state()` from `@alchemy.run/cloudflare`. The workflow has `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID` ready for that, with no account id in git. The job exits if `stateMode` is still `'local'`. Any other remote Alchemy state store works; delete the Cloudflare lines if you use one.

## Publish this as a GitHub template

Do this before `init:app`, while the package name is still `alchemy-sf-template`. This draft starts on Cursor Origin. Creating the GitHub repository is a manual step; nothing in this repo creates it.

1. On GitHub, create an empty repository named `alchemy-sf-template` (no README, so you do not start a second history). The owner is whoever should hand the template out. For Andrew that is `andysolomon`.
2. Push this branch as `main` of that repository.
3. On GitHub: Settings → General → check **Template repository**. The docs are [Creating a template repository](https://docs.github.com/en/repositories/creating-and-managing-repositories/creating-a-template-repository).
4. A later project, including a client project, uses **Use this template**, then `npm install` and `npm run init:app -- --name <project>`. Fill in that project's own orgs. Do not copy another client's aliases into the template.
