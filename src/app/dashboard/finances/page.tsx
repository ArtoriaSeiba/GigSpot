"use client";
import { formatMYR } from "@/lib/money";
import { WorkspaceDialog, useWorkspaceConfirm } from "@/components/workspace-dialog";

import { useState, useEffect } from "react";
import { Loader2, Plus, ArrowUpRight, ArrowDownRight, Wallet, Edit2, Trash2 } from "lucide-react";
import { motion, AnimatePresence } from "framer-motion";
import Link from "next/link";
import ledger from "./ledger.module.css";
import toast from "react-hot-toast";
import { readGigPayment } from "@/lib/gig-payment-description";
import { workspaceErrorMessage, workspaceMutation, workspaceRequest, type BandRole } from "@/lib/workspace-requests";
import { WorkspaceFilter } from "@/components/workspace-filter";

type Transaction = {
  id: string;
  type: "INCOME" | "EXPENSE";
  amount: number;
  description: string;
  date: string;
};

function localDateKey(date: Date) {
  return [date.getFullYear(), String(date.getMonth() + 1).padStart(2, "0"), String(date.getDate()).padStart(2, "0")].join("-");
}

function formatFilterDate(value: string) {
  return new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeZone: "UTC" }).format(new Date(value));
}

type DateRange = { from: string; to: string };

function TransactionDateFilter({ range, onApply, dismiss }: {
  range: DateRange;
  onApply: (range: DateRange) => void;
  dismiss: () => void;
}) {
  const [draft, setDraft] = useState(range);
  const invalid = Boolean(draft.from && draft.to && draft.from > draft.to);

  function apply(value: DateRange) {
    onApply(value);
    dismiss();
  }

  return (
    <form className="space-y-4" onSubmit={(event) => {
      event.preventDefault();
      if (!invalid) apply(draft);
    }}>
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="grid min-w-0 gap-1.5 text-sm font-medium">From
          <input className="workspace-input [color-scheme:dark]" type="date" value={draft.from} onChange={(event) => setDraft({ ...draft, from: event.target.value })} />
        </label>
        <label className="grid min-w-0 gap-1.5 text-sm font-medium">To
          <input className="workspace-input [color-scheme:dark]" type="date" value={draft.to} onChange={(event) => setDraft({ ...draft, to: event.target.value })} />
        </label>
      </div>
      {invalid && <p role="alert" className="text-sm text-red-300">The end date must be on or after the start date.</p>}
      <div className="flex flex-wrap justify-end gap-2 border-t border-(--gig-stroke) pt-4">
        <button type="button" className="workspace-secondary" disabled={!range.from && !range.to && !draft.from && !draft.to} onClick={() => apply({ from: "", to: "" })}>Clear dates</button>
        <button type="submit" className="workspace-primary w-auto" disabled={invalid}>Apply dates</button>
      </div>
    </form>
  );
}

