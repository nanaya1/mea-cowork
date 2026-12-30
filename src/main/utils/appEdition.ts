import { readFileSync } from 'node:fs'
import path from 'node:path'

import { app } from 'electron'

import { application } from '@application'
import type { AppEdition } from '@shared/types/appEdition'

const APPLICATION_IDS = {
  global: 'com.meacowork.enterprise',
  cn: 'com.meacowork.enterprise.cn'
} as const satisfies Record<AppEdition, string>

function parseAppEdition(value: unknown): AppEdition {
  if (value === undefined || value === 'global') {
    return 'global'
  }
  if (value === 'cn') {
    return 'cn'
  }
  throw new Error(`Unsupported application edition: ${String(value)}`)
}

function resolveAppEdition(): AppEdition {
  const developmentEdition = process.env.CHERRY_EDITION?.trim().toLowerCase()
  if (!app.isPackaged && developmentEdition) {
    return parseAppEdition(developmentEdition)
  }

  const packagePath = app.isPackaged
    ? application.getPath('app.root', 'package.json')
    : path.resolve(process.cwd(), 'package.json')
  const packageMetadata = JSON.parse(readFileSync(packagePath, 'utf8')) as {
    meaEdition?: unknown
    cherryEdition?: unknown
  }

  return parseAppEdition('meaEdition' in packageMetadata ? packageMetadata.meaEdition : packageMetadata.cherryEdition)
}

let cachedAppEdition: AppEdition | undefined

export function getAppEdition(): AppEdition {
  cachedAppEdition ??= resolveAppEdition()
  return cachedAppEdition
}

export function getApplicationId(): string {
  return APPLICATION_IDS[getAppEdition()]
}
