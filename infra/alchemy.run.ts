/**
 * Hub plus one spoke. Every alias, user, and URL in here is a placeholder
 * until `npm run init:app` and `sf org login` replace them.
 *
 *   npm run plan      alchemy plan. Does not deploy.
 *   npm run deploy    alchemy deploy --yes
 *   ALCHEMY_DESTROY=yes npm run destroy
 *
 * Delete a section by flipping its flag in app.config.ts or by removing the
 * block. A developer name in this file must not also exist under force-app/.
 * `Example_Access` is the exception that proves the rule: force-app defines
 * it, and this file only assigns it.
 *
 * Provider pin: alchemy-salesforce cfc1d3e7af376524c9fd2777759b60bdb1e19471.
 * Upcoming types are not imported: IframeWhiteListUrl, RedirectWhitelistUrl,
 * PermissionSetLicenseAssign, AuthProvider.
 */
import { Stack } from 'alchemy'
import { interpolate } from 'alchemy/Output'
import * as Salesforce from 'alchemy-salesforce'
import * as Config from 'effect/Config'
import * as Effect from 'effect/Effect'
import * as Option from 'effect/Option'
import * as Redacted from 'effect/Redacted'
import { appConfig } from './app.config.ts'
import { loadLocalEnv } from './env.ts'
import { stackState } from './state.ts'

loadLocalEnv()

const injectedSecret = (name: string) =>
  Config.option(Config.Redacted(name)).pipe(
    Config.map((value) => {
      if (Option.isNone(value)) return undefined
      if (Redacted.value(value.value).trim().length === 0) return undefined
      return value.value
    }),
  )

const secretPair = Effect.gen(function* () {
  const clientId = yield* injectedSecret('SF_SPOKE_CLIENT_ID')
  const clientSecret = yield* injectedSecret('SF_SPOKE_CLIENT_SECRET')
  if (clientId === undefined || clientSecret === undefined) {
    const which = clientId === undefined && clientSecret === undefined ? 'both' : 'only one of them'
    return yield* Effect.die(
      new Error(
        `SF_SPOKE_CLIENT_ID and SF_SPOKE_CLIENT_SECRET: ${which} is missing. ` +
          'Inject both with scripts/with-infisical.sh so the values stay in the environment and off argv. ' +
          'Or set sections.bindClientSecret to false. The values are not included in this error.',
      ),
    )
  }
  return { clientId, clientSecret }
})

