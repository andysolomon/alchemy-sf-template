import assert from 'node:assert/strict'
import { existsSync } from 'node:fs'
import { describe, it } from 'node:test'
import { appConfig, assertAppConfig, type AppConfig } from './app.config.ts'

describe('appConfig', () => {
  it('ships placeholders, with scratch orgs and secret binding off', () => {
    assert.equal(appConfig.name, 'alchemy-sf-template')
    assert.equal(appConfig.stackName, 'AlchemySfTemplate')
    assert.equal(appConfig.stage, 'dev')
    assert.equal(appConfig.orgs.hub, 'placeholder-hub')
    assert.equal(appConfig.orgs.spoke, 'placeholder-spoke')
    assert.equal(appConfig.orgs.devHub, 'placeholder-devhub')
    assert.equal(appConfig.orgs.scratch, 'placeholder-scratch')
    assert.equal(appConfig.assigneeUsername, 'integration@example.invalid')
    assert.equal(appConfig.contactEmail, 'platform@example.invalid')
    assert.equal(appConfig.jwtPublicCertPath, 'certs/jwt-public.pem')
    assert.equal(appConfig.sections.bindClientSecret, false)
    assert.equal(appConfig.sections.scratchOrg, false)
    assert.equal(appConfig.sections.clientCredentials, true)
    assert.doesNotThrow(() => assertAppConfig(appConfig))
  })

  it('points the permission set at the source file, not an Alchemy definition', () => {
    const path = `force-app/main/default/permissionsets/${appConfig.permissionSet}.permissionset-meta.xml`
    assert.equal(existsSync(path), true)
  })

  it('rejects a non-label alias and a config that embeds an org host', () => {
    const brokenAlias: AppConfig = {
      ...appConfig,
      orgs: { ...appConfig.orgs, hub: 'Not A Label' },
    }
    assert.throws(() => assertAppConfig(brokenAlias), /orgs\.hub/)

    const withHost: AppConfig = {
      ...appConfig,
      contactEmail: 'user@example' + '.my.' + 'salesforce.com',
    }
    assert.throws(() => assertAppConfig(withHost), /My Domain/)
  })
})
