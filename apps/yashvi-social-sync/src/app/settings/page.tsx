import { Suspense } from 'react';
import { SettingsView } from '@/components/SettingsView';

export default function SettingsPage() {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-screen items-center justify-center bg-slate-950 text-slate-400">
          Loading Settings…
        </div>
      }
    >
      <SettingsView />
    </Suspense>
  );
}
