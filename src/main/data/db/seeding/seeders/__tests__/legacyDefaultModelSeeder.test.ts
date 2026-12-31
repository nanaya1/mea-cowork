import { setupTestDatabase } from '@test-helpers/db'
import { eq } from 'drizzle-orm'
import { describe, expect, it } from 'vitest'

import { appStateTable } from '@data/db/schemas/appState'
import { preferenceTable } from '@data/db/schemas/preference'
import { userModelTable } from '@data/db/schemas/userModel'
import { userProviderTable } from '@data/db/schemas/userProvider'
import { LegacyDefaultModelSeeder } from '@data/db/seeding/seeders/legacyDefaultModelSeeder'
import { SeedRunner } from '@data/db/seeding/SeedRunner'
import { generateOrderKeyBetween } from '@data/services/utils/orderKey'
import {
  CHERRY_CLOUD_PROVIDER_ID,
  CHERRYAI_DEFAULT_MODEL_ID,
  CHERRYAI_DEFAULT_UNIQUE_MODEL_ID,
  CHERRYAI_PROVIDER_ID
} from '@shared/data/presets/cherryai'

describe('LegacyDefaultModelSeeder', () => {
  const dbh = setupTestDatabase()

  it('retains the existing seed journal key', () => {
    expect(new LegacyDefaultModelSeeder().name).toBe('cherryaiDefaultModel')
  })

  it('leaves fresh provider, model and preference tables empty', () => {
    new LegacyDefaultModelSeeder().run(dbh.db)
    expect(dbh.db.select().from(userProviderTable).all()).toEqual([])
    expect(dbh.db.select().from(userModelTable).all()).toEqual([])
    expect(dbh.db.select().from(preferenceTable).all()).toEqual([])
  })

  it('disables an existing provider without recreating its missing model', () => {
    dbh.db
      .insert(userProviderTable)
      .values({
        providerId: CHERRYAI_PROVIDER_ID,
        name: 'Historical provider',
        orderKey: generateOrderKeyBetween(null, null),
        isEnabled: true
      })
      .run()
    new LegacyDefaultModelSeeder().run(dbh.db)
    expect(dbh.db.select().from(userProviderTable).get()).toMatchObject({
      name: 'Historical provider',
      isEnabled: false
    })
    expect(dbh.db.select().from(userModelTable).all()).toEqual([])
  })

  it('preserves an existing subscription provider for historical data', async () => {
    await dbh.db.insert(userProviderTable).values({
      providerId: CHERRY_CLOUD_PROVIDER_ID,
      presetProviderId: CHERRYAI_PROVIDER_ID,
      name: 'Historical account',
      orderKey: generateOrderKeyBetween(null, null),
      isEnabled: false
    })
    new LegacyDefaultModelSeeder().run(dbh.db)
    const row = dbh.db
      .select()
      .from(userProviderTable)
      .where(eq(userProviderTable.providerId, CHERRY_CLOUD_PROVIDER_ID))
      .get()
    expect(row).toMatchObject({ name: 'Historical account', isEnabled: false })
  })

  it('disables and hides existing legacy rows without changing their identity', async () => {
    await dbh.db.insert(userProviderTable).values({
      providerId: CHERRYAI_PROVIDER_ID,
      presetProviderId: CHERRYAI_PROVIDER_ID,
      name: 'Renamed CherryAI',
      orderKey: generateOrderKeyBetween(null, null),
      isEnabled: true
    })
    await dbh.db.insert(userModelTable).values({
      id: CHERRYAI_DEFAULT_UNIQUE_MODEL_ID,
      providerId: CHERRYAI_PROVIDER_ID,
      modelId: CHERRYAI_DEFAULT_MODEL_ID,
      name: 'Renamed Qwen',
      capabilities: [],
      supportsStreaming: true,
      orderKey: generateOrderKeyBetween(null, null),
      isEnabled: true,
      isHidden: false
    })

    dbh.db
      .insert(appStateTable)
      .values({ key: 'seed:cherryaiDefaultModel', value: { version: 'previous-hash' } })
      .run()
    const runner = new SeedRunner(dbh.db)
    runner.runAll([new LegacyDefaultModelSeeder()])
    runner.runAll([new LegacyDefaultModelSeeder()])

    const [provider] = await dbh.db
      .select()
      .from(userProviderTable)
      .where(eq(userProviderTable.providerId, CHERRYAI_PROVIDER_ID))
    const [model] = await dbh.db
      .select()
      .from(userModelTable)
      .where(eq(userModelTable.id, CHERRYAI_DEFAULT_UNIQUE_MODEL_ID))

    expect(provider).toMatchObject({ name: 'Renamed CherryAI', isEnabled: false })
    expect(model).toMatchObject({ name: 'Renamed Qwen', isEnabled: false, isHidden: true })
  })
})
