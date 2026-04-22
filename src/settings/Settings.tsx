import { useEffect, useState, type ReactNode } from 'react';
import { WINDOW_NAMES, onMessage, sendTo, type Message } from '@/shared/messaging';
import type {
  AuthStatusPayload,
  InventoryPollStatus,
  LockItemPayload,
  LockResultPayload,
  ManifestStatusPayload,
  PingPayload,
  PongPayload,
} from '@/shared/types';

type TabId = 'account' | 'filters' | 'alerts' | 'about';

const TABS: Array<{ id: TabId; label: string }> = [
  { id: 'account', label: 'Account' },
  { id: 'filters', label: 'Loot Filters' },
  { id: 'alerts', label: 'Alerts' },
  { id: 'about', label: 'About' },
];

export function Settings() {
  const [activeTab, setActiveTab] = useState<TabId>('account');
  const [pingStatus, setPingStatus] = useState<string>('No ping sent yet.');
  const [auth, setAuth] = useState<AuthStatusPayload>({ loggedIn: false });
  const [pollStatus, setPollStatus] = useState<InventoryPollStatus>({
    lastPollAt: null,
    state: 'idle',
    lastError: null,
    itemsKnown: 0,
  });
  const [manifest, setManifest] = useState<ManifestStatusPayload>({
    stage: 'idle',
    version: null,
    downloadedAt: null,
    pct: 0,
  });
  const [loggingIn, setLoggingIn] = useState(false);
  const [lockResult, setLockResult] = useState<LockResultPayload | null>(null);
  const [lockInstanceId, setLockInstanceId] = useState('');
  const [lockMembershipType, setLockMembershipType] = useState('3');
  const [lockCharacterId, setLockCharacterId] = useState('');
  const [nowTick, setNowTick] = useState(Date.now());

  useEffect(() => {
    onMessage((msg: Message) => {
      switch (msg.type) {
        case 'pong': {
          const pong = msg.payload as PongPayload;
          const rtt = Date.now() - pong.echoSentAt;
          setPingStatus(`Pong from ${pong.from} — RTT ~${rtt}ms.`);
          return;
        }
        case 'auth-status-changed':
          setAuth((msg.payload as AuthStatusPayload) ?? { loggedIn: false });
          setLoggingIn(false);
          return;
        case 'inventory-poll-status':
          setPollStatus(msg.payload as InventoryPollStatus);
          return;
        case 'manifest-status':
          setManifest(msg.payload as ManifestStatusPayload);
          return;
        case 'lock-result':
          setLockResult(msg.payload as LockResultPayload);
          return;
      }
    });
  }, []);

  useEffect(() => {
    const id = setInterval(() => setNowTick(Date.now()), 1000);
    return () => clearInterval(id);
  }, []);

  function handlePing() {
    const payload: PingPayload = { from: WINDOW_NAMES.settings, sentAt: Date.now() };
    sendTo(WINDOW_NAMES.background, { type: 'ping', payload });
    setPingStatus('Ping sent, awaiting pong…');
  }

  function handleShowOverlay() {
    sendTo(WINDOW_NAMES.background, { type: 'show-overlay' });
  }

  function handleHideOverlay() {
    sendTo(WINDOW_NAMES.background, { type: 'hide-overlay' });
  }

  function handleLogin() {
    setLoggingIn(true);
    sendTo(WINDOW_NAMES.background, { type: 'auth-start' });
  }

  function handleCancelLogin() {
    setLoggingIn(false);
  }

  function handleLogout() {
    sendTo(WINDOW_NAMES.background, { type: 'auth-logout' });
  }

  function handleForceRebaseline() {
    sendTo(WINDOW_NAMES.background, { type: 'force-rebaseline' });
  }

  function handleTriggerFakeDrop() {
    sendTo(WINDOW_NAMES.background, { type: 'trigger-fake-drop' });
  }

  function handleLock(locked: boolean) {
    if (!lockInstanceId.trim() || !lockCharacterId.trim()) return;
    const payload: LockItemPayload = {
      membershipType: Number(lockMembershipType),
      characterId: lockCharacterId.trim(),
      instanceId: lockInstanceId.trim(),
    };
    sendTo(WINDOW_NAMES.background, {
      type: locked ? 'lock-item' : 'unlock-item',
      payload,
    });
  }

  return (
    <div className="h-full w-full flex flex-col bg-gray-950 text-gray-100">
      <header className="px-6 pt-5 pb-2 border-b border-gray-800">
        <div className="flex items-baseline justify-between">
          <h1 className="text-xl font-semibold text-amber-400">Cryptarch</h1>
          <span className="text-xs text-gray-500">v0.1.0</span>
        </div>
        <nav className="mt-4 flex gap-1">
          {TABS.map((tab) => (
            <button
              key={tab.id}
              onClick={() => setActiveTab(tab.id)}
              className={
                'px-4 py-2 text-sm rounded-t-md border-b-2 transition-colors ' +
                (activeTab === tab.id
                  ? 'border-amber-400 text-amber-300 bg-gray-900'
                  : 'border-transparent text-gray-400 hover:text-gray-200')
              }
            >
              {tab.label}
            </button>
          ))}
        </nav>
      </header>

      <main className="flex-1 overflow-auto p-6 space-y-4">
        {activeTab === 'account' && (
          <>
            <AccountPanel
              auth={auth}
              pollStatus={pollStatus}
              manifest={manifest}
              loggingIn={loggingIn}
              nowTick={nowTick}
              onLogin={handleLogin}
              onCancelLogin={handleCancelLogin}
              onLogout={handleLogout}
            />
            <DebugCard
              pingStatus={pingStatus}
              onPing={handlePing}
              onShowOverlay={handleShowOverlay}
              onHideOverlay={handleHideOverlay}
              onForceRebaseline={handleForceRebaseline}
              onTriggerFakeDrop={handleTriggerFakeDrop}
              lockInstanceId={lockInstanceId}
              lockCharacterId={lockCharacterId}
              lockMembershipType={lockMembershipType}
              onLockInstanceIdChange={setLockInstanceId}
              onLockCharacterIdChange={setLockCharacterId}
              onLockMembershipTypeChange={setLockMembershipType}
              onLock={() => handleLock(true)}
              onUnlock={() => handleLock(false)}
              lockResult={lockResult}
            />
          </>
        )}
        {activeTab === 'filters' && <ComingSoonCard title="Loot Filters" />}
        {activeTab === 'alerts' && <ComingSoonCard title="Alerts" />}
        {activeTab === 'about' && (
          <>
            <ComingSoonCard title="About" />
            <p className="text-xs text-gray-500 px-1">
              Scaffold build — Brief #1 complete. Scoring arrives in Brief #2.
            </p>
          </>
        )}
      </main>
    </div>
  );
}

