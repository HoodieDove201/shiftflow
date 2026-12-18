import { useState } from 'react';
import { WelcomeGate } from './components/auth/WelcomeGate';
import { AppShell } from './components/layout/AppShell';
import { SettingsModal } from './components/settings/SettingsModal';
import { SyncProvider, useSync } from './context/SyncContext';
import { CalendarPage } from './pages/CalendarPage';
import { ExportPage } from './pages/ExportPage';
import { JobsPage } from './pages/JobsPage';
import { ReportsPage } from './pages/ReportsPage';
import { ShiftsPage } from './pages/ShiftsPage';
import type { AppTab } from './types/models';

function ShiftFlowRoot() {
  const { ready, onboardingDone } = useSync();
  const [activeTab, setActiveTab] = useState<AppTab>('calendar');
  const [settingsOpen, setSettingsOpen] = useState(false);

  if (!ready) {
    return (
      <div className="min-h-dvh w-full bg-[var(--bg-canvas)] flex items-center justify-center">
        <div className="w-10 h-10 rounded-2xl overflow-hidden animate-pulse">
          <img src="/icon.svg" alt="ShiftFlow" className="w-full h-full" />
        </div>
      </div>
    );
  }

  if (!onboardingDone) {
    return <WelcomeGate />;
  }

  return (
    <>
      <AppShell
        activeTab={activeTab}
        onSelectTab={setActiveTab}
        onOpenSettings={() => setSettingsOpen(true)}
      >
        {activeTab === 'calendar' && (
          <CalendarPage onNavigateToJobs={() => setActiveTab('jobs')} />
        )}
        {activeTab === 'shifts' && <ShiftsPage />}
        {activeTab === 'jobs' && <JobsPage />}
        {activeTab === 'export' && <ExportPage />}
        {activeTab === 'reports' && <ReportsPage />}
      </AppShell>

      <SettingsModal open={settingsOpen} onClose={() => setSettingsOpen(false)} />
    </>
  );
}

export function App() {
  return (
    <SyncProvider>
      <ShiftFlowRoot />
    </SyncProvider>
  );
}

export default App;
