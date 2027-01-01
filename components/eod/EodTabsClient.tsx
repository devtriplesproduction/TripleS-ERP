"use client";

import { useState, useTransition, useEffect } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { BarChart2, Send, Loader2, History } from "lucide-react";
import { cn } from "@/lib/utils";

interface EodTabsClientProps {
  activeTab: string;
  isSuperAdmin: boolean;
  canReview?: boolean;
  pendingSwapCount?: number;
  className?: string;
}

export function EodTabsClient({
  activeTab,
  isSuperAdmin,
  canReview = true,
  pendingSwapCount = 0,
  className,
}: EodTabsClientProps) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [isPending, startTransition] = useTransition();
  const [clickedTab, setClickedTab] = useState<string | null>(null);

  const [prevActiveTab, setPrevActiveTab] = useState(activeTab);

  if (activeTab !== prevActiveTab) {
    setPrevActiveTab(activeTab);
    setClickedTab(null);
  }

  const handleTabChange = (tab: string) => {
    if (tab === activeTab || isPending) return;
    setClickedTab(tab);
    
    const params = new URLSearchParams(searchParams.toString());
    params.set("tab", tab);
    
    startTransition(() => {
      router.push(`?${params.toString()}`);
    });
  };

  return (
    <div className={cn("flex glass text-card-foreground p-1 rounded-lg h-9 items-center shrink-0 overflow-x-auto no-scrollbar", className)}>
      {canReview && (
        <button
          onClick={() => handleTabChange('review')}
          disabled={isPending}
          className={`px-3 sm:px-3.5 h-full rounded-lg text-xs sm:text-sm font-semibold transition-colors flex items-center gap-1.5 sm:gap-2 whitespace-nowrap ${
            activeTab === 'review' ? 'glass-active' : 'text-muted-foreground hover:text-foreground hover:bg-black/5 dark:hover:bg-white/10'
          } ${isPending ? 'opacity-70 cursor-not-allowed' : ''}`}
        >
          {isPending && clickedTab === 'review' ? <Loader2 className="w-4 h-4 animate-spin" /> : <BarChart2 className="w-4 h-4" />}
          Review EOD
        </button>
      )}
      {!isSuperAdmin && (
        <button
          onClick={() => handleTabChange('submit')}
          disabled={isPending}
          className={`px-3 sm:px-3.5 h-full rounded-lg text-xs sm:text-sm font-semibold transition-colors flex items-center gap-1.5 sm:gap-2 whitespace-nowrap ${
            activeTab === 'submit' ? 'glass-active' : 'text-muted-foreground hover:text-foreground hover:bg-black/5 dark:hover:bg-white/10'
          } ${isPending ? 'opacity-70 cursor-not-allowed' : ''}`}
        >
          {isPending && clickedTab === 'submit' ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
          Submit EOD
        </button>
      )}
      <button
        onClick={() => handleTabChange('swap-requests')}
        disabled={isPending}
        className={`px-3 sm:px-3.5 h-full rounded-lg text-xs sm:text-sm font-semibold transition-colors flex items-center gap-1.5 sm:gap-2 whitespace-nowrap ${
          activeTab === 'swap-requests' ? 'glass-active' : 'text-muted-foreground hover:text-foreground hover:bg-black/5 dark:hover:bg-white/10'
        } ${isPending ? 'opacity-70 cursor-not-allowed' : ''}`}
      >
        {isPending && clickedTab === 'swap-requests' ? <Loader2 className="w-4 h-4 animate-spin" /> : <History className="w-4 h-4" />}
        Swap Requests
        {pendingSwapCount > 0 && (
          <span className="ml-0.5 inline-flex items-center justify-center min-w-[18px] h-[18px] px-1 rounded-full text-[10px] font-bold bg-amber-500/20 text-amber-700 dark:text-amber-300 border border-amber-500/30">
            {pendingSwapCount > 99 ? '99+' : pendingSwapCount}
          </span>
        )}
      </button>
    </div>
  );
}
