'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import {
  ArrowDownLeft,
  ArrowUpRight,
  Copy,
  Check,
  ExternalLink,
  Hash,
} from 'lucide-react';
import { useTelegramSession } from './TelegramProvider';
import { apiRequest, openExternalUrl } from '@/lib/api-client';
import {
  formatRelativeDate,
  formatUsdt,
  roundUsdt,
  shortAddress,
  type AppConfigPublic,
  type DepositRecord,
  type TransactionRecord,
  type UserRecord,
  type WithdrawalRecord,
} from '@/lib/types';
import { StatusText } from './TaskMeta';
import { BrandMark } from './BrandMark';

type ActionTab = 'deposit' | 'verify' | 'withdraw';
type HistoryTab = 'ledger' | 'deposits' | 'withdrawals';

export function WalletView() {
  const searchParams = useSearchParams();
  const { user, config: sessionConfig, updateUser, notify } = useTelegramSession();

  const initialAction = useMemo<ActionTab>(() => {
    const t = searchParams.get('tab');
    if (t === 'withdraw' || t === 'verify') return t;
    return 'deposit';
  }, [searchParams]);

  const [actionTab, setActionTab] = useState<ActionTab>(initialAction);
  const [historyTab, setHistoryTab] = useState<HistoryTab>('ledger');
  const [transactions, setTransactions] = useState<TransactionRecord[]>([]);
  const [deposits, setDeposits] = useState<DepositRecord[]>([]);
  const [withdrawals, setWithdrawals] = useState<WithdrawalRecord[]>([]);
  const [config, setConfig] = useState<AppConfigPublic | null>(sessionConfig);
  const [loading, setLoading] = useState(true);

  // Deposit state
  const [depositAmount, setDepositAmount] = useState('10');
  const [creatingDeposit, setCreatingDeposit] = useState(false);
  const [activeInvoice, setActiveInvoice] = useState<DepositRecord | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  // Direct TX verification state
  const [txHash, setTxHash] = useState('');
  const [txAmount, setTxAmount] = useState('10');
  const [verifyingTx, setVerifyingTx] = useState(false);

  // Withdraw state
  const [withdrawAmount, setWithdrawAmount] = useState('10');
  const [bep20Address, setBep20Address] = useState('');
  const [withdrawing, setWithdrawing] = useState(false);

  useEffect(() => {
    const t = searchParams.get('tab');
    if (t === 'deposit' || t === 'withdraw' || t === 'verify') setActionTab(t);
  }, [searchParams]);

  const loadWallet = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiRequest<{
        user: UserRecord;
        transactions: TransactionRecord[];
        deposits: DepositRecord[];
        withdrawals: WithdrawalRecord[];
        config: AppConfigPublic;
      }>('/api/wallet');
      updateUser(res.user);
      setTransactions(res.transactions);
      setDeposits(res.deposits);
      setWithdrawals(res.withdrawals);
      setConfig(res.config);
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Unable to load wallet.', 'error');
    } finally {
      setLoading(false);
    }
  }, [notify, updateUser]);

  useEffect(() => {
    void loadWallet();
  }, [loadWallet]);

  async function copyText(text: string, key: string) {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      notify('Copied to clipboard.', 'success');
      window.setTimeout(() => setCopiedKey(null), 1800);
    } catch {
      notify('Could not copy automatically.', 'error');
    }
  }

  async function handleDepositCreate(e: React.FormEvent) {
    e.preventDefault();
    const amount = Number(depositAmount);
    if (!Number.isFinite(amount) || amount <= 0) {
      notify('Enter a valid USDT amount.', 'error');
      return;
    }
    setCreatingDeposit(true);
    try {
      const res = await apiRequest<{
        deposit: DepositRecord;
        mode: string;
        message?: string;
      }>('/api/wallet/deposit/bep20', {
        method: 'POST',
        body: JSON.stringify({ amount_usdt: amount }),
      });
      setActiveInvoice(res.deposit);
      if (res.deposit.checkout_url) {
        openExternalUrl(res.deposit.checkout_url);
      }
      notify(
        res.message || 'BEP20 deposit invoice ready.',
        'success'
      );
      await loadWallet();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Unable to start BEP20 deposit.', 'error');
    } finally {
      setCreatingDeposit(false);
    }
  }

  async function handleVerifyTx(e: React.FormEvent) {
    e.preventDefault();
    setVerifyingTx(true);
    try {
      await apiRequest<{ deposit: DepositRecord }>('/api/wallet/deposit/verify-tx', {
        method: 'POST',
        body: JSON.stringify({
          tx_hash: txHash.trim(),
          amount_usdt: Number(txAmount),
        }),
      });
      notify('Transaction hash submitted for confirmation.', 'success');
      setTxHash('');
      await loadWallet();
      setHistoryTab('deposits');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Could not verify transaction hash.', 'error');
    } finally {
      setVerifyingTx(false);
    }
  }

  async function handleWithdraw(e: React.FormEvent) {
    e.preventDefault();
    setWithdrawing(true);
    try {
      const res = await apiRequest<{ withdrawal: WithdrawalRecord; user?: UserRecord }>(
        '/api/wallet/withdraw',
        {
          method: 'POST',
          body: JSON.stringify({
            amount_usdt: Number(withdrawAmount),
            bep20_address: bep20Address.trim(),
          }),
        }
      );
      if (res.user) updateUser(res.user);
      notify('Withdrawal request submitted.', 'success');
      setBep20Address('');
      await loadWallet();
      setHistoryTab('withdrawals');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Unable to request withdrawal.', 'error');
    } finally {
      setWithdrawing(false);
    }
  }

  const feePercent = config?.withdraw_fee_percent ?? 2;
  const parsedWithdraw = Math.max(0, Number(withdrawAmount) || 0);
  const withdrawFee = roundUsdt((parsedWithdraw * feePercent) / 100);
  const withdrawNet = Math.max(0, roundUsdt(parsedWithdraw - withdrawFee));
  const depositAddress = activeInvoice?.deposit_address || config?.bep20_deposit_address || '';

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight text-slate-50">Wallet</h1>
        <p className="text-sm text-slate-400 mt-0.5">
          Manage your USDT balance, BEP20 deposits, and withdrawals.
        </p>
      </div>

      {/* Top Wallet Balance & Summary Row */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className="rounded-2xl border border-[#24314a] bg-[#0e131f] p-5">
          <p className="text-xs text-slate-400">Available balance</p>
          <p className="font-mono tabular-nums text-3xl font-semibold text-white mt-1.5">
            {formatUsdt(user?.wallet_balance ?? 0)}{' '}
            <span className="text-sm font-medium text-cyan-400">USDT</span>
          </p>
        </div>
        <div className="rounded-2xl border border-[#1d273b] bg-[#0e131f] p-5">
          <p className="text-xs text-slate-400">Total earned</p>
          <p className="font-mono tabular-nums text-3xl font-semibold text-emerald-400 mt-1.5">
            {formatUsdt(user?.total_earned ?? 0)}{' '}
            <span className="text-sm font-medium text-slate-400">USDT</span>
          </p>
        </div>
        <div className="rounded-2xl border border-[#1d273b] bg-[#0e131f] p-5">
          <p className="text-xs text-slate-400">Total spent</p>
          <p className="font-mono tabular-nums text-3xl font-semibold text-slate-100 mt-1.5">
            {formatUsdt(user?.total_spent ?? 0)}{' '}
            <span className="text-sm font-medium text-slate-400">USDT</span>
          </p>
        </div>
      </div>

      {/* Main Split: Action Panel + History Ledger */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Action Panel */}
        <section className="lg:col-span-5 rounded-2xl border border-[#1d273b] bg-[#0e131f] p-5 sm:p-6 space-y-5">
          <div className="grid grid-cols-3 gap-1 p-1 rounded-xl bg-[#090d16] border border-[#1d273b]">
            {(
              [
                { id: 'deposit', label: 'Deposit' },
                { id: 'verify', label: 'Verify TX' },
                { id: 'withdraw', label: 'Withdraw' },
              ] as const
            ).map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => setActionTab(item.id)}
                className={`min-h-[40px] rounded-lg text-xs font-medium whitespace-nowrap transition-colors ${
                  actionTab === item.id
                    ? 'bg-indigo-500 text-white'
                    : 'text-slate-400 hover:text-slate-100'
                }`}
              >
                {item.label}
              </button>
            ))}
          </div>

          {/* DEPOSIT VIA BEP20 (TakaPay) */}
          {actionTab === 'deposit' && (
            <form onSubmit={handleDepositCreate} className="space-y-4">
              <div className="flex items-center justify-between gap-3 pb-3 border-b border-[#1a2335]">
                <BrandMark size="sm" />
                <span className="text-[11px] font-medium text-cyan-300 whitespace-nowrap">
                  BEP20 Checkout
                </span>
              </div>

              <div className="space-y-1">
                <h2 className="text-base font-semibold text-slate-100">Deposit via BEP20</h2>
                <p className="text-xs text-slate-400">
                  Minimum {formatUsdt(config?.min_deposit_usdt ?? 5)} USDT on BNB Smart Chain (BEP20).
                </p>
              </div>

              <label className="block space-y-1.5">
                <span className="text-xs font-medium text-slate-300">Amount (USDT)</span>
                <input
                  required
                  type="number"
                  min={config?.min_deposit_usdt ?? 1}
                  step="0.01"
                  value={depositAmount}
                  onChange={(e) => setDepositAmount(e.target.value)}
                  className="w-full min-h-[48px] px-4 rounded-xl bg-[#090d16] border border-[#233049] font-mono tabular-nums text-lg text-slate-50 focus:outline-none focus:border-cyan-400"
                />
              </label>

              <div className="grid grid-cols-4 gap-2">
                {['10', '25', '50', '100'].map((amt) => (
                  <button
                    key={amt}
                    type="button"
                    onClick={() => setDepositAmount(amt)}
                    className={`min-h-[38px] rounded-lg font-mono tabular-nums text-xs border transition-colors ${
                      depositAmount === amt
                        ? 'bg-[#172036] border-cyan-400/70 text-cyan-300'
                        : 'bg-[#090d16] border-[#1d273b] text-slate-300 hover:border-[#2c3b59]'
                    }`}
                  >
                    ${amt}
                  </button>
                ))}
              </div>

              <button
                type="submit"
                disabled={creatingDeposit}
                className="w-full min-h-[48px] rounded-xl bg-emerald-500 hover:bg-emerald-400 text-[#052016] text-sm font-semibold active:scale-[0.98] transition-all inline-flex items-center justify-center gap-2 disabled:opacity-50"
              >
                <ArrowDownLeft className="w-4 h-4" />
                <span>{creatingDeposit ? 'Preparing checkout…' : 'Deposit via BEP20'}</span>
              </button>

              {activeInvoice && (
                <div className="p-4 rounded-xl bg-[#090d16] border border-[#26344f] space-y-3">
                  <div className="flex items-center justify-between gap-2 pb-2 border-b border-[#1a2335]">
                    <BrandMark size="sm" />
                    <span className="font-mono tabular-nums text-xs font-semibold text-emerald-400">
                      {formatUsdt(activeInvoice.amount_usdt)} USDT
                    </span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-medium text-cyan-300">Invoice created</span>
                    <span className="text-[11px] text-slate-400">USDT (BEP20)</span>
                  </div>

                  {activeInvoice.checkout_url && (
                    <button
                      type="button"
                      onClick={() => openExternalUrl(activeInvoice.checkout_url!)}
                      className="w-full min-h-[42px] rounded-lg bg-indigo-500 hover:bg-indigo-400 text-white text-xs font-medium inline-flex items-center justify-center gap-2 transition-colors"
                    >
                      <span>Open BEP20 Checkout</span>
                      <ExternalLink className="w-3.5 h-3.5" />
                    </button>
                  )}

                  {depositAddress && (
                    <div className="space-y-1.5">
                      <p className="text-[11px] text-slate-400">BEP20 deposit address</p>
                      <div className="flex items-center gap-2">
                        <code className="flex-1 min-w-0 truncate font-mono text-xs text-slate-200 bg-[#0e131f] px-3 py-2 rounded-lg border border-[#1d273b]">
                          {depositAddress}
                        </code>
                        <button
                          type="button"
                          onClick={() => void copyText(depositAddress, 'addr')}
                          className="min-h-[38px] min-w-[38px] rounded-lg bg-[#162036] hover:bg-[#1e2c4a] text-slate-200 flex items-center justify-center shrink-0"
                          aria-label="Copy deposit address"
                        >
                          {copiedKey === 'addr' ? (
                            <Check className="w-4 h-4 text-emerald-400" />
                          ) : (
                            <Copy className="w-4 h-4" />
                          )}
                        </button>
                      </div>
                    </div>
                  )}

                  <button
                    type="button"
                    onClick={() => {
                      setTxAmount(String(activeInvoice.amount_usdt));
                      setActionTab('verify');
                    }}
                    className="text-xs text-cyan-400 hover:text-cyan-300 font-medium"
                  >
                    Already sent funds? Submit transaction hash →
                  </button>
                </div>
              )}
            </form>
          )}

          {/* DIRECT BEP20 TX HASH VERIFICATION */}
          {actionTab === 'verify' && (
            <form onSubmit={handleVerifyTx} className="space-y-4">
              <div className="space-y-1">
                <h2 className="text-base font-semibold text-slate-100">Verify BEP20 transaction</h2>
                <p className="text-xs text-slate-400">
                  Paste your BNB Smart Chain transaction hash to verify a direct USDT transfer.
                </p>
              </div>

              {config?.bep20_deposit_address && (
                <div className="p-3 rounded-xl bg-[#090d16] border border-[#1d273b] space-y-1">
                  <p className="text-[11px] text-slate-400">Send USDT (BEP20) to</p>
                  <div className="flex items-center gap-2">
                    <code className="flex-1 min-w-0 truncate font-mono text-xs text-slate-200">
                      {config.bep20_deposit_address}
                    </code>
                    <button
                      type="button"
                      onClick={() => void copyText(config.bep20_deposit_address, 'verify-addr')}
                      className="min-h-[34px] min-w-[34px] rounded-lg bg-[#141c2d] text-slate-300 flex items-center justify-center shrink-0"
                      aria-label="Copy BEP20 address"
                    >
                      {copiedKey === 'verify-addr' ? (
                        <Check className="w-3.5 h-3.5 text-emerald-400" />
                      ) : (
                        <Copy className="w-3.5 h-3.5" />
                      )}
                    </button>
                  </div>
                </div>
              )}

              <label className="block space-y-1.5">
                <span className="text-xs font-medium text-slate-300">Amount sent (USDT)</span>
                <input
                  required
                  type="number"
                  min={config?.min_deposit_usdt ?? 1}
                  step="0.01"
                  value={txAmount}
                  onChange={(e) => setTxAmount(e.target.value)}
                  className="w-full min-h-[44px] px-3.5 rounded-xl bg-[#090d16] border border-[#233049] font-mono tabular-nums text-sm text-slate-100 focus:outline-none focus:border-cyan-400"
                />
              </label>

              <label className="block space-y-1.5">
                <span className="text-xs font-medium text-slate-300">Transaction hash (0x…)</span>
                <input
                  required
                  value={txHash}
                  onChange={(e) => setTxHash(e.target.value)}
                  placeholder="0x…"
                  className="w-full min-h-[44px] px-3.5 rounded-xl bg-[#090d16] border border-[#233049] font-mono text-xs text-slate-100 placeholder:text-slate-600 focus:outline-none focus:border-cyan-400"
                />
              </label>

              <button
                type="submit"
                disabled={verifyingTx}
                className="w-full min-h-[48px] rounded-xl bg-cyan-500 hover:bg-cyan-400 text-[#051a24] text-sm font-semibold active:scale-[0.98] transition-all inline-flex items-center justify-center gap-2 disabled:opacity-50"
              >
                <Hash className="w-4 h-4" />
                <span>{verifyingTx ? 'Submitting…' : 'Submit TX Hash'}</span>
              </button>
            </form>
          )}

          {/* WITHDRAW */}
          {actionTab === 'withdraw' && (
            <form onSubmit={handleWithdraw} className="space-y-4">
              <div className="space-y-1">
                <h2 className="text-base font-semibold text-slate-100">Withdraw USDT (BEP20)</h2>
                <p className="text-xs text-slate-400">
                  Minimum {formatUsdt(config?.min_withdraw_usdt ?? 5)} USDT · Network fee {feePercent}%.
                </p>
              </div>

              <label className="block space-y-1.5">
                <span className="text-xs font-medium text-slate-300">Amount (USDT)</span>
                <input
                  required
                  type="number"
                  min={config?.min_withdraw_usdt ?? 1}
                  step="0.01"
                  value={withdrawAmount}
                  onChange={(e) => setWithdrawAmount(e.target.value)}
                  className="w-full min-h-[44px] px-3.5 rounded-xl bg-[#090d16] border border-[#233049] font-mono tabular-nums text-base text-slate-50 focus:outline-none focus:border-indigo-400"
                />
              </label>

              <label className="block space-y-1.5">
                <span className="text-xs font-medium text-slate-300">BEP20 wallet address</span>
                <input
                  required
                  value={bep20Address}
                  onChange={(e) => setBep20Address(e.target.value)}
                  placeholder="0x…"
                  className="w-full min-h-[44px] px-3.5 rounded-xl bg-[#090d16] border border-[#233049] font-mono text-xs text-slate-100 placeholder:text-slate-600 focus:outline-none focus:border-indigo-400"
                />
              </label>

              <div className="rounded-xl bg-[#090d16] border border-[#1d273b] p-3.5 space-y-2 text-xs">
                <div className="flex justify-between">
                  <span className="text-slate-400">Fee ({feePercent}%)</span>
                  <span className="font-mono tabular-nums text-slate-300">
                    -{formatUsdt(withdrawFee)} USDT
                  </span>
                </div>
                <div className="flex justify-between pt-2 border-t border-[#1d273b] font-medium">
                  <span className="text-slate-200">You receive</span>
                  <span className="font-mono tabular-nums text-emerald-400">
                    {formatUsdt(withdrawNet)} USDT
                  </span>
                </div>
              </div>

              <button
                type="submit"
                disabled={withdrawing || parsedWithdraw > (user?.wallet_balance ?? 0)}
                className="w-full min-h-[48px] rounded-xl bg-indigo-500 hover:bg-indigo-400 disabled:bg-[#1a2335] disabled:text-slate-500 text-white text-sm font-semibold active:scale-[0.98] transition-all inline-flex items-center justify-center gap-2"
              >
                <ArrowUpRight className="w-4 h-4" />
                <span>{withdrawing ? 'Submitting…' : 'Request Withdrawal'}</span>
              </button>
            </form>
          )}
        </section>

        {/* Transaction Ledger & History */}
        <section className="lg:col-span-7 rounded-2xl border border-[#1d273b] bg-[#0e131f] overflow-hidden">
          <div className="px-5 py-4 border-b border-[#1d273b] flex items-center justify-between gap-4 flex-wrap">
            <h2 className="text-base font-semibold text-slate-100">Activity history</h2>
            <div className="flex items-center gap-1 p-1 rounded-lg bg-[#090d16] border border-[#1d273b]">
              {(
                [
                  { id: 'ledger', label: 'Ledger' },
                  { id: 'deposits', label: 'Deposits' },
                  { id: 'withdrawals', label: 'Withdrawals' },
                ] as const
              ).map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setHistoryTab(item.id)}
                  className={`min-h-[34px] px-3 rounded-md text-xs font-medium whitespace-nowrap transition-colors ${
                    historyTab === item.id
                      ? 'bg-[#172136] text-slate-100'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  {item.label}
                </button>
              ))}
            </div>
          </div>

          {loading ? (
            <div className="p-6 space-y-3 animate-pulse">
              {[1, 2, 3, 4].map((i) => (
                <div key={i} className="h-12 rounded-lg bg-[#141c2d]" />
              ))}
            </div>
          ) : historyTab === 'ledger' ? (
            transactions.length === 0 ? (
              <p className="p-8 text-center text-sm text-slate-400">No wallet activity yet.</p>
            ) : (
              <div className="divide-y divide-[#1a2335]">
                {transactions.map((tx) => {
                  const isCredit = tx.direction === 'credit';
                  return (
                    <div
                      key={tx.id}
                      className="px-5 py-4 flex items-center justify-between gap-4"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <div
                          className={`w-9 h-9 rounded-lg flex items-center justify-center shrink-0 ${
                            isCredit ? 'bg-emerald-500/12 text-emerald-400' : 'bg-[#182133] text-slate-300'
                          }`}
                        >
                          {isCredit ? (
                            <ArrowDownLeft className="w-4 h-4" />
                          ) : (
                            <ArrowUpRight className="w-4 h-4" />
                          )}
                        </div>
                        <div className="min-w-0">
                          <p className="text-sm text-slate-100 truncate">{tx.description}</p>
                          <p className="text-xs text-slate-400 mt-0.5">
                            {formatRelativeDate(tx.created_at)}
                            <span aria-hidden="true" className="mx-1.5 text-slate-600">
                              ·
                            </span>
                            <span className="font-mono tabular-nums">
                              Bal {formatUsdt(tx.balance_after)}
                            </span>
                          </p>
                        </div>
                      </div>
                      <p
                        className={`font-mono tabular-nums text-sm font-semibold shrink-0 ${
                          isCredit ? 'text-emerald-400' : 'text-slate-200'
                        }`}
                      >
                        {isCredit ? '+' : '-'}
                        {formatUsdt(tx.amount_usdt)}
                      </p>
                    </div>
                  );
                })}
              </div>
            )
          ) : historyTab === 'deposits' ? (
            deposits.length === 0 ? (
              <p className="p-8 text-center text-sm text-slate-400">No deposits recorded yet.</p>
            ) : (
              <div className="divide-y divide-[#1a2335]">
                {deposits.map((dep) => (
                  <div
                    key={dep.id}
                    className="px-5 py-4 flex items-center justify-between gap-4"
                  >
                    <div className="min-w-0">
                      <p className="text-sm font-medium text-slate-100 font-mono tabular-nums">
                        +{formatUsdt(dep.amount_usdt)} USDT
                      </p>
                      <p className="text-xs text-slate-400 mt-0.5 truncate">
                        {dep.method === 'takapay_bep20' ? 'BEP20 Checkout' : 'TX Hash'}
                        {dep.tx_hash ? ` · ${shortAddress(dep.tx_hash, 8, 6)}` : ''}
                        <span aria-hidden="true" className="mx-1.5 text-slate-600">
                          ·
                        </span>
                        {formatRelativeDate(dep.created_at)}
                      </p>
                    </div>
                    <StatusText status={dep.status} />
                  </div>
                ))}
              </div>
            )
          ) : withdrawals.length === 0 ? (
            <p className="p-8 text-center text-sm text-slate-400">No withdrawals requested yet.</p>
          ) : (
            <div className="divide-y divide-[#1a2335]">
              {withdrawals.map((w) => (
                <div
                  key={w.id}
                  className="px-5 py-4 flex items-center justify-between gap-4"
                >
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-slate-100 font-mono tabular-nums">
                      {formatUsdt(w.net_amount_usdt)} USDT net
                    </p>
                    <p className="text-xs text-slate-400 mt-0.5 truncate">
                      {shortAddress(w.bep20_address)}
                      <span aria-hidden="true" className="mx-1.5 text-slate-600">
                        ·
                      </span>
                      {formatRelativeDate(w.created_at)}
                    </p>
                  </div>
                  <StatusText status={w.status} />
                </div>
              ))}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
