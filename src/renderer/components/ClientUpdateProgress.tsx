import { Progress } from '@cherrystudio/ui'
import type { UpdateState } from '@shared/types/clientUpdate'

export function downloadPercent({ received, size }: Pick<UpdateState, 'received' | 'size'>) {
  return size > 0 ? Math.min(100, Math.max(0, Math.floor((received * 100) / size))) : 0
}

export function ClientUpdateProgress({ percent, ring = false }: { percent: number; ring?: boolean }) {
  if (ring) {
    return (
      <svg
        aria-hidden="true"
        viewBox="0 0 24 24"
        className="size-5! -rotate-90 text-success"
        fill="none"
        stroke="currentColor"
        strokeWidth="2.6">
        <circle cx="12" cy="12" r="10" strokeOpacity="0.18" />
        <circle
          cx="12"
          cy="12"
          r="10"
          pathLength="100"
          strokeDasharray="100"
          strokeDashoffset={100 - percent}
          strokeLinecap={percent ? 'round' : 'butt'}
          className="motion-safe:transition-[stroke-dashoffset] motion-safe:duration-200"
        />
      </svg>
    )
  }
  return (
    <div className="flex min-w-36 flex-1 items-center gap-3 self-center">
      <Progress
        aria-label="下载进度"
        value={percent}
        className="min-w-0 flex-1 bg-success/15 [&::-webkit-progress-bar]:bg-transparent [&::-webkit-progress-value]:bg-success motion-safe:[&::-webkit-progress-value]:transition-[width] motion-safe:[&::-webkit-progress-value]:duration-200"
      />
      <span className="w-10 text-right font-medium text-foreground text-sm tabular-nums">{percent}%</span>
    </div>
  )
}
