import { getPackageEdition } from '@main/utils/appEdition'

// MEA:cherry-service-access The installed edition is independent of cloud accounts and IP lookup.
export const desktopRegionService = { getEdition: getPackageEdition }
