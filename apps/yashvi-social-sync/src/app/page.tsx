import { Suspense } from 'react';
import { DashboardView } from '@/components/DashboardView';

export default function HomePage() {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-screen items-center justify-center bg-slate-950 text-slate-400">
          Loading Yashvi Social Sync…
        </div>
      }
    >
      <DashboardView />
    </Suspense>
  );
}