export default Stack(
  appConfig.stackName,
  {
    providers: Salesforce.providers(),
    state: stackState(),
  },
  Effect.gen(function* () {
    // Salesforce.Org only resolves an alias you already authorized.
    // It does not create a sandbox, a Developer Edition org, or a production org.
    const hub = yield* Salesforce.Org('Hub', { alias: appConfig.orgs.hub })
    const needsSpoke = appConfig.sections.allowlists || appConfig.sections.clientCredentials
    const spoke = needsSpoke
      ? yield* Salesforce.Org('Spoke', { alias: appConfig.orgs.spoke })
      : undefined

    // -----------------------------------------------------------------------
    // Allowlists. Delete this block, or set sections.allowlists to false,
    // if the orgs do not call each other. These developer names must not
    // also appear under force-app/. Set isActive to false to keep a row
    // without enforcing it. Salesforce still requires one CSP directive.
    // -----------------------------------------------------------------------
    if (appConfig.sections.allowlists) {
      if (spoke === undefined) {
        return yield* Effect.die(new Error('Allowlists need the spoke org.'))
      }
      yield* Salesforce.CspTrustedSite('HubSpokeCsp', {
        targetOrg: hub.alias,
        name: 'Spoke_Csp',
        label: 'Spoke API',
        endpointUrl: spoke.instanceUrl,
        context: 'All',
        isActive: true,
        description: 'CSP allowlist from the hub to the spoke. Delete the HubSpoke resources to remove it.',
        directives: { connectSrc: true },
      })
      yield* Salesforce.RemoteSiteSetting('HubSpokeRemote', {
        targetOrg: hub.alias,
        siteName: 'Spoke_Remote',
        endpointUrl: spoke.instanceUrl,
        isActive: true,
        disableProtocolSecurity: false,
        description: 'Remote site from the hub to the spoke.',
      })
      yield* Salesforce.CspTrustedSite('SpokeHubCsp', {
        targetOrg: spoke.alias,
        name: 'Hub_Csp',
        label: 'Hub API',
        endpointUrl: hub.instanceUrl,
        context: 'All',
        isActive: true,
        description: 'CSP allowlist from the spoke back to the hub. Delete the SpokeHub resources if the spoke never calls the hub.',
        directives: { connectSrc: true },
      })
      yield* Salesforce.RemoteSiteSetting('SpokeHubRemote', {
        targetOrg: spoke.alias,
        siteName: 'Hub_Remote',
        endpointUrl: hub.instanceUrl,
        isActive: true,
        disableProtocolSecurity: false,
        description: 'Remote site from the spoke back to the hub.',
      })
    }

    // -----------------------------------------------------------------------
    // Client credentials. Delete this block, or set sections.clientCredentials
    // to false, if the hub does not call the spoke.
    //
    // The External Client App is created on the spoke. The hub stores the
    // external credential, the named credential, and (when the flag is on)
    // the secret. Consumer keys are not returned and are not stored; the
    // output is consumerKeySha256. The secret's plaintext stays in memory
    // for the apply. State keeps the digest.
    //
    // JWT bearer is off. The public cert placeholder is
    // appConfig.jwtPublicCertPath. Pass oauth.jwtBearer.certificate as that
    // public PEM in this process if you add it later. Do not pass a private key.
    // -----------------------------------------------------------------------
    const callout = appConfig.sections.clientCredentials
      ? yield* spokeClientCredentials(hub, spoke)
      : undefined

    // -----------------------------------------------------------------------
    // Permission set assignment. The definition is
    // force-app/main/default/permissionsets/Example_Access.permissionset-meta.xml.
    // Deploy that file with `sf project deploy` before this assignment can
    // succeed. This resource does not create the permission set or the user.
    // -----------------------------------------------------------------------
    const assignment = appConfig.sections.permissionSetAssignment
      ? yield* Salesforce.PermissionSetAssignment('ExampleAccess', {
          targetOrg: hub.alias,
          permissionSet: appConfig.permissionSet,
          username: appConfig.assigneeUsername,
        })
      : undefined

    // -----------------------------------------------------------------------
    // Scratch org. Off by default (sections.scratchOrg). Turning it on
    // creates a real scratch org from the Dev Hub the next time you deploy.
    // Salesforce.ScratchOrg refuses an alias that points at a sandbox or
    // production org. Destroy deletes the scratch org.
    //
    // This block does not run `sf project deploy`. After the org exists:
    //   sf project deploy start --source-dir force-app --target-org <alias>
    // Then add a PermissionSetAssignment with targetOrg: scratch.alias and
    // username: scratch.username. The permission set definition stays in source.
    // -----------------------------------------------------------------------
    const scratch = appConfig.sections.scratchOrg
      ? yield* Salesforce.ScratchOrg('Scratch', {
          alias: appConfig.orgs.scratch,
          devHub: appConfig.orgs.devHub,
          definitionFile: 'config/project-scratch-def.json',
          durationDays: 7,
          noNamespace: true,
        })
      : undefined
    if (scratch !== undefined) {
      yield* Salesforce.CorsAllowedOrigin('LocalDev', {
        targetOrg: scratch.alias,
        name: 'Local_Dev_Server',
        urlPattern: 'http://localhost:5173',
      })
    }

    return {
      stage: appConfig.stage,
      hub: {
        alias: hub.alias,
        orgId: hub.orgId,
        instanceUrl: hub.instanceUrl,
      },
      spoke:
        spoke === undefined
          ? null
          : { alias: spoke.alias, orgId: spoke.orgId, instanceUrl: spoke.instanceUrl },
      callout: callout ?? null,
      assignmentId: assignment === undefined ? null : assignment.id,
      scratch:
        scratch === undefined
          ? null
          : { alias: scratch.alias, orgId: scratch.orgId, expirationDate: scratch.expirationDate },
      jwtPublicCertPath: appConfig.jwtPublicCertPath,
    }
  }).pipe(
    // Stack programs may only fail with ConfigError. A Salesforce failure
    // still stops the run; it is a defect, and the message is unchanged.
    Effect.catch((error) => (error instanceof Config.ConfigError ? Effect.fail(error) : Effect.die(error))),
  ),
)

