// Сторож выпуска с локального ключа (аудит №15, 11.12.2026).
//
// `send_launch_tx` подписывает ключом человека то, что агент передал в аргументе `launch`. Раньше подписывалось
// ЛЮБОЕ: адрес, данные, сумма и даже RPC брались из аргумента. Агент читает чужой текст (описания игр, страницы), и
// подсказка в таком тексте могла отправить этим тулом все деньги кошелька куда угодно. Теперь, как у сделок
// (`tradeContext`: «адреса только из реестра, не из аргументов»):
//   - EVM: получатель выпуска — деплоер площадки из реестра сетей платформы, разрешения — только `approve` валюты
//     пары реестра этому же деплоеру, RPC — из реестра;
//   - Solana: программа — `creator_hub` реестра, пул платформы, таблица адресов, конфиг DBC и уровень Raydium — из той
//     же записи реестра, RPC — из реестра.
// Реестр не ответил или адрес не из него — отказ, ничего не подписывается.
//
// Версию реестра у черновика знает сервер (игра запинена при создании), в ответе её нет, поэтому сверка идёт по всем
// версиям: чужой адрес не подходит ни к одной.

export const LAUNCH_NOT_PLATFORM = "LAUNCH_NOT_PLATFORM";
export const REGISTRY_UNAVAILABLE = "REGISTRY_UNAVAILABLE";

const DEFAULT_ENGINE_API = "https://api.idosgames.com/api";
/** Версий реестра единицы; потолок только чтобы сбой ответа не превратился в бесконечный опрос. */
const MAX_REGISTRY_VERSIONS = 64;
/** Столько первых версий может не быть (стенд), прежде чем реестр считается пустым. */
const MAX_LEADING_GAPS = 16;

export type FetchLike = (
  url: string,
) => Promise<{ ok: boolean; status?: number; json(): Promise<unknown> }>;

export interface GuardOptions {
  /** API движка с реестром сетей (по умолчанию боевой). */
  engineApi?: string;
  fetch?: FetchLike;
}

export type EvmCallJson = {
  to: string;
  data: string;
  value?: string | number | null;
};

export interface EvmLaunchLike {
  ChainID?: number;
  Approvals?: EvmCallJson[];
  Transaction?: EvmCallJson & { chainId?: number };
}

export interface SolanaLaunchLike {
  programId: string;
  platformPool?: string | null;
  addressLookupTable?: string | null;
  dbcConfig?: string | null;
  raydiumLevel?: string | null;
}

type Json = Record<string, unknown>;

const refuse = (why: string): never => {
  throw new Error(`${LAUNCH_NOT_PLATFORM}: ${why}`);
};

const isObject = (v: unknown): v is Json =>
  !!v && typeof v === "object" && !Array.isArray(v);

const text = (v: unknown): string => (typeof v === "string" ? v.trim() : "");

const lower = (v: unknown): string => text(v).toLowerCase();

const baseOf = (o?: GuardOptions) =>
  (o?.engineApi ?? DEFAULT_ENGINE_API).replace(/\/+$/, "");

const fetchOf = (o?: GuardOptions): FetchLike =>
  o?.fetch ?? ((url) => fetch(url) as ReturnType<FetchLike>);

/** Все версии одной записи реестра: с первой до той, что отвечает `null` (так реестр обозначает «версий больше нет»). */
async function registryVersions(
  urlOf: (version: number) => string,
  o?: GuardOptions,
): Promise<unknown[]> {
  const out: unknown[] = [];
  for (let v = 1; v <= MAX_REGISTRY_VERSIONS; v++) {
    const res = await fetchOf(o)(urlOf(v));
    if (!res.ok) throw new Error(`${REGISTRY_UNAVAILABLE}:${res.status ?? ""}`);
    const body = await res.json();
    if (body == null) {
      if (out.length > 0 || v >= MAX_LEADING_GAPS) break;
      continue;
    }
    out.push(body);
  }
  if (out.length === 0) throw new Error(`${REGISTRY_UNAVAILABLE}:empty`);
  return out;
}

