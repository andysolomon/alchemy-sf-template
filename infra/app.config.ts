/**
 * Everything `scripts/init-app.ts` rewrites when this template becomes a project.
 *
 *   npm run init:app -- --name acme --stage sandbox
 *
 * Aliases default to `<name>-hub`, `<name>-spoke`, `<name>-devhub`, and
 * `<name>-scratch`. They are sf CLI aliases, not org ids. The committed
 * values are placeholders. Authorizing them does nothing until you replace
 * them with aliases you created yourself via `sf org login`.
 */

export interface AppSections {
  /** CSP trusted sites and remote sites, hub to spoke and spoke to hub. */
  readonly allowlists: boolean
  /** External Client App on the spoke, plus the hub's external and named credentials. */
  readonly clientCredentials: boolean
  /**
   * Bind `SF_SPOKE_CLIENT_ID` and `SF_SPOKE_CLIENT_SECRET`.
   * Leave false until both values are in the environment. Turning it off
   * after a bind plans a delete of the stored credential.
   */
  readonly bindClientSecret: boolean
  /** Assign the existing permission set. The definition lives in force-app. */
  readonly permissionSetAssignment: boolean
  /** Create a scratch org from the Dev Hub. Off until you mean it. */
  readonly scratchOrg: boolean
}

export interface AppConfig {
  readonly name: string
  readonly stackName: string
  readonly stage: string
  readonly orgs: {
    readonly hub: string
    readonly spoke: string
    readonly devHub: string
    readonly scratch: string
  }
  /** API name of the permission set defined under force-app. Not created by Alchemy. */
  readonly permissionSet: string
  /** Existing hub user who receives the permission set. */
  readonly assigneeUsername: string
  /** Existing spoke user the client-credentials app runs as. Not created here. */
  readonly runAsUsername: string
  readonly contactEmail: string
  /**
   * Public PEM placeholder. Gitignored. The sample does not read it.
   * Private keys do not belong at this path.
   */
  readonly jwtPublicCertPath: string
  readonly sections: AppSections
}

const label = /^[a-z0-9](?:[-a-z0-9]*[a-z0-9])?$/
const developerName = /^[A-Za-z][A-Za-z0-9_]*$/
const email = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

export const appConfig: AppConfig = {
  name: 'alchemy-sf-template',
  stackName: 'AlchemySfTemplate',
  stage: 'dev',
  orgs: {
    hub: 'placeholder-hub',
    spoke: 'placeholder-spoke',
    devHub: 'placeholder-devhub',
    scratch: 'placeholder-scratch',
  },
  permissionSet: 'Example_Access',
  assigneeUsername: 'integration@example.invalid',
  runAsUsername: 'integration@example.invalid',
  contactEmail: 'platform@example.invalid',
  jwtPublicCertPath: 'certs/jwt-public.pem',
  sections: {
    allowlists: true,
    clientCredentials: true,
    bindClientSecret: false,
    permissionSetAssignment: true,
    scratchOrg: false,
  },
}

export function assertAppConfig(config: AppConfig): void {
  assertLabel(config.name, 'name', 40)
  if (!/^[A-Za-z][A-Za-z0-9]*$/.test(config.stackName)) {
    throw new Error(`stackName must be PascalCase, got ${config.stackName}`)
  }
  assertLabel(config.stage, 'stage', 50)
  assertLabel(config.orgs.hub, 'orgs.hub', 50)
  assertLabel(config.orgs.spoke, 'orgs.spoke', 50)
  assertLabel(config.orgs.devHub, 'orgs.devHub', 50)
  assertLabel(config.orgs.scratch, 'orgs.scratch', 50)
  const aliases = [config.orgs.hub, config.orgs.spoke, config.orgs.devHub, config.orgs.scratch]
  if (new Set(aliases).size !== aliases.length) {
    throw new Error('hub, spoke, dev hub, and scratch aliases must differ')
  }
  assertDeveloperName(config.permissionSet, 'permissionSet')
  assertUser(config.assigneeUsername, 'assigneeUsername')
  assertUser(config.runAsUsername, 'runAsUsername')
  if (!email.test(config.contactEmail)) {
    throw new Error(`contactEmail must be an email address, got ${config.contactEmail}`)
  }
  if (config.jwtPublicCertPath !== 'certs/jwt-public.pem') {
    throw new Error('jwtPublicCertPath stays certs/jwt-public.pem so the gitignore covers it')
  }
  if (config.sections.bindClientSecret && !config.sections.clientCredentials) {
    throw new Error('bindClientSecret requires clientCredentials')
  }
  rejectOrgMaterial(config)
}

assertAppConfig(appConfig)

function assertLabel(value: string, labelName: string, max: number): void {
  if (!label.test(value) || value.length > max) {
    throw new Error(`${labelName} must be a lowercase DNS label of at most ${max} characters, got ${value}`)
  }
}

function assertDeveloperName(value: string, labelName: string): void {
  if (!developerName.test(value) || value.includes('__') || value.endsWith('_') || value.length > 40) {
    throw new Error(
      `${labelName} must be a Salesforce developer name: a letter, then letters, digits, or single underscores, at most 40 characters`,
    )
  }
}

function assertUser(value: string, labelName: string): void {
  if (value.length === 0 || value.length > 80 || /\s/.test(value) || !email.test(value)) {
    throw new Error(`${labelName} must be an email-shaped username of at most 80 characters`)
  }
}

function rejectOrgMaterial(config: AppConfig): void {
  const blob = JSON.stringify(config)
  if (new RegExp('00D' + '[a-zA-Z0-9]{12}').test(blob) || blob.includes('.my.' + 'salesforce.com')) {
    throw new Error('app config must not contain a Salesforce org id or a My Domain host')
  }
}
