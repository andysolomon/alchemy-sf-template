import { localState } from 'alchemy'

export type StateMode = 'local' | 'remote'

/**
 * Local state is for a laptop. `.alchemy/` is gitignored. It stores resource
 * props and outputs. It does not store access tokens, consumer keys, or
 * credential values. `ExternalCredentialSecret` persists a SHA-256 digest.
 * `ExternalClientApp` persists `consumerKeySha256`.
 *
 * CI on a clean runner must not use local state: every resource would plan
 * as new, and a scratch org created earlier would be forgotten. Change
 * `stateMode` to `'remote'` in the same edit that returns a remote store.
 * The plan workflow refuses to run while this stays `'local'`.
 *
 * The provider's GitHub Actions examples use Cloudflare:
 *
 *   import * as Cloudflare from '@alchemy.run/cloudflare'
 *   export const stateMode = 'remote' satisfies StateMode
 *   export const stackState = () => Cloudflare.state()
 *
 * Install `@alchemy.run/cloudflare` before that swap. Put the account id and
 * API token in the CI secret store. Do not commit them. Any other remote
 * Alchemy state store is fine; drop the Cloudflare names if you use one.
 */
export const stateMode: StateMode = 'local'

export const stackState = () => localState()