const spokeClientCredentials = (hub: Salesforce.Org, spoke: Salesforce.Org | undefined) =>
  Effect.gen(function* () {
    if (spoke === undefined) {
      return yield* Effect.die(new Error('Client credentials need the spoke org.'))
    }
    const client = yield* Salesforce.ExternalClientApp('SpokeClient', {
      targetOrg: spoke.alias,
      developerName: 'Spoke_Client',
      label: 'Spoke client',
      contactEmail: appConfig.contactEmail,
      description: 'Client-credentials External Client App on the spoke. Delete SpokeClient to remove it.',
      oauth: {
        scopes: ['Api'],
        callbackUrl: 'https://example.invalid/oauth/callback',
        clientCredentials: { runAsUsername: appConfig.runAsUsername },
        permittedUsers: {
          type: 'AdminApprovedPreAuthorized',
          permissionSets: [appConfig.permissionSet],
        },
        ipRelaxation: 'Enforce',
        pkceRequired: false,
        refreshToken: { policy: 'Zero' },
      },
      enabled: true,
      deletionPolicy: 'retain',
    })

    const tokenUrl = interpolate`${spoke.instanceUrl}/services/oauth2/token`
    const external = yield* Salesforce.ExternalCredential('SpokeExternal', {
      targetOrg: hub.alias,
      developerName: 'Spoke_EC',
      masterLabel: 'Spoke',
      authenticationProtocol: 'OAuth',
      authenticationProtocolVariant: 'ClientCredentialsClientSecretBasic',
      parameters: [
        {
          parameterName: 'AuthProviderUrl',
          parameterType: 'AuthProviderUrl',
          parameterValue: tokenUrl,
        },
      ],
      principals: [
        { principalName: 'Spoke_Principal', principalType: 'NamedPrincipal', sequenceNumber: 1 },
      ],
    })

    const named = yield* Salesforce.NamedCredential('SpokeNamed', {
      targetOrg: hub.alias,
      developerName: 'Spoke_NC',
      masterLabel: 'Spoke Named Credential',
      type: 'SecuredEndpoint',
      calloutUrl: spoke.instanceUrl,
      externalCredential: external.developerName,
      calloutOptions: {
        allowMergeFieldsInBody: false,
        allowMergeFieldsInHeader: true,
        generateAuthorizationHeader: true,
      },
    })

    if (appConfig.sections.bindClientSecret) {
      const secrets = yield* secretPair
      yield* Salesforce.ExternalCredentialSecret('SpokeSecret', {
        targetOrg: hub.alias,
        externalCredential: external.developerName,
        principalName: 'Spoke_Principal',
        principalType: 'NamedPrincipal',
        credentials: {
          clientId: { value: secrets.clientId, encrypted: false },
          clientSecret: { value: secrets.clientSecret, encrypted: true },
        },
        clientApp: {
          consumerKeySha256: client.consumerKeySha256,
          consumerId: client.consumerId,
        },
      })
    }

    // Example_Access must already exist on the hub. This links the principal
    // to that permission set. It does not create the permission set.
    const access = yield* Salesforce.ExternalCredentialPrincipalAccess('SpokePrincipalAccess', {
      targetOrg: hub.alias,
      permissionSetName: appConfig.permissionSet,
      externalCredential: external.developerName,
      principalName: 'Spoke_Principal',
    })

    return {
      externalCredential: external.developerName,
      namedCredential: named.developerName,
      restBaseCallout: named.restBaseCallout,
      consumerId: client.consumerId,
      consumerKeySha256: client.consumerKeySha256,
      authenticationStatus: external.authenticationStatus,
      principalAccessId: access.id,
    }
  })
