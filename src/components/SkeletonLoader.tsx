import React from 'react';

export const DashboardSkeleton: React.FC = () => (
  <div className="space-y-6 animate-pulse" aria-label="Yuklanmoqda">
    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
      {[1, 2, 3, 4].map((i) => (
        <div
          key={i}
          className="h-28 rounded-xl bg-white dark:bg-[#22131B] border border-pink-200/80 dark:border-pink-900/50 p-5"
        >
          <div className="h-3 w-24 rounded bg-pink-100 dark:bg-pink-950/60" />
          <div className="mt-4 h-6 w-36 rounded bg-pink-100 dark:bg-pink-950/60" />
        </div>
      ))}
    </div>
    <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
      <div className="lg:col-span-2 h-72 rounded-xl bg-white dark:bg-[#22131B] border border-pink-200/80 dark:border-pink-900/50" />
      <div className="h-72 rounded-xl bg-white dark:bg-[#22131B] border border-pink-200/80 dark:border-pink-900/50" />
    </div>
  </div>
);
