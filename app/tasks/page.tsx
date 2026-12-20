import { Suspense } from 'react';
import { TasksView } from '@/components/TasksView';

export default function TasksPage() {
  return (
    <Suspense
      fallback={
        <div className="space-y-4 animate-pulse">
          <div className="h-10 w-48 rounded-lg bg-[#0e131f]" />
          <div className="h-56 rounded-2xl bg-[#0e131f]" />
        </div>
      }
    >
      <TasksView />
    </Suspense>
  );
}