function ComingSoonCard({ title }: { title: string }) {
  return (
    <div className="rounded-lg border border-gray-800 bg-gray-900/60 p-5">
      <h2 className="text-base font-medium text-gray-200">{title}</h2>
      <p className="text-sm text-gray-500 mt-1">Coming soon.</p>
    </div>
  );
}

function AccountPanel(props: {
  auth: AuthStatusPayload;
  pollStatus: InventoryPollStatus;
  manifest: ManifestStatusPayload;
  loggingIn: boolean;
  nowTick: number;
  onLogin: () => void;
  onCancelLogin: () => void;
  onLogout: () => void;
}) {
  const { auth, pollStatus, manifest, loggingIn, nowTick, onLogin, onCancelLogin, onLogout } = props;

  if (!auth.loggedIn && loggingIn) {
    return (
      <div className="rounded-lg border border-gray-800 bg-gray-900/60 p-5 space-y-3">
        <h2 className="text-base font-medium text-gray-200">Waiting for browser login…</h2>
        <p className="text-sm text-gray-400">
          Approve Cryptarch on bungie.net, then this window will finish signing you in.
        </p>
        <button
          onClick={onCancelLogin}
          className="px-3 py-1.5 text-sm rounded-md bg-gray-700 text-gray-100 hover:bg-gray-600"
        >
          Cancel
        </button>
      </div>
    );
  }

  if (!auth.loggedIn) {
    return (
      <div className="rounded-lg border border-gray-800 bg-gray-900/60 p-5 space-y-3">
        <h2 className="text-base font-medium text-gray-200">Log in with Bungie</h2>
        <p className="text-sm text-gray-400">
          Cryptarch needs access to your Destiny inventory to detect drops. It will open
          bungie.net in your browser.
        </p>
        <button
          onClick={onLogin}
          className="px-4 py-2 text-sm rounded-md bg-amber-500 text-gray-950 font-medium hover:bg-amber-400"
        >
          Log in with Bungie
        </button>
      </div>
    );
  }

  const dotClass =
    pollStatus.state === 'polling'
      ? 'bg-green-500'
      : pollStatus.state === 'baselining'
        ? 'bg-yellow-400'
        : pollStatus.state === 'backing-off'
          ? 'bg-orange-500'
          : pollStatus.state === 'paused' || pollStatus.state === 'idle'
            ? 'bg-gray-500'
            : 'bg-red-500';

  const lastPollText = pollStatus.lastPollAt
    ? `Last checked: ${formatSecondsAgo(nowTick - pollStatus.lastPollAt)}`
    : 'No polls yet.';

  const manifestText =
    manifest.stage === 'done'
      ? `Manifest: v${shortenVersion(manifest.version)}, downloaded ${formatRelative(nowTick - (manifest.downloadedAt ?? nowTick))} ago`
      : manifest.stage === 'downloading'
        ? `Manifest: downloading (${manifest.pct}%)`
        : manifest.stage === 'error'
          ? `Manifest: error — ${manifest.error ?? 'unknown'}`
          : `Manifest: ${manifest.stage}`;

  return (
    <div className="rounded-lg border border-gray-800 bg-gray-900/60 p-5 space-y-4">
      <div className="flex items-start justify-between">
        <div>
          <h2 className="text-base font-medium text-gray-200">{auth.bungieName ?? 'Signed in'}</h2>
          <p className="text-sm text-gray-400 mt-0.5">
            {auth.displayName ? `Destiny: ${auth.displayName}` : 'Destiny membership loaded.'}
          </p>
        </div>
        <button
          onClick={onLogout}
          className="px-3 py-1.5 text-sm rounded-md border border-gray-700 text-gray-200 hover:bg-gray-800"
        >
          Log out
        </button>
      </div>

      <div className="flex items-center gap-2 text-sm text-gray-300">
        <span className={`inline-block w-2 h-2 rounded-full ${dotClass}`} aria-hidden="true" />
        <span>
          {pollStatus.state} · {pollStatus.itemsKnown} items known
        </span>
      </div>

      <div className="text-xs text-gray-500 space-y-1">
        <div>{lastPollText}</div>
        <div>{manifestText}</div>
        {pollStatus.lastError && <div className="text-red-400">Error: {pollStatus.lastError}</div>}
      </div>
    </div>
  );
}