/** Деплоеры площадок выпуска записи сети (стек «только V4»); у прежних стеков пусто. */
function deployersOf(cfg: Json): string[] {
  if (lower(cfg["venue"]) !== "v4core") return [];
  const venues = cfg["launchVenues"];
  if (isObject(venues) && Object.keys(venues).length > 0)
    return Object.values(venues)
      .map((v) => (isObject(v) ? lower(v["deployerContractAddress"]) : ""))
      .filter(Boolean);
  const flat = lower(cfg["funDeployerContractAddress"]);
  return flat ? [flat] : [];
}

const quoteTokensOf = (cfg: Json): string[] =>
  (Array.isArray(cfg["quoteTokens"]) ? cfg["quoteTokens"] : [])
    .map((q) => (isObject(q) ? lower(q["address"]) : ""))
    .filter(Boolean);

const HEX_DATA = /^0x([0-9a-fA-F]{2})*$/;
const EVM_ADDRESS = /^0x[0-9a-fA-F]{40}$/;
/** `approve(address spender, uint256 amount)`: селектор и два слова. */
const APPROVE = /^0x095ea7b3([0-9a-fA-F]{64})([0-9a-fA-F]{64})$/;

const valueOf = (v: string | number | null | undefined): bigint => {
  try {
    return BigInt(v == null || v === "" ? 0 : v);
  } catch {
    return refuse("a call has a malformed value");
  }
};

export interface EvmLaunchPlan {
  chainId: number;
  /** RPC сети из реестра: RPC из аргумента не используется. */
  rpcUrl: string;
  /** Разрешения, затем выпуск: в том порядке, в котором их слать. */
  calls: { to: string; data: string; value: bigint }[];
}

/**
 * Ответ `build_token_launch_tx` (EVM) → вызовы, которые можно подписывать: выпуск идёт деплоеру площадки из реестра,
 * разрешения — `approve` валюты пары реестра этому деплоеру. Иначе отказ {@link LAUNCH_NOT_PLATFORM}.
 */
export async function guardEvmLaunch(
  a: EvmLaunchLike,
  o?: GuardOptions,
): Promise<EvmLaunchPlan> {
  const tx = a.Transaction;
  if (!tx) return refuse("the launch has no Transaction");
  const chainId = Number(tx.chainId ?? a.ChainID);
  if (!Number.isInteger(chainId) || chainId <= 0)
    return refuse("the launch names no chain");
  const to = lower(tx.to);
  if (!EVM_ADDRESS.test(to) || !HEX_DATA.test(text(tx.data)))
    return refuse("the launch transaction is malformed");

  const base = baseOf(o);
  const versions = await registryVersions(
    (v) => `${base}/StaticData/EvmChainConfigs/${v}`,
    o,
  );
  // Записи сети с этим деплоером, свежая первой: RPC из неё. Валюты пары — из всех таких записей: игра запинена
  // к версии своего черновика, а её здесь не знаем.
  const chains: Json[] = [];
  for (const body of [...versions].reverse()) {
    const cfg = isObject(body) ? body[String(chainId)] : null;
    if (isObject(cfg) && deployersOf(cfg).includes(to)) chains.push(cfg);
  }
  if (chains.length === 0)
    return refuse(
      `${tx.to} is not a launch contract of the platform on chain ${chainId}`,
    );
  const rpcUrl = text(chains[0]!["openRpcUrl"]);
  if (!rpcUrl) return refuse(`chain ${chainId} has no RPC in the registry`);

  const quotes = chains.flatMap(quoteTokensOf);
  const calls: EvmLaunchPlan["calls"] = [];
  for (const c of a.Approvals ?? []) {
    const token = lower(c?.to);
    const m = APPROVE.exec(text(c?.data));
    if (!quotes.includes(token))
      return refuse(`${c?.to} is not a pair currency of chain ${chainId}`);
    if (!m) return refuse("an approval is not an ERC-20 approve call");
    if (`0x${m[1]!.slice(24)}`.toLowerCase() !== to)
      return refuse("an approval is not for the launch contract");
    if (valueOf(c.value) !== 0n) return refuse("an approval carries coin");
    calls.push({ to: token, data: text(c.data), value: 0n });
  }
  calls.push({ to, data: text(tx.data), value: valueOf(tx.value) });
  return { chainId, rpcUrl, calls };
}