export default function FinancesPage() {
  const { ask, confirmation } = useWorkspaceConfirm();
  const [transactions, setTransactions] = useState<Transaction[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingTx, setEditingTx] = useState<Transaction | null>(null);
  const [bandRole, setBandRole] = useState("MUSICIAN");
  const [range, setRange] = useState<DateRange>({ from: "", to: "" });
  const [loadError, setLoadError] = useState(false);
  const [saveError, setSaveError] = useState("");

  // Form State
  const [type, setType] = useState("INCOME");
  const [amount, setAmount] = useState("");
  const [description, setDescription] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);

  const openModal = (tx?: Transaction) => {
    setSaveError("");
    if (tx) {
      setEditingTx(tx);
      setType(readGigPayment(tx.description) ? "INCOME" : tx.type);
      setAmount(tx.amount.toString());
      setDescription(readGigPayment(tx.description)?.description ?? tx.description);
    } else {
      setEditingTx(null);
      setType("INCOME");
      setAmount("");
      setDescription("");
    }
    setIsModalOpen(true);
  };

  const fetchData = (signal?: AbortSignal) =>
    Promise.all([
      workspaceRequest<BandRole>("/api/band/role", "Could not load your band.", { signal }),
      workspaceRequest<Transaction[]>("/api/finances", "Couldn’t load transactions.", { signal }),
    ]).then(([{ role }, data]) => {
      if (!signal?.aborted) {
        setBandRole(role);
        setTransactions(data);
        setLoadError(false);
      }
    }).catch(() => {
      if (!signal?.aborted) setLoadError(true);
    }).finally(() => {
      if (!signal?.aborted) setIsLoading(false);
    });

  useEffect(() => {
    const controller = new AbortController();
    void fetchData(controller.signal);
    return () => controller.abort();
  }, []);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSubmitting) return;
    setIsSubmitting(true);
    setSaveError("");
    try {
      await workspaceMutation("/api/finances", editingTx ? "PUT" : "POST", {
        ...(editingTx && { id: editingTx.id }), type, amount, description,
      }, "Could not save the transaction.");
      setIsModalOpen(false);
      toast.success("Transaction saved.");
      void fetchData();
    } catch (error) {
      setSaveError(workspaceErrorMessage(error, "Could not save the transaction."));
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleDelete = async (id: string) => {
    if (!(await ask({ title: "Delete this transaction?", action: "Delete transaction", danger: true }))) return;
    try {
      await workspaceMutation("/api/finances", "DELETE", { id }, "Could not delete the transaction.");
      toast.success("Transaction deleted.");
      void fetchData();
    } catch (error) {
      toast.error(workspaceErrorMessage(error, "Could not delete the transaction."));
    }
  };

  const { from, to } = range;
  const hasRange = Boolean(from || to);
  const rangeLabel = from && to ? `${formatFilterDate(from)} – ${formatFilterDate(to)}`
    : from ? `From ${formatFilterDate(from)}` : to ? `Through ${formatFilterDate(to)}` : "All Dates";
  const visibleTransactions = transactions.filter((tx) => {
    const date = localDateKey(new Date(tx.date));
    return (!from || date >= from) && (!to || date <= to);
  });
  const totalIncome = visibleTransactions.filter(t => t.type === "INCOME").reduce((sum, t) => sum + t.amount, 0);
  const totalExpenses = visibleTransactions.filter(t => t.type === "EXPENSE").reduce((sum, t) => sum + t.amount, 0);
  const netBalance = totalIncome - totalExpenses;
  const editingPayment = editingTx && readGigPayment(editingTx.description);

  if (isLoading) {
    return (
      <div className="space-y-8 animate-pulse relative">
        <header className="flex flex-col lg:flex-row lg:items-center justify-between items-start gap-4">
          <div className="space-y-2">
            <div className="h-8 w-32 bg-zinc-800/50 rounded-lg"></div>
            <div className="hidden lg:block h-4 w-64 bg-zinc-800/50 rounded"></div>
          </div>
          <div className="h-10 w-full lg:w-40 bg-zinc-800/50 rounded-xl"></div>
        </header>

        <div className="grid min-w-0 grid-cols-1 gap-3 min-[25rem]:grid-cols-2 md:grid-cols-3">
          {[1, 2, 3].map((i) => (
            <div key={i} className="glass-card p-6 rounded-3xl border border-zinc-800/50 bg-zinc-900/20 max-md:p-3 min-[25rem]:max-md:last:col-span-2">
              <div className="flex items-center justify-between mb-4 max-md:mb-2 max-md:gap-1">
                <div className="h-4 w-24 bg-zinc-800/50 rounded"></div>
                <div className="w-8 h-8 rounded-full bg-zinc-800/50"></div>
              </div>
              <div className="h-8 w-32 bg-zinc-800/50 rounded-lg"></div>
            </div>
          ))}
        </div>

        <div className="glass-card rounded-3xl p-6 border border-zinc-800/50 bg-zinc-900/20">
          <div className="h-6 w-48 bg-zinc-800/50 rounded-lg mb-6"></div>
          <div className="space-y-4">
            {[1, 2, 3, 4, 5].map((i) => (
              <div key={i} className="flex flex-col md:flex-row md:items-center justify-between p-4 rounded-2xl bg-zinc-800/30 gap-4">
                <div className="flex items-center gap-4">
                  <div className="w-10 h-10 rounded-full bg-zinc-800/50 shrink-0"></div>
                  <div className="space-y-2">
                    <div className="h-5 w-48 bg-zinc-800/50 rounded"></div>
                    <div className="h-4 w-24 bg-zinc-800/30 rounded"></div>
                  </div>
                </div>
                <div className="h-6 w-20 bg-zinc-800/50 rounded pl-14 md:pl-0"></div>
              </div>
            ))}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6 animate-fade-in relative max-md:space-y-3">
      <header className="workspace-header workspace-header-inline-mobile">
        <div>
          <span className="showprint-label">Settlement</span><h1>Finances</h1>
          <p>Track payouts, expenses, and manage the band fund.</p>
        </div>
        {bandRole === "ADMIN" && (
          <motion.button
            whileHover={{ scale: 1.05 }}
            whileTap={{ scale: 0.95 }}
            onClick={() => openModal()}
            className="workspace-primary"
          >
            <Plus className="w-5 h-5" />
            Add transaction
          </motion.button>
        )}
      </header>

      {loadError && (
        <section className="workspace-panel space-y-3" aria-label="Couldn’t load transactions">
          <p role="alert">Couldn’t load transactions.</p>
          <button type="button" className="workspace-secondary" onClick={() => {
            setIsLoading(true);
            void fetchData();
          }}>Try again</button>
        </section>
      )}

      {!loadError && <>
        <section className="workspace-panel finance-summary space-y-3" aria-labelledby="finance-summary-title">
        <div className="finance-summary-head">
          <div>
            <p className="showprint-label">Settlement</p>
            <h2 id="finance-summary-title" className="text-lg font-bold">Band Fund</h2>
          </div>
          <WorkspaceFilter title="Filter by date range" value={rangeLabel} active={hasRange}>
            {(dismiss) => <TransactionDateFilter range={range} onApply={setRange} dismiss={dismiss} />}
          </WorkspaceFilter>
        </div>
        <div className="setroom-settlement grid min-w-0">
          <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.05 }} className="setroom-total min-w-0 p-5 max-md:p-3">
            <div className="flex items-center justify-between mb-4 max-md:mb-2 max-md:gap-1">
              <h3 className="text-sm font-medium text-zinc-400 max-md:text-xs">Total Income</h3>
              <div className="w-8 h-8 rounded-full bg-emerald-500/10 flex items-center justify-center">
                <ArrowUpRight className="w-4 h-4 text-emerald-500" />
              </div>
            </div>
            <p className="text-3xl font-extrabold text-white max-md:wrap-anywhere max-md:text-xl">{formatMYR(totalIncome)}</p>
          </motion.div>

          <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.1 }} className="setroom-total min-w-0 p-5 max-md:p-3">
            <div className="flex items-center justify-between mb-4 max-md:mb-2 max-md:gap-1">
              <h3 className="text-sm font-medium text-zinc-400 max-md:text-xs">Total Expenses</h3>
              <div className="w-8 h-8 rounded-full bg-red-500/10 flex items-center justify-center">
                <ArrowDownRight className="w-4 h-4 text-red-500" />
              </div>
            </div>
            <p className="text-3xl font-extrabold text-white max-md:wrap-anywhere max-md:text-xl">{formatMYR(totalExpenses)}</p>
          </motion.div>

          <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.15 }} className="setroom-total min-w-0 p-5 max-md:p-3">
            <div className="flex items-center justify-between mb-4 max-md:mb-2 max-md:gap-1">
              <h3 className="text-sm font-medium text-zinc-400 max-md:text-xs">Net Balance</h3>
              <div className="w-8 h-8 rounded-full bg-brand-500/10 flex items-center justify-center">
                <Wallet className="w-4 h-4 text-brand-500" />
              </div>
            </div>
            <p className={`text-3xl font-extrabold max-md:wrap-anywhere max-md:text-xl ${netBalance >= 0 ? "text-emerald-400" : "text-red-400"}`}>
              {formatMYR(netBalance)}
            </p>
          </motion.div>
        </div>

        </section>

        <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.2 }} className="setroom-ledger glass-card rounded-2xl p-6 max-md:p-3">
          <header className="finance-ledger-head mb-2 flex flex-wrap items-center justify-between gap-2 pb-3">
            <h2 className="text-xl font-bold text-white max-md:text-lg">Transactions</h2>
            <span className="showprint-label">{visibleTransactions.length} {visibleTransactions.length === 1 ? "entry" : "entries"}</span>
          </header>
          <div className={ledger.frame} role="region" aria-label="Transactions" tabIndex={0}>
            {visibleTransactions.length === 0 ? (
              <div className="text-center py-12">
                <Wallet aria-hidden="true" className="w-12 h-12 text-zinc-600 mx-auto mb-4" />
                <p className="text-zinc-400">{hasRange ? "No transactions in this date range." : "No transactions recorded yet."}</p>
              </div>
            ) : (
              <>
                <div className={`${ledger.columns} ${bandRole === "ADMIN" ? ledger.withActions : ""}`} aria-hidden="true">
                  <span>Transaction</span><span>Type</span><span>Date</span><span>Amount</span>
                </div>
                <ul className={`${ledger.list} ${bandRole === "ADMIN" ? ledger.withActions : ""}`} role="list">
                  <AnimatePresence>
                    {visibleTransactions.map((tx, i) => {
                      const payment = readGigPayment(tx.description);
                      const title = payment?.title ?? tx.description;
                      const income = tx.type === "INCOME";
                      return (
                        <motion.li
                          initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 0.035 * Math.min(i, 5) }}
                          key={tx.id} className={ledger.row} data-entry={income ? "income" : "expense"}
                        >
                          <div className={`${ledger.entry} text-sm font-semibold`}>
                            {payment ? (
                              <Link href={`/dashboard/gigs/${encodeURIComponent(payment.gigId)}`}>{title}</Link>
                            ) : <p>{title}</p>}
                          </div>
                          <span className={ledger.kind}>
                            {income ? <ArrowUpRight aria-hidden="true" className="size-3" /> : <ArrowDownRight aria-hidden="true" className="size-3" />}
                            {payment ? "Gig payment" : income ? "Income" : "Expense"}
                          </span>
                          <time className={ledger.date} dateTime={tx.date}>{new Date(tx.date).toLocaleDateString(undefined, { dateStyle: "medium" })}</time>
                          <span className={ledger.amount}>{income ? "+" : "-"}{formatMYR(tx.amount)}</span>
                          {bandRole === "ADMIN" && (
                            <div className={ledger.actions}>
                              <button type="button" aria-label={`Edit ${title}`} onClick={() => openModal(tx)} className="workspace-icon-button"><Edit2 className="size-4" /></button>
                              <button type="button" aria-label={`Delete ${title}`} onClick={() => handleDelete(tx.id)} className="workspace-icon-button hover:text-red-300"><Trash2 className="size-4" /></button>
                            </div>
                          )}
                        </motion.li>
                      );
                    })}
                  </AnimatePresence>
                </ul>
              </>
            )}
          </div>
        </motion.div>
      </>}

      {isModalOpen && (
        <WorkspaceDialog title={editingTx ? "Edit transaction" : "Add transaction"} busy={isSubmitting} onDismiss={() => setIsModalOpen(false)}>
            <form onSubmit={handleSubmit} className="space-y-4">
              {editingPayment ? <p className="text-sm text-brand-200">Gig Payment · Income</p> : <div className="space-y-1.5">
                <span id="finances-type" className="text-xs font-medium text-zinc-300 ml-1">Type</span>
                <div className="flex gap-2" role="group" aria-labelledby="finances-type">
                  <button type="button" aria-pressed={type === "INCOME"} onClick={() => setType('INCOME')} className={`flex-1 py-2.5 rounded-xl text-sm font-medium transition-colors ${type === 'INCOME' ? 'bg-emerald-500/20 text-emerald-400 border border-emerald-500/30' : 'glass text-zinc-400'}`}>Income</button>
                  <button type="button" aria-pressed={type === "EXPENSE"} onClick={() => setType('EXPENSE')} className={`flex-1 py-2.5 rounded-xl text-sm font-medium transition-colors ${type === 'EXPENSE' ? 'bg-red-500/20 text-red-400 border border-red-500/30' : 'glass text-zinc-400'}`}>Expense</button>
                </div>
              </div>}

              <div className="space-y-1.5">
                <label htmlFor="finances-amount" className="text-xs font-medium text-zinc-300 ml-1">Amount (RM)</label>
                <input id="finances-amount" type="number" min="0.01" max="100000000" step="0.01" required value={amount} onChange={(e) => setAmount(e.target.value)} className="w-full glass-input rounded-xl px-4 py-2.5 text-sm outline-none max-md:min-w-0 max-md:min-h-11 max-md:max-w-full max-md:text-base" placeholder="0.00" />
              </div>

              <div className="space-y-1.5">
                <label htmlFor="finances-description" className="text-xs font-medium text-zinc-300 ml-1">Description</label>
                <input id="finances-description" type="text" required value={description} onChange={(e) => setDescription(e.target.value)} className="w-full glass-input rounded-xl px-4 py-2.5 text-sm outline-none max-md:min-w-0 max-md:min-h-11 max-md:max-w-full max-md:text-base" placeholder="e.g. Gig payout - The Roxy" />
              </div>

              {saveError && <p role="alert" className="text-sm text-red-300">{saveError}</p>}
              <div className="dialog-actions">
                <button type="button" onClick={() => setIsModalOpen(false)} className="workspace-secondary">
                  Cancel
                </button>
                <button type="submit" disabled={isSubmitting} className="workspace-primary">
                  {isSubmitting ? <Loader2 className="w-4 h-4 animate-spin" /> : (editingTx ? "Update" : "Save")}
                </button>
              </div>
            </form>
        </WorkspaceDialog>
      )}
      {confirmation}
    </div>
  );
}
