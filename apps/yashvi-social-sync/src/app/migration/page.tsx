import { Suspense } from 'react';
import { MigrationView } from '@/components/MigrationView';

export default function MigrationPage() {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-screen items-center justify-center bg-slate-950 text-slate-400">
          Loading Historical Migration…
        </div>
      }
    >
      <MigrationView />
    </Suspense>
  );
}