export interface SolanaLaunchPlan {
  chainId: number;
  /** RPC кластера из реестра: RPC из аргумента не используется. */
  rpcUrl: string;
}

const SOLANA_CLUSTERS = [0, 103];

/** Чем данные выпуска расходятся с записью реестра (`null`: всё из неё). */
function solanaMismatch(body: Json, p: SolanaLaunchLike): string | null {
  const pool = text(p.platformPool);
  if (pool && pool !== text(body["platformPoolContractAddress"]))
    return `${pool} is not the platform pool of this cluster`;
  const raydium = isObject(body["raydium"]) ? body["raydium"] : {};
  const table = text(p.addressLookupTable);
  if (
    table &&
    table !== text(body["addressLookupTable"]) &&
    table !== text(body["pumpAddressLookupTable"]) &&
    table !== text(raydium["addressLookupTable"])
  )
    return `${table} is not an address table of the platform`;
  const level = text(p.raydiumLevel);
  if (level) {
    const levels = (Array.isArray(raydium["levels"]) ? raydium["levels"] : [])
      .map((l) => (isObject(l) ? text(l["level"]) : ""))
      .filter(Boolean);
    if (!levels.includes(level))
      return `${level} is not a Raydium level of the platform`;
  }
  const config = text(p.dbcConfig);
  if (config) {
    const tiers = (Array.isArray(body["poolTiers"]) ? body["poolTiers"] : [])
      .map((t) => (isObject(t) ? text(t["poolConfiguration"]) : ""))
      .concat(text(body["poolConfiguration"]))
      .filter(Boolean);
    if (!tiers.includes(config))
      return `${config} is not a pool config of the platform`;
  }
  return text(body["openRpcUrl"])
    ? null
    : "the cluster has no RPC in the registry";
}

/**
 * `SolanaLaunch` из ответа `build_token_launch_tx` → можно собирать и подписывать: программа, пул платформы, таблица
 * адресов, конфиг DBC и уровень Raydium принадлежат ОДНОЙ записи реестра (кластер + версия). Иначе отказ {@link LAUNCH_NOT_PLATFORM}.
 *
 * ⚠ Программа `creator_hub` у mainnet и devnet одна: кластер называет `ChainID` ответа. Без него кластер находится
 * по остальным адресам; подошли оба — отказ, а не догадка (иначе выпуск devnet ушёл бы в mainnet).
 */
export async function guardSolanaLaunch(
  p: SolanaLaunchLike,
  chainId: number | null | undefined,
  o?: GuardOptions,
): Promise<SolanaLaunchPlan> {
  const program = text(p?.programId);
  if (!program) return refuse("the launch names no program");
  const clusters =
    chainId === undefined || chainId === null
      ? SOLANA_CLUSTERS
      : SOLANA_CLUSTERS.filter((c) => c === Number(chainId));
  if (clusters.length === 0)
    return refuse(`Solana cluster ${chainId} is unknown`);

  const base = baseOf(o);
  const found: SolanaLaunchPlan[] = [];
  let why: string | null = null;
  for (const cluster of clusters) {
    const versions = await registryVersions(
      (v) =>
        `${base}/StaticData/SolanaConfig/${v}${cluster === 0 ? "" : `?chainId=${cluster}`}`,
      o,
    );
    // Свежая версия первой: игра запинена к версии своего черновика, её здесь не знаем.
    for (const body of [...versions].reverse()) {
      if (!isObject(body) || text(body["creatorHubProgramAddress"]) !== program)
        continue;
      const mismatch = solanaMismatch(body, p);
      if (mismatch) {
        why ??= mismatch;
        continue;
      }
      found.push({ chainId: cluster, rpcUrl: text(body["openRpcUrl"]) });
      break;
    }
  }
  if (found.length > 1)
    return refuse(
      "the launch names no cluster: pass the whole answer of build_token_launch_tx (with ChainID)",
    );
  return (
    found[0] ??
    refuse(why ?? `${program} is not the launch program of the platform`)
  );
}
