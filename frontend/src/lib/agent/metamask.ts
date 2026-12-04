import type { TypedDataDomain, TypedDataField } from 'ethers';
type BrowserProvider = import('ethers').BrowserProvider;
import type { SignerAgent } from './agent';
import { stripEip712Domain } from './agent';

type Eip1193Provider = {
  request(args: { method: string; params?: unknown[] }): Promise<unknown>;
};

function getErrorCode(error: unknown): number | undefined {
  if (typeof error !== 'object' || error === null || !('code' in error)) return undefined;
  return typeof error.code === 'number' ? error.code : undefined;
}

export class MetaMaskAgent implements SignerAgent {
  kind = 'metamask' as const;
  private provider?: BrowserProvider;
  private readonly expectedChainId: number | null;

  constructor() {
    const env = import.meta.env;
    const cid = Number(env.VITE_CHAIN_ID || env.VITE_EXPECTED_CHAIN_ID || 0);
    this.expectedChainId = Number.isFinite(cid) && cid > 0 ? cid : null;
  }

  private getEthereum(): Eip1193Provider {
    const eth = (window as Window & { ethereum?: Eip1193Provider }).ethereum;
    if (!eth) throw new Error('MetaMask not found');
    return eth;
  }

  private async ensureProvider(): Promise<BrowserProvider> {
    if (!this.provider) {
      const { BrowserProvider } = await import('ethers');
      this.provider = new BrowserProvider(this.getEthereum());
    }
    return this.provider;
  }

  private invalidateProvider(): void {
    this.provider = undefined;
  }

  async getAddress(): Promise<`0x${string}`> {
    const p = await this.ensureProvider();
    const signer = await p.getSigner();
    return signer.address as `0x${string}`;
  }

  async getChainId(): Promise<number | undefined> {
    const p = await this.ensureProvider();
    const net = await p.getNetwork();
    return Number(net.chainId);
  }

  private async assertExpectedChain(): Promise<void> {
    if (!this.expectedChainId) return;
    const cid = await this.getChainId();
    if (cid !== this.expectedChainId) {
      throw new Error(`MetaMask: network ${cid} != expected ${this.expectedChainId}. Click 'Switch' and retry.`);
    }
  }

  async signTypedData(domain: TypedDataDomain, types: Record<string, TypedDataField[]>, message: Record<string, unknown>): Promise<string> {
    // If domain has chainId and differs from expected, do not assert here – caller handles switching
    const desired = domain.chainId ? Number(domain.chainId) : undefined;
    if (!desired || (this.expectedChainId && desired === this.expectedChainId)) {
      await this.assertExpectedChain();
    }
    const typesNoDomain = stripEip712Domain(types);

    const attempt = async (): Promise<string> => {
      const p = await this.ensureProvider();
      const signer = await p.getSigner();
      return await signer.signTypedData(
        domain,
        typesNoDomain,
        message as unknown as Parameters<typeof signer.signTypedData>[2]
      );
    };

    for (let i = 0; i < 3; i++) {
      try {
        return await attempt();
      } catch (e) {
        const code = getErrorCode(e);
        const message = e instanceof Error ? e.message : undefined;
        if (code === 4001) throw new Error('User rejected the request');
        if (code === 4100) throw new Error('Unauthorized: please connect MetaMask to this site');
        if (code === 4902) throw new Error('Unknown chain: please add/switch network in MetaMask');
        if (message && /CHAIN_ID_MISMATCH/i.test(message)) {
            this.invalidateProvider();
            await new Promise(r => setTimeout(r, 250 * (i + 1)));
            continue;
        }
        throw e;
      }
    }
    throw new Error('MetaMask: repeated attempts failed due to CHAIN_ID_MISMATCH — switch network and try again');
  }

  async switchChain(chainId: number): Promise<void> {
    const eth = this.getEthereum();
    const hex = '0x' + chainId.toString(16);
    try {
      await eth.request({ method: 'wallet_switchEthereumChain', params: [{ chainId: hex }] });
    } catch (e: unknown) {
      if (getErrorCode(e) !== 4902) throw e;
      const env = import.meta.env;
      const rpcUrl: string = env.VITE_CHAIN_RPC_URL || `${window.location.protocol}//${window.location.hostname}:8545`;
      const chainName: string = env.VITE_CHAIN_NAME || `Local Hardhat (${chainId})`;
      const explorer: string | undefined = env.VITE_CHAIN_BLOCK_EXPLORER_URL;
      const explorerValid = typeof explorer === 'string' && /^(https?:\/\/\S+)$/.test(explorer);
      const params: {
        chainId: string;
        chainName: string;
        rpcUrls: string[];
        nativeCurrency: { name: string; symbol: string; decimals: number };
        blockExplorerUrls?: string[];
      } = {
        chainId: hex,
        chainName,
        rpcUrls: [rpcUrl],
        nativeCurrency: { name: 'ETH', symbol: 'ETH', decimals: 18 },
        // add blockExplorerUrls only if URL is valid
      };
      if (explorerValid) params.blockExplorerUrls = [explorer];
      await eth.request({ method: 'wallet_addEthereumChain', params: [params] });
      await eth.request({ method: 'wallet_switchEthereumChain', params: [{ chainId: hex }] });
    }
    this.invalidateProvider();
    // Network verification after switch
    for (let i = 0; i < 5; i++) {
      const cid = await this.getChainId();
      if (cid === chainId) return;
      await new Promise(r => setTimeout(r, 150));
      this.invalidateProvider();
    }
    const finalCid = await this.getChainId();
    if (finalCid !== chainId) throw new Error(`MetaMask: failed to switch network (got ${finalCid}, expected ${chainId})`);
  }
}
