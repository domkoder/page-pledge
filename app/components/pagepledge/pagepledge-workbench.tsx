"use client";

import { useEffect } from "react";
import { toast } from "sonner";
import {
  BookOpenCheck,
  Bot,
  FlaskConical,
  LayoutDashboard,
  PlusSquare,
  Radio,
  RefreshCw,
  Scale,
  ShieldAlert,
  Wallet,
} from "lucide-react";
import { ellipsify } from "@/app/lib/explorer";
import { useWallet } from "@/app/lib/wallet/context";
import { formatSol } from "@/lib/economics";
import {
  ScreenTab,
  usePagePledgeStore,
} from "@/lib/store/use-pagepledge-store";
import { DemoControlDrawer } from "./demo-control-drawer";
import { CohortDetailAndSettleScreen } from "./screens/cohort-detail-screen";
import { HomeCreateAndCohortsScreen } from "./screens/home-create-screen";
import { KeeperAndSecurityScreen } from "./screens/keeper-and-security-screen";
import { ParticipantExaminerScreen } from "./screens/participant-screen";
import { SimulatedTxBanner } from "./tx-banner";

const NAV_TABS: {
  id: ScreenTab;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}[] = [
  { id: "home", label: "1. Create & Cohorts", icon: PlusSquare },
  {
    id: "detail",
    label: "2. Cohort Detail & Money Flow",
    icon: LayoutDashboard,
  },
  {
    id: "participant",
    label: "3. Participant Quiz & Oracle",
    icon: BookOpenCheck,
  },
  { id: "settle", label: "4. Settle / Finalize / Claim", icon: Scale },
  { id: "keeper", label: "5. Keeper Bot", icon: Bot },
  { id: "security", label: "6. Security Demo (9 Exploits)", icon: ShieldAlert },
];

