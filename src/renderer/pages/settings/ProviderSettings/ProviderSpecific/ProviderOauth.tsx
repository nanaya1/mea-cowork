import { CircleDollarSign, ReceiptText } from 'lucide-react'
import type { FC } from 'react'
import { Trans, useTranslation } from 'react-i18next'

import { Button, RowFlex } from '@cherrystudio/ui'
import { resolveProviderIconRef, useIcon } from '@cherrystudio/ui/icons'
import { useProvider } from '@renderer/hooks/useProvider'
import { getVisibleProviderWebsite } from '@renderer/pages/settings/ProviderSettings/utils/providerDisplay'
import { providerBills, providerCharge } from '@renderer/services/oauth'
import { hasApiKeys } from '@shared/utils/provider'

interface Props {
  providerId: string
}

const ProviderOauth: FC<Props> = ({ providerId }) => {
  const { t } = useTranslation()
  const { provider } = useProvider(providerId)
  // Resolved before the early return below — hooks must run unconditionally.
  const Icon = useIcon(resolveProviderIconRef(providerId))

  if (!provider || !hasApiKeys(provider)) return null

  const officialWebsite = getVisibleProviderWebsite(provider.websites?.official)
  const providerWebsite = officialWebsite?.replace(/^https?:\/\//, '').replace(/\/.*$/, '') || provider.name

  const serviceDescription = (
    <Trans
      i18nKey="settings.provider.oauth.description"
      components={{
        website: <a className="text-inherit" href={officialWebsite ?? ''} rel="noreferrer" target="_blank" />
      }}
      values={{ provider: providerWebsite }}
    />
  )

  return (
    <div className="flex flex-col items-center justify-center gap-3 py-3 pb-2">
      {Icon ? (
        <Icon.Avatar size={60} />
      ) : (
        <div className="flex size-15 shrink-0 items-center justify-center rounded-full bg-muted text-[24px] font-bold">
          {provider.name[0]}
        </div>
      )}
      <RowFlex className="gap-2.5">
        <Button className="rounded-lg px-3 py-1.5 text-[13px] shadow-none" onClick={() => providerCharge(provider.id)}>
          <CircleDollarSign aria-hidden className="size-4 shrink-0 text-primary-foreground" />
          {t('settings.provider.charge')}
        </Button>
        <Button className="rounded-lg px-3 py-1.5 text-[13px] shadow-none" onClick={() => providerBills(provider.id)}>
          <ReceiptText aria-hidden className="size-4 shrink-0 text-primary-foreground" />
          {t('settings.provider.bills')}
        </Button>
      </RowFlex>
      <div className="flex items-center gap-1.5 text-[13px] leading-[1.35] text-muted-foreground">
        {serviceDescription}
      </div>
    </div>
  )
}

export default ProviderOauth
