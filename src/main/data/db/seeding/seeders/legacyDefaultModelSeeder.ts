import { eq } from 'drizzle-orm'

import { userModelTable } from '@data/db/schemas/userModel'
import { userProviderTable } from '@data/db/schemas/userProvider'
import { CHERRYAI_DEFAULT_UNIQUE_MODEL_ID, CHERRYAI_PROVIDER_ID } from '@shared/data/presets/cherryai'

import type { DbType, ISeeder } from '../../types'

export class LegacyDefaultModelSeeder implements ISeeder {
  // MEA:provider-branding Retain the original journal key, but never provision missing legacy rows.
  readonly name = 'cherryaiDefaultModel'
  readonly description = 'Disable the legacy provider and hide its default model when present'
  readonly version = 'disable-existing-only-v1'
  readonly executionPolicy = 'run-on-change' as const

  run(db: DbType): void {
    db.transaction((tx) => {
      tx.update(userProviderTable)
        .set({ isEnabled: false })
        .where(eq(userProviderTable.providerId, CHERRYAI_PROVIDER_ID))
        .run()
      tx.update(userModelTable)
        .set({ isEnabled: false, isHidden: true })
        .where(eq(userModelTable.id, CHERRYAI_DEFAULT_UNIQUE_MODEL_ID))
        .run()
    })
  }
}
