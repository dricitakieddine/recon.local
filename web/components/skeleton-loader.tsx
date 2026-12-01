import { Skeleton } from "@/components/ui/skeleton";

/** Per-module skeleton loader shown while a module is in flight. */
export function ModuleSkeleton({ name }: { name?: string }) {
  return (
    <div className="rounded-lg border border-border p-3" aria-label={`loading ${name ?? "module"}`}>
      <div className="mb-2 flex items-center gap-2">
        <Skeleton className="h-3 w-24" />
        {name && <span className="text-[11px] text-muted-foreground">{name}</span>}
      </div>
      <div className="space-y-1.5">
        <Skeleton className="h-4 w-full" />
        <Skeleton className="h-4 w-5/6" />
        <Skeleton className="h-4 w-2/3" />
      </div>
    </div>
  );
}

export function FindingSkeletonRows({ rows = 4 }: { rows?: number }) {
  return (
    <div className="space-y-1.5 rounded-lg border border-border p-3">
      {Array.from({ length: rows }).map((_, i) => <Skeleton key={i} className="h-4 w-full" />)}
    </div>
  );
}
