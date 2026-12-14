import { useState } from 'react'

const palette = [
  { backgroundColor: '#eaf6ed', color: '#39734b' },
  { backgroundColor: '#eaf1fa', color: '#496c94' },
  { backgroundColor: '#fff2df', color: '#936324' },
  { backgroundColor: '#f3edf8', color: '#76578b' },
  { backgroundColor: '#edf3f4', color: '#526a70' }
]

export interface SkillAvatarProps {
  name: string
  index: number
  iconUrl?: string | null
  source?: 'org' | 'skillhub'
}

export function SkillInitialAvatar({ name, index, iconUrl, source, detail }: SkillAvatarProps & { detail?: boolean }) {
  const [failedUrl, setFailedUrl] = useState<string>()
  const image = iconUrl && iconUrl !== failedUrl ? iconUrl : null
  const muted = image && source === 'skillhub'
  const initial = Array.from(name.trim())[0] ?? '?'
  return (
    <span
      aria-hidden
      className={`grid shrink-0 place-items-center overflow-hidden font-semibold ${detail ? 'size-16 rounded-2xl text-2xl' : 'size-9 rounded-full text-sm'} ${muted ? 'bg-muted' : ''}`}
      style={muted ? undefined : palette[index % palette.length]}>
      {image ? (
        <img
          src={image}
          alt=""
          draggable={false}
          className={detail ? 'size-full object-contain' : 'size-full object-cover'}
          onError={() => setFailedUrl(image)}
        />
      ) : source === 'org' ? (
        initial.toLocaleUpperCase()
      ) : (
        initial
      )}
    </span>
  )
}
