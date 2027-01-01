'use client';

import { useRouter, useSearchParams } from 'next/navigation';
import { Dropdown } from '@/components/ui/Dropdown';
export function BranchSelectorClient({ branches }: { branches: { id: string; name: string }[] }) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const currentBranch = searchParams.get('branch') || 'all';

  const handleChange = (val: string) => {
    const params = new URLSearchParams(searchParams.toString());
    if (val === 'all') {
      params.delete('branch');
    } else {
      params.set('branch', val);
    }
    router.push(`?${params.toString()}`);
  };

  return (
    <div className="w-full sm:w-44 shrink-0 flex items-center">
      <Dropdown
        name="branch"
        value={currentBranch}
        onChange={(val) => handleChange(val as string)}
        options={[
          { label: 'All Branches', value: 'all' },
          ...branches.map(b => ({ label: b.name, value: b.id }))
        ]}
        className="!space-y-0 !w-full"
        buttonClassName="!h-9 rounded-lg bg-card/60 dark:bg-[#141416] hover:bg-card dark:hover:bg-[#1a1a1d] text-foreground border border-border/80 hover:border-border text-xs sm:text-sm font-medium px-3 shadow-none"
      />
    </div>
  );
}
