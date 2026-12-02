/**
 * Gate for `npm run destroy`. Alchemy still receives `--yes`.
 * The gate is the word "yes", not a credential.
 */
if (process.env.ALCHEMY_DESTROY !== 'yes') {
  console.error('Refusing to destroy. This deletes Salesforce rows this stack created.')
  console.error('A scratch org created by Salesforce.ScratchOrg is deleted with them.')
  console.error('Sandbox, Developer Edition, and production orgs are not deleted.')
  console.error('An External Client App left on deletionPolicy "retain" stays in the org.')
  console.error('Run: ALCHEMY_DESTROY=yes npm run destroy')
  process.exit(1)
}