function DebugCard(props: {
  pingStatus: string;
  onPing: () => void;
  onShowOverlay: () => void;
  onHideOverlay: () => void;
  onForceRebaseline: () => void;
  onTriggerFakeDrop: () => void;
  lockInstanceId: string;
  lockCharacterId: string;
  lockMembershipType: string;
  onLockInstanceIdChange: (v: string) => void;
  onLockCharacterIdChange: (v: string) => void;
  onLockMembershipTypeChange: (v: string) => void;
  onLock: () => void;
  onUnlock: () => void;
  lockResult: LockResultPayload | null;
}) {
  return (
    <div className="rounded-lg border border-amber-500/30 bg-gray-900/60 p-5 space-y-3">
      <div>
        <h2 className="text-base font-medium text-amber-300">Dev / Smoke Test</h2>
        <p className="text-xs text-gray-500 mt-1">Removed in Brief #6.</p>
      </div>

      <div className="flex gap-2 flex-wrap">
        <DebugButton onClick={props.onPing} primary>
          Ping background
        </DebugButton>
        <DebugButton onClick={props.onShowOverlay}>Show overlay</DebugButton>
        <DebugButton onClick={props.onHideOverlay}>Hide overlay</DebugButton>
        <DebugButton onClick={props.onForceRebaseline}>Force re-baseline</DebugButton>
        <DebugButton onClick={props.onTriggerFakeDrop}>Trigger fake drop</DebugButton>
      </div>
      <div className="text-xs text-gray-400 font-mono">{props.pingStatus}</div>

      <div className="pt-3 border-t border-gray-800 space-y-2">
        <p className="text-xs text-gray-400">Lock test item (requires known instance + character ID):</p>
        <div className="grid grid-cols-3 gap-2">
          <LabeledInput
            label="instance ID"
            value={props.lockInstanceId}
            onChange={props.onLockInstanceIdChange}
          />
          <LabeledInput
            label="character ID"
            value={props.lockCharacterId}
            onChange={props.onLockCharacterIdChange}
          />
          <LabeledInput
            label="membership type"
            value={props.lockMembershipType}
            onChange={props.onLockMembershipTypeChange}
          />
        </div>
        <div className="flex gap-2">
          <DebugButton onClick={props.onLock}>Lock</DebugButton>
          <DebugButton onClick={props.onUnlock}>Unlock</DebugButton>
        </div>
        {props.lockResult && (
          <div
            className={`text-xs font-mono ${props.lockResult.success ? 'text-green-400' : 'text-red-400'}`}
          >
            {props.lockResult.success
              ? `OK — ${props.lockResult.instanceId} ${props.lockResult.locked ? 'locked' : 'unlocked'}`
              : `FAIL — ${props.lockResult.error ?? 'unknown'}`}
          </div>
        )}
      </div>
    </div>
  );
}