export function PagePledgeWorkbench() {
  const { signer } = useWallet();
  const {
    chainMode,
    connectedWalletAddress,
    isRefreshingChain,
    chainSyncError,
    activeScreen,
    activePersona,
    personas,
    cohorts,
    selectedCohortId,
    lastTx,
    keeperBotEnabled,
    setChainMode,
    connectWalletSigner,
    refreshDevnet,
    setActiveScreen,
    setSelectedCohortId,
    clearLastTx,
    runKeeperSweepOnce,
    syncFromChain,
  } = usePagePledgeStore();

  // Hydrate client state on mount (reads persisted localStorage state in mock mode or refreshes devnet)
  useEffect(() => {
    syncFromChain();
    if (chainMode === "devnet") {
      void refreshDevnet();
    }
  }, [syncFromChain, chainMode, refreshDevnet]);

  // Bridge connected Wallet Standard TransactionSigner into SolanaChain
  useEffect(() => {
    void connectWalletSigner(signer);
  }, [signer, connectWalletSigner]);

  // Keeper bot background sweep interval when toggled ON (works in both Mock & Devnet modes)
  useEffect(() => {
    if (!keeperBotEnabled) return;
    const timer = setInterval(() => {
      void runKeeperSweepOnce();
    }, 3000);
    return () => clearInterval(timer);
  }, [keeperBotEnabled, runKeeperSweepOnce]);

  const currentPersonaObj = personas.find(
    (p) => p.id === activePersona || p.pubkey === activePersona
  );

  const handleModeSwitch = async (mode: "mock" | "devnet") => {
    if (mode === chainMode) return;
    await setChainMode(mode);
    toast.info(
      mode === "devnet"
        ? "Switched to Devnet Live (SolanaChain)"
        : "Switched to Mock Sandbox (MockChain)"
    );
  };

  return (
    <div className="space-y-5">
      {/* Workbench Subheader: Dual-Mode Toggle + Active Cohort Selector + Actor Pill + Navigation Tabs */}
      <div className="rounded-2xl border border-neutral-200 bg-white/95 p-4 shadow-sm dark:border-neutral-800 dark:bg-neutral-900/95">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-3 border-b border-neutral-100 pb-3 dark:border-neutral-800">
          <div className="flex flex-wrap items-center gap-2.5">
            {/* Explicit Dual-Mode Toggle: Mock Sandbox vs Devnet Live */}
            <div
              role="group"
              aria-label="Chain execution mode"
              className="inline-flex rounded-xl border border-neutral-200 bg-neutral-100 p-0.5 dark:border-neutral-700 dark:bg-neutral-800"
            >
              <button
                type="button"
                aria-pressed={chainMode === "mock"}
                onClick={() => void handleModeSwitch("mock")}
                className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-xs font-bold transition ${
                  chainMode === "mock"
                    ? "bg-indigo-600 text-white shadow-sm"
                    : "text-neutral-600 hover:text-neutral-900 dark:text-neutral-300 dark:hover:text-white"
                }`}
              >
                <FlaskConical className="h-3.5 w-3.5" />
                Mock Sandbox
              </button>
              <button
                type="button"
                aria-pressed={chainMode === "devnet"}
                onClick={() => void handleModeSwitch("devnet")}
                className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-xs font-bold transition ${
                  chainMode === "devnet"
                    ? "bg-emerald-600 text-white shadow-sm"
                    : "text-neutral-600 hover:text-neutral-900 dark:text-neutral-300 dark:hover:text-white"
                }`}
              >
                <Radio className="h-3.5 w-3.5" />
                Devnet Live
              </button>
            </div>

            {chainMode === "devnet" && (
              <button
                type="button"
                disabled={isRefreshingChain}
                onClick={() => void refreshDevnet()}
                className="inline-flex items-center gap-1 rounded-lg border border-neutral-300 bg-white px-2.5 py-1 text-xs font-semibold text-neutral-700 hover:bg-neutral-50 disabled:opacity-50 dark:border-neutral-700 dark:bg-neutral-800 dark:text-neutral-200"
              >
                <RefreshCw
                  className={`h-3 w-3 ${isRefreshingChain ? "animate-spin" : ""}`}
                />
                {isRefreshingChain ? "Syncing..." : "Refresh Devnet"}
              </button>
            )}

            <div className="flex items-center gap-1.5 text-xs">
              <label
                htmlFor="cohort-select"
                className="font-semibold text-neutral-500"
              >
                Active Cohort:
              </label>
              <select
                id="cohort-select"
                value={selectedCohortId}
                onChange={(e) => setSelectedCohortId(e.target.value)}
                disabled={cohorts.length === 0}
                className="rounded-lg border border-neutral-300 bg-neutral-50 px-2.5 py-1 font-semibold disabled:opacity-60 dark:border-neutral-700 dark:bg-neutral-800"
              >
                {cohorts.length === 0 ? (
                  <option value="">
                    {chainMode === "devnet"
                      ? "No Devnet cohorts found — create one!"
                      : "No cohorts"}
                  </option>
                ) : (
                  cohorts.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.title} ({c.status} • {formatSol(c.stake)})
                    </option>
                  ))
                )}
              </select>
            </div>
          </div>

          {chainMode === "mock" && currentPersonaObj && (
            <div className="flex items-center gap-2 rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-3 py-1 text-xs">
              <span className="text-neutral-600 dark:text-neutral-300">
                Acting as{" "}
                <strong className="capitalize">{currentPersonaObj.id}</strong>:
              </span>
              <span className="font-mono font-bold text-emerald-700 dark:text-emerald-300">
                {formatSol(currentPersonaObj.lamportsBalance)}
              </span>
            </div>
          )}

          {chainMode === "devnet" &&
            (connectedWalletAddress ? (
              <div className="flex items-center gap-2 rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-3 py-1 text-xs">
                <Wallet className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
                <span className="font-mono font-semibold text-neutral-700 dark:text-neutral-200">
                  {ellipsify(connectedWalletAddress)}
                </span>
                <span className="font-mono font-bold text-emerald-700 dark:text-emerald-300">
                  {formatSol(currentPersonaObj?.lamportsBalance ?? 0n)}
                </span>
              </div>
            ) : (
              <div className="flex items-center gap-1.5 rounded-xl border border-amber-500/40 bg-amber-500/10 px-3 py-1 text-xs font-semibold text-amber-800 dark:text-amber-300">
                <Wallet className="h-3.5 w-3.5" />
                Connect Wallet (top right) to transact on Devnet
              </div>
            ))}
        </div>

        {chainMode === "devnet" && chainSyncError && (
          <div className="mb-3 rounded-lg border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-xs text-rose-700 dark:text-rose-300">
            Devnet RPC sync warning: {chainSyncError}
          </div>
        )}

        {/* Screen Navigation Tabs */}
        <nav className="flex flex-wrap gap-1.5" aria-label="PagePledge Screens">
          {NAV_TABS.map((tab) => {
            const Icon = tab.icon;
            const isActive =
              activeScreen === tab.id ||
              (activeScreen === "cohorts" && tab.id === "home");
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveScreen(tab.id)}
                className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-bold transition ${
                  isActive
                    ? "bg-neutral-900 text-white shadow-sm dark:bg-white dark:text-neutral-950"
                    : "bg-neutral-100 text-neutral-700 hover:bg-neutral-200 dark:bg-neutral-800/80 dark:text-neutral-300 dark:hover:bg-neutral-800"
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                {tab.label}
              </button>
            );
          })}
        </nav>
      </div>

      {/* Latest Transaction Banner */}
      <SimulatedTxBanner tx={lastTx} mode={chainMode} onDismiss={clearLastTx} />

      {/* Main Split Layout: Screen Viewport + Always-Visible Demo Control Drawer */}
      <div className="flex flex-col gap-6 lg:flex-row lg:items-start">
        <div className="min-w-0 flex-1">
          {(activeScreen === "home" || activeScreen === "cohorts") && (
            <HomeCreateAndCohortsScreen />
          )}
          {(activeScreen === "detail" || activeScreen === "settle") && (
            <CohortDetailAndSettleScreen />
          )}
          {activeScreen === "participant" && <ParticipantExaminerScreen />}
          {(activeScreen === "keeper" || activeScreen === "security") && (
            <KeeperAndSecurityScreen />
          )}
        </div>

        <DemoControlDrawer />
      </div>
    </div>
  );
}
