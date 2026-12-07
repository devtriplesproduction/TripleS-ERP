import { Loader2 } from 'lucide-react'

export default function UpscalingLoading() {
  return (
    <div className="flex h-full w-full items-center justify-center p-8 bg-background">
      <div className="flex flex-col items-center gap-4 text-muted-foreground">
        <Loader2 className="h-8 w-8 animate-spin text-primary" />
        <p className="text-sm font-medium animate-pulse">Loading Upscaling module...</p>
      </div>
    </div>
  )
}