function DebugButton(props: {
  onClick: () => void;
  children: ReactNode;
  primary?: boolean;
}) {
  const cls = props.primary
    ? 'bg-amber-500 text-gray-950 hover:bg-amber-400'
    : 'bg-gray-700 text-gray-100 hover:bg-gray-600';
  return (
    <button
      onClick={props.onClick}
      className={`px-3 py-1.5 text-sm rounded-md font-medium ${cls}`}
    >
      {props.children}
    </button>
  );
}

function LabeledInput(props: {
  label: string;
  value: string;
  onChange: (v: string) => void;
}) {
  return (
    <label className="flex flex-col text-xs text-gray-500">
      <span className="mb-1">{props.label}</span>
      <input
        value={props.value}
        onChange={(e) => props.onChange(e.target.value)}
        className="px-2 py-1 rounded bg-gray-950 border border-gray-700 text-gray-100 font-mono text-xs"
      />
    </label>
  );
}

function formatSecondsAgo(ms: number): string {
  const s = Math.max(0, Math.floor(ms / 1000));
  if (s < 60) return `${s}s ago`;
  if (s < 3600) return `${Math.floor(s / 60)}m ago`;
  return `${Math.floor(s / 3600)}h ago`;
}

function formatRelative(ms: number): string {
  const s = Math.floor(ms / 1000);
  if (s < 60) return `${s}s`;
  if (s < 3600) return `${Math.floor(s / 60)}m`;
  if (s < 86400) return `${Math.floor(s / 3600)}h`;
  return `${Math.floor(s / 86400)}d`;
}

function shortenVersion(v: string | null): string {
  if (!v) return '?';
  return v.length > 10 ? v.slice(0, 10) : v;
}
