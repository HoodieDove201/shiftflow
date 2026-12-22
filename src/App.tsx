import { useState } from 'react';
import { Loader2 } from 'lucide-react';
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
        <Loader2 className="w-7 h-7 animate-spin text-blue-400" />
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
          <CalendarPage
            onNavigateToJobs={() => setActiveTab('jobs')}
            onOpenSettings={() => setSettingsOpen(true)}
          />
        )}
        {activeTab === 'shifts' && <ShiftsPage onOpenSettings={() => setSettingsOpen(true)} />}
        {activeTab === 'jobs' && <JobsPage onOpenSettings={() => setSettingsOpen(true)} />}
        {activeTab === 'export' && <ExportPage onOpenSettings={() => setSettingsOpen(true)} />}
        {activeTab === 'reports' && <ReportsPage onOpenSettings={() => setSettingsOpen(true)} />}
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
