import { describe, expect, it, vi } from "vitest";
import { address, type TransactionSigner } from "@solana/kit";
import {
  type CohortAccount,
  MockChain,
  SolanaChain,
  type SolanaChainDeps,
} from "../chain";
import { computeCohortEconomics } from "../economics";
import { createPagePledgeStore } from "../store/use-pagepledge-store";

function makeFakeSigner(addr: string): TransactionSigner {
  return {
    address: address(addr),
    signTransactions: vi.fn(async (txs) => txs),
  } as unknown as TransactionSigner;
}

function makeStubSolanaChain(overrides?: Partial<SolanaChainDeps>) {
  const send = vi.fn(
    async () => "5fakeDevnetSig111111111111111111111111111111111111"
  );
  const getProgramAccounts = vi.fn(() => ({
    send: async () => [],
  }));
  const getBalance = vi.fn(() => ({
    send: async () => ({ value: 2_500_000_000n }),
  }));
  const chain = new SolanaChain({
    rpc: {
      getProgramAccounts,
      getBalance,
    },
    send,
    now: () => 1_700_000_000,
    ...overrides,
  });
  return { chain, send, getProgramAccounts, getBalance };
}

describe("Dual-Mode PagePledge Store (Mock Sandbox vs Devnet Live)", () => {
  it("switches seamlessly between Mock Sandbox and Devnet Live, syncing activePersona and refreshing Devnet state", async () => {
    const mockChain = new MockChain({
      seedDemoCohort: true,
      initialNow: 1_700_000_000,
    });
    const { chain: solanaChain, getProgramAccounts } = makeStubSolanaChain();
    const store = createPagePledgeStore({
      mockChain,
      solanaChain,
      initialMode: "mock",
    });

    expect(store.getState().chainMode).toBe("mock");
    expect(store.getState().chain.mode).toBe("mock");
    expect(store.getState().activePersona).toBe("alice");
    expect(store.getState().cohorts.length).toBeGreaterThan(0);

    // Switch persona in mock mode
    store.getState().setActivePersona("bob");
    expect(store.getState().activePersona).toBe("bob");

    // Switch to Devnet Live without a connected wallet
    await store.getState().setChainMode("devnet");
    expect(store.getState().chainMode).toBe("devnet");
    expect(store.getState().chain.mode).toBe("devnet");
    expect(store.getState().activePersona).toBe("");
    expect(getProgramAccounts).toHaveBeenCalled();

    // Switch back to Mock Sandbox -> restores previous mock persona
    await store.getState().setChainMode("mock");
    expect(store.getState().chainMode).toBe("mock");
    expect(store.getState().chain.mode).toBe("mock");
    expect(store.getState().activePersona).toBe("bob");
  });

  it("bridges connected wallet signer to SolanaChain and runs unified Keeper sweep through ChainClient in Devnet mode", async () => {
    const walletAddr = "7xKXtg2CW87d97TXJSDpbD5jBkheTqA83TZRuJosgAsU";
    const participantAddr = "9xQeWvG816bUx9EPjHmaT23yvVM2ZWbrrpZb9PusVFin";
    const mockChain = new MockChain({
      seedDemoCohort: true,
      initialNow: 1_700_000_000,
    });
    const { chain: solanaChain } = makeStubSolanaChain();

    // Stub getCohorts / getCohort / settleUser / finalize on solanaChain to verify Keeper caller routing
    const cohort: CohortAccount = {
      id: "devnet-fast-cohort",
      title: "Devnet Fast Cohort",
      description: "",
      creator: walletAddr,
      epoch: 1_699_990_000,
      status: "Active",
      stake: 100_000_000n,
      milestoneCount: 2,
      maxParticipants: 5,
      deadlines: [1_699_990_120, 1_699_990_240],
      gracePeriodSeconds: 60,
      contentHash: "0".repeat(64),
      oraclePubkeyHex: "0".repeat(64),
      clusterId: "devnet",
      programId: solanaChain.programAddress,
      lastOracleTs: 0,
      participants: {
        [participantAddr]: {
          user: participantAddr,
          joinedAt: 1_699_990_000,
          stake: 100_000_000n,
          completedBitmap: 0,
          milestones: [],
          settled: false,
          claimed: false,
        },
      },
      vaultBalance: 100_000_000n,
      totalDeposits: 100_000_000n,
      totalBountiesPaid: 0n,
    };

    vi.spyOn(solanaChain, "getCohorts").mockImplementation(() => [cohort]);
    vi.spyOn(solanaChain, "getCohort").mockImplementation((id) =>
      id === cohort.id ? cohort : undefined
    );
    const settleSpy = vi
      .spyOn(solanaChain, "settleUser")
      .mockImplementation(async (caller, cohortId, targetUser) => {
        cohort.participants[targetUser].settled = true;
        return {
          tx: {
            signature: "5settleSig11111111111111111111111111111111111",
            timestamp: 1_700_000_000,
            instruction: "settle_user",
            caller,
            cohortId,
            status: "SUCCESS",
            summary: "Settled",
            details: {},
          },
          data: { missedCount: 2, forfeit: 100_000_000n, bounty: 1_000_000n },
        };
      });
    const finalizeSpy = vi
      .spyOn(solanaChain, "finalize")
      .mockImplementation(async (caller, cohortId) => {
        cohort.status = "Finalized";
        return {
          tx: {
            signature: "5finalizeSig111111111111111111111111111111111",
            timestamp: 1_700_000_000,
            instruction: "finalize",
            caller,
            cohortId,
            status: "SUCCESS",
            summary: "Finalized",
            details: {},
          },
          data: computeCohortEconomics({
            milestoneCount: 2,
            participants: [
              {
                user: participantAddr,
                stake: 100_000_000n,
                missedCount: 2,
                eligible: false,
              },
            ],
          }),
        };
      });

    const store = createPagePledgeStore({
      mockChain,
      solanaChain,
      initialMode: "devnet",
    });

    // Without a wallet connected, Keeper sweep skips cleanly instead of throwing
    const actionsWithoutWallet = await store.getState().runKeeperSweepOnce();
    expect(actionsWithoutWallet).toBe(0);
    expect(store.getState().keeperLogs[0]?.action).toBe("SKIP");
    expect(settleSpy).not.toHaveBeenCalled();

    // Connect wallet signer -> registers on SolanaChain and sets activePersona
    const signer = makeFakeSigner(walletAddr);
    await store.getState().connectWalletSigner(signer);
    expect(store.getState().connectedWalletAddress).toBe(walletAddr);
    expect(store.getState().activePersona).toBe(walletAddr);
    expect(store.getState().personas[0]?.pubkey).toBe(walletAddr);
    expect(store.getState().personas[0]?.lamportsBalance).toBe(2_500_000_000n);

    // Run Keeper sweep -> uses connected wallet address as caller for settleUser & finalize
    const actionsWithWallet = await store.getState().runKeeperSweepOnce();
    expect(actionsWithWallet).toBe(2);
    expect(settleSpy).toHaveBeenCalledWith(
      walletAddr,
      cohort.id,
      participantAddr
    );
    expect(finalizeSpy).toHaveBeenCalledWith(walletAddr, cohort.id);

    // Disconnect wallet -> clears connectedWalletAddress & activePersona
    await store.getState().connectWalletSigner(undefined);
    expect(store.getState().connectedWalletAddress).toBeNull();
    expect(store.getState().activePersona).toBe("");
  });
});
