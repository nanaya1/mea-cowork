import type { FC } from 'react'

import type { CompoundIcon } from '@cherrystudio/ui'
import { Avatar, AvatarImage } from '@cherrystudio/ui'

interface Props {
  logo: string | object | undefined
  size?: number
  shape?: 'circle' | 'rounded'
  /** Render the default 1px border. Disable for hero logos that look cleaner without it. */
  bordered?: boolean
  className?: string
  /** Accessible name for URL logos. Pass `""` when the image is decorative. */
  alt?: string
}

/**
 * Renders either a CompoundIcon avatar or a plain image avatar,
 * depending on whether the logo is a CompoundIcon or a string URL.
 */
const LogoAvatar: FC<Props> = ({ logo, size = 32, shape = 'rounded', bordered = true, className, alt }) => {
  if (!logo) return null

  const borderClass = bordered ? 'border border-border' : ''

  if (typeof logo !== 'string') {
    const Icon = logo as CompoundIcon
    return <Icon.Avatar size={size} shape={shape} className={className} />
  }

  return (
    <Avatar
      className={`${borderClass} ${shape === 'circle' ? 'rounded-full' : 'rounded-[20%]'} ${className ?? ''}`.trim()}
      style={{ width: size, height: size }}>
      <AvatarImage alt={alt} className="object-contain p-[6%]" src={logo} />
    </Avatar>
  )
}

export default LogoAvatar
