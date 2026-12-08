"use client";

import { formatMYR } from "@/lib/money";
import { Loader2, MapPin, Clock, Edit2, Trash2, ArrowRight, CalendarPlus, MessageCircle, ArrowLeft, CalendarDays, ClipboardList } from "lucide-react";
import Link from "next/link";
import amp from "../dashboard-amp.module.css";
import runSheet from "../dashboard-run-sheet.module.css";
import preview from "./gig-previews.module.css";
import { useState, useEffect, useRef } from "react";
import { motion, AnimatePresence } from "framer-motion";
import toast from "react-hot-toast";
import { buildWhatsAppUrl, formatGigCallSheet } from "@/lib/utils";
import { WorkspaceDialog, useWorkspaceConfirm } from "@/components/workspace-dialog";
import { formatGigDate, formatGigLoadIn, gigDateKey, gigIcs } from "@/lib/gig-calendar";
import { type BandRole, workspaceRequest } from "@/lib/workspace-requests";

const calendarFeedback: Record<string, string> = {
  connected: "Google Calendar connected. Select Sync to calendar again to finish.",
  cancelled: "Calendar access was skipped. You can connect again any time.",
  "wrong-account": "Choose the Google account you use to sign in to GigSpot.",
  "link-required": "Sign in with Google to connect its calendar.",
  unavailable: "Google Calendar connection is unavailable. Try again later.",
  failed: "Could not connect Google Calendar. Try again from the sync action.",
};

type Gig = {
  id: string;
  title: string;
  date: string;
  loadInTime: string | null;
  venue: string;
  notes: string | null;
  income: number | null;
  isPaid?: boolean;
  setlists?: {
    songs: {
      song: { title: string; key: string | null; tempo: number | null };
    }[];
  }[];
};

function PastGigSummary({ gig, showYear = false }: { gig: Gig; showYear?: boolean }) {
  const date = new Date(gig.date);
  return (
    <div className="flex min-w-0 items-center gap-3">
      <time dateTime={gig.date} aria-label={formatGigDate(gig.date)} className="workspace-row grid size-12 shrink-0 place-content-center rounded-xl border text-center">
        <span className="text-[11px] font-medium text-zinc-400">{date.toLocaleDateString(undefined, { month: "short" })}</span>
        <span className="text-sm font-bold leading-tight">{date.getDate()}</span>
      </time>
      <div className="min-w-0">
        <Link href={`/dashboard/gigs/${gig.id}`} className="block break-words rounded text-sm font-semibold text-zinc-100 hover:text-brand-200">
          {gig.title}
        </Link>
        <p className="break-words text-xs text-zinc-400">{gig.venue}{showYear && ` · ${date.getFullYear()}`}</p>
      </div>
    </div>
  );
}

const PAST_GIGS_PAGE_SIZE = 10;

function PastGigArchive({ gigs, isAdmin, onEdit, onDelete, onMarkPaid }: {
  gigs: Gig[];
  isAdmin: boolean;
  onEdit: (gig: Gig) => void;
  onDelete: (id: string) => void;
  onMarkPaid: (gig: Gig) => void;
}) {
  const [search, setSearch] = useState("");
  const [year, setYear] = useState("");
  const [payment, setPayment] = useState("");
  const [page, setPage] = useState(1);

  const years = [...new Set(gigs.map((gig) => new Date(gig.date).getFullYear()))];
  const query = search.trim().toLowerCase();
  const filtered = gigs.filter((gig) => {
    const matchesSearch = gig.title.toLowerCase().includes(query) || gig.venue.toLowerCase().includes(query);
    const matchesYear = !year || String(new Date(gig.date).getFullYear()) === year;
    const matchesPayment = !isAdmin || !payment || (payment === "paid" ? Boolean(gig.isPaid) : !gig.isPaid && (gig.income ?? 0) > 0);
    return matchesSearch && matchesYear && matchesPayment;
  });
  const pages = Math.max(1, Math.ceil(filtered.length / PAST_GIGS_PAGE_SIZE));
  const currentPage = Math.min(page, pages);
  const visible = filtered.slice((currentPage - 1) * PAST_GIGS_PAGE_SIZE, currentPage * PAST_GIGS_PAGE_SIZE);

  return (
    <section className="workspace-panel space-y-4" aria-label="Past Gigs Archive">
      <div className={`grid gap-3 ${isAdmin ? "sm:grid-cols-[2fr_1fr_1fr]" : "sm:grid-cols-[2fr_1fr]"}`}>
        <label className="grid gap-2 text-sm font-medium">
          Search gigs
          <input type="search" className="workspace-input" placeholder="Gig name or venue" value={search} onChange={(event) => {
            setSearch(event.target.value);
            setPage(1);
          }} />
        </label>
        <label className="grid gap-2 text-sm font-medium">
          Year
          <select value={year} className="workspace-input" onChange={(event) => {
            setYear(event.target.value);
            setPage(1);
          }}>
            <option value="">All Years</option>
            {years.map((value) => <option key={value} value={value}>{value}</option>)}
          </select>
        </label>
        {isAdmin && (
          <label className="grid gap-2 text-sm font-medium">
            Payment Status
            <select value={payment} className="workspace-input" onChange={(event) => {
              setPayment(event.target.value);
              setPage(1);
            }}>
              <option value="">All Statuses</option>
              <option value="paid">Paid</option>
              <option value="unpaid">Awaiting Payment</option>
            </select>
          </label>
        )}
      </div>

      <p role="status" className="text-sm text-zinc-400">
        {filtered.length === 0 ? "No past gigs match these filters." : `${filtered.length} ${filtered.length === 1 ? "gig" : "gigs"}`}
      </p>
      {visible.length > 0 && (
        <ul className="divide-y divide-white/10">
          {visible.map((gig) => (
            <li key={gig.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
              <PastGigSummary gig={gig} showYear />
              <div className="ml-auto flex flex-wrap items-center gap-2">
                {isAdmin && (gig.isPaid ? (
                  <span className="rounded-full border border-emerald-500/25 bg-emerald-500/10 px-3 py-1.5 text-xs font-semibold text-emerald-300">Paid</span>
                ) : (gig.income ?? 0) > 0 && (
                  <button type="button" className="workspace-secondary text-amber-200" onClick={() => onMarkPaid(gig)}>Mark as paid</button>
                ))}
                <Link href={`/dashboard/gigs/${gig.id}`} className="workspace-secondary">Setlist</Link>
                {isAdmin && (
                  <>
                    <button type="button" aria-label={`Edit ${gig.title}`} className="workspace-icon-button" onClick={() => onEdit(gig)}><Edit2 aria-hidden="true" className="size-4" /></button>
                    <button type="button" aria-label={`Delete ${gig.title}`} className="workspace-icon-button hover:text-red-300" onClick={() => onDelete(gig.id)}><Trash2 aria-hidden="true" className="size-4" /></button>
                  </>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}
      {pages > 1 && (
        <nav aria-label="Past Gigs Pages" className="flex flex-wrap items-center justify-end gap-2 border-t border-white/10 pt-3">
          <button type="button" className="workspace-secondary" disabled={currentPage === 1} onClick={() => setPage(currentPage - 1)}>Previous</button>
          <span className="px-2 text-sm text-zinc-400">Page {currentPage} of {pages}</span>
          <button type="button" className="workspace-secondary" disabled={currentPage === pages} onClick={() => setPage(currentPage + 1)}>Next</button>
        </nav>
      )}
    </section>
  );
}

export default function DashboardPage() {
  const { ask, confirmation } = useWorkspaceConfirm();
  const [gigs, setGigs] = useState<Gig[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);
  const [loadAttempt, setLoadAttempt] = useState(0);
  const [gigView, setGigView] = useState<"overview" | "upcoming" | "past">("overview");
  const pageHeading = useRef<HTMLHeadingElement>(null);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingGig, setEditingGig] = useState<Gig | null>(null);
  const [error, setError] = useState("");

  // Form State
  const [title, setTitle] = useState("");
  const [date, setDate] = useState("");
  const [loadInTime, setLoadInTime] = useState("");
  const [venue, setVenue] = useState("");
  const [notes, setNotes] = useState("");
  const [income, setIncome] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isSyncingAll, setIsSyncingAll] = useState(false);
  const [calendarPrompt, setCalendarPrompt] = useState<"connect" | "sign-in">();
  const [bandRole, setBandRole] = useState("MUSICIAN");

  const openModal = (gig?: Gig) => {
    if (gig) {
      setEditingGig(gig);
      setTitle(gig.title);
      setDate(gigDateKey(gig.date));
      setLoadInTime(gig.loadInTime ? formatGigLoadIn(gig.loadInTime) : "");
      setVenue(gig.venue);
      setNotes(gig.notes || "");
      setIncome(gig.income ? gig.income.toString() : "");
    } else {
      setEditingGig(null);
      setTitle("");
      setDate("");
      setLoadInTime("");
      setVenue("");
      setNotes("");
      setIncome("");
    }
    setError("");
    setIsModalOpen(true);
  };

  function refreshGigs() {
    setLoadError(false);
    setIsLoading(true);
    setLoadAttempt((attempt) => attempt + 1);
  }

  useEffect(() => {
    const controller = new AbortController();
    const options = { signal: controller.signal };
    Promise.all([
      workspaceRequest<Gig[]>("/api/gigs", "Could not load gigs.", options),
      workspaceRequest<BandRole>("/api/band/role", "Could not load band role.", options),
    ]).then(([data, membership]) => {
      if (!controller.signal.aborted) {
        setGigs(data);
        setBandRole(membership.role);
      }
    }).catch(() => {
      if (!controller.signal.aborted) setLoadError(true);
    }).finally(() => {
      if (!controller.signal.aborted) setIsLoading(false);
    });
    return () => controller.abort();
  }, [loadAttempt]);

  useEffect(() => {
    const url = new URL(window.location.href);
    const status = url.searchParams.get("calendar");
    if (status && Object.hasOwn(calendarFeedback, status)) {
      if (status === "connected") toast.success(calendarFeedback[status]);
      else toast.error(calendarFeedback[status]);
      url.searchParams.delete("calendar");
      window.history.replaceState(null, "", url);
    }
  }, []);

  const handleCreateGig = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSubmitting(true);
    setError("");
    try {
      const url = "/api/gigs";
      const method = editingGig ? "PUT" : "POST";
      const body = editingGig
        ? JSON.stringify({ gigId: editingGig.id, title, date, loadInTime: loadInTime ? `${date}T${loadInTime}:00` : null, venue, notes, income })
        : JSON.stringify({ title, date, loadInTime: loadInTime ? `${date}T${loadInTime}:00` : null, venue, notes, income });

      const res = await fetch(url, {
        method,
        headers: { "Content-Type": "application/json" },
        body,
      });
      if (res.ok) {
        const createdOrUpdated = await res.json();
        setIsModalOpen(false);
        refreshGigs();
        if (editingGig) {
          toast.success("Gig updated!");
        } else {
          toast(
            (t) => (
              <div className="flex items-center gap-3">
                <span className="text-sm font-medium">Gig scheduled!</span>
                <a
                  href={buildWhatsAppUrl(formatGigCallSheet(createdOrUpdated))}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={() => toast.dismiss(t.id)}
                  className="workspace-primary w-auto px-3 py-1.5 text-xs"
                >
                  <MessageCircle className="w-3.5 h-3.5" />
                  Announce
                </a>
              </div>
            ),
            { duration: 6000 }
          );
        }
      } else {
        let errMsg = "An error occurred";
        try { const d = await res.json(); errMsg = d.error || errMsg; } catch {}
        toast.error(errMsg);
        setError(errMsg);
      }
    } catch {
      toast.error("Failed to submit. Check your connection.");
      setError("Failed to submit. Check your connection.");
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleDeleteGig = async (gigId: string) => {
    if (!(await ask({ title: "Delete this gig?", action: "Delete Gig", danger: true }))) return;
    try {
      const res = await fetch("/api/gigs", {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ gigId })
      });
      if (res.ok) {
        toast.success("Gig deleted");
        refreshGigs();
      } else {
        let errMsg = "Failed to delete gig";
        try { const d = await res.json(); errMsg = d.error || errMsg; } catch {}
        toast.error(errMsg);
      }
    } catch (e) {
      console.error(e);
      toast.error("Network error");
    }
  };

  const handleSyncAll = async () => {
    setIsSyncingAll(true);
    const toastId = toast.loading("Syncing all upcoming gigs...");
    try {
      const res = await fetch("/api/calendar/sync-all", { method: "POST" });
      const data = await res.json();
      if (res.ok) {
        if (data.failed) toast.error(data.message, { id: toastId });
        else toast.success(data.message, { id: toastId });
      } else if (data.code === "CALENDAR_CONNECTION_REQUIRED" || data.code === "ACCOUNT_NOT_LINKED") {
        toast.dismiss(toastId);
        setCalendarPrompt(data.code === "CALENDAR_CONNECTION_REQUIRED" ? "connect" : "sign-in");
      } else {
        toast.error(data.error || "Failed to sync gigs", { id: toastId });
      }
    } catch {
      toast.error("Network error while syncing", { id: toastId });
    } finally {
      setIsSyncingAll(false);
    }
  };

  const handleReceivePayment = async (gig: Gig) => {
    if (!(await ask({ title: "Mark payment as received?", description: `Record ${formatMYR(gig.income ?? 0)} as received for ${gig.title}.`, action: "Mark as paid" }))) return;
    const toastId = toast.loading("Recording payment...");
    try {
      const res = await fetch(`/api/gigs/${gig.id}/payment`, {
        method: "POST"
      });
      if (res.ok) {
        toast.success("Payment recorded!", { id: toastId });
        refreshGigs();
      } else {
        const data = await res.json();
        toast.error(data.error || "Failed", { id: toastId });
      }
    } catch (e) {
      console.error(e);
      toast.error("Network error", { id: toastId });
    }
  };

  const handleSyncCalendar = async (gig: Gig) => {
    const toastId = toast.loading("Syncing to Google Calendar...");
    try {
      const res = await fetch(`/api/gigs/${gig.id}/calendar`, {
        method: "POST"
      });

      const data = await res.json();

      if (res.ok) {
        toast.success("Added to Google Calendar!", { id: toastId });
        if (data.eventUrl) {
          window.open(data.eventUrl, "_blank", "noopener,noreferrer");
        }
        return;
      }

      if (data.code === "ACCOUNT_NOT_LINKED") {
        const blob = new Blob([gigIcs(gig)], { type: "text/calendar;charset=utf-8" });
        const url = URL.createObjectURL(blob);
        const link = document.createElement("a");
        link.href = url;
        link.download = gig.title.replace(/[^\p{L}\p{N}._-]+/gu, "_") + ".ics";
        document.body.appendChild(link);
        link.click();
        link.remove();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
        toast.success("Downloaded a calendar file.", { id: toastId });
      } else if (data.code === "CALENDAR_CONNECTION_REQUIRED") {
        toast.dismiss(toastId);
        setCalendarPrompt("connect");
      } else {
        toast.error(data.error || "Failed to sync calendar", { id: toastId });
      }
    } catch (e) {
      console.error(e);
      toast.error("Network error while syncing", { id: toastId });
    }
  };

  const today = +new Date(gigDateKey(new Date()));
  const upcomingGigs = gigs.filter((gig) => new Date(gig.date).getTime() >= today);
  const pastGigs = gigs.filter((gig) => new Date(gig.date).getTime() < today)
    .sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime() || a.id.localeCompare(b.id));
  const nextGig = upcomingGigs[0] ?? null;

  function openGigView(view: typeof gigView) {
    setGigView(view);
    requestAnimationFrame(() => pageHeading.current?.focus());
  }

  function renderUpcomingRows(rows: Gig[]) {
    return (
      <div className="setroom-run-list">
        {rows.length === 0 && <p className="text-sm text-zinc-500">None Scheduled</p>}
        <AnimatePresence>
          {rows.map((gig) => {
            const d = new Date(gig.date);
            return (
              <motion.div
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, scale: 0.95 }}
                key={gig.id}
                className="setroom-gig-row flex flex-wrap items-center justify-between gap-3 group px-2 py-3"
              >
                <div className="flex min-w-0 basis-52 grow items-center gap-3 max-md:basis-full">
                  <div className="setroom-gig-day flex size-12 shrink-0 flex-col items-center justify-center">
                    <span className="text-[10px] text-zinc-500 font-bold">{d.toLocaleString('default', { month: 'short' })}</span>
                    <span className="text-sm font-bold text-white leading-tight">{d.getDate()}</span>
                  </div>
                  <div className="min-w-0 wrap-anywhere">
                    <Link href={`/dashboard/gigs/${gig.id}`} className="text-base font-bold text-brand-300 hover:text-brand-200 transition-colors block max-md:wrap-break-word max-md:text-sm">{gig.title}</Link>
                    <p className="text-sm text-zinc-400">{gig.venue}</p>
                  </div>
                </div>
                <div className="flex items-center justify-end gap-2 flex-wrap transition-all duration-300 ml-auto mt-2 lg:mt-0 max-md:mt-0 max-md:gap-1">
                  {(gig.income || 0) > 0 && bandRole === "ADMIN" && (
                    <button
                      onClick={() => !gig.isPaid && handleReceivePayment(gig)}
                      disabled={gig.isPaid}
                      className={`flex items-center gap-1.5 text-[10px] font-extrabold px-3 py-1.5 rounded-full transition-all duration-300 shadow-sm ${
                        gig.isPaid
                          ? 'bg-gradient-to-r from-emerald-500/20 to-emerald-400/10 text-emerald-400 border border-emerald-500/30 cursor-not-allowed shadow-emerald-500/10'
                          : 'bg-gradient-to-r from-amber-500/20 to-amber-400/10 text-amber-400 border border-amber-500/30 hover:border-amber-400/50 hover:shadow-amber-500/20 cursor-pointer hover:scale-105 active:scale-95'
                      }`}
                    >
                      <span className={`w-1.5 h-1.5 rounded-full shrink-0 ${gig.isPaid ? 'bg-emerald-400' : 'bg-amber-400 animate-pulse'}`}></span>
                      {gig.isPaid ? 'Paid' : 'Mark as paid'}
                    </button>
                  )}
                  <Link href={`/dashboard/gigs/${gig.id}`} className="flex items-center gap-1.5 text-[10px] font-extrabold text-brand-300 bg-gradient-to-r from-brand-500/20 to-brand-400/10 hover:from-brand-500/30 hover:to-brand-400/20 px-3 py-1.5 rounded-full border border-brand-500/30 hover:border-brand-400/50 transition-all duration-300 shadow-sm shadow-brand-500/10 hover:shadow-brand-500/20 hover:scale-105 active:scale-95">
                    <span>Setlist</span>
                  </Link>

                  <div className="flex items-center gap-1">
                    <a
                      href={buildWhatsAppUrl(formatGigCallSheet(gig))}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-emerald-400 hover:text-emerald-300 hover:bg-emerald-500/10 p-2 rounded-lg transition-all duration-300 max-md:min-h-11 max-md:min-w-11 max-md:inline-flex max-md:items-center max-md:justify-center"
                      title="Share call sheet on WhatsApp"
                    >
                      <MessageCircle className="w-3.5 h-3.5" />
                    </a>
                    <button
                      onClick={() => handleSyncCalendar(gig)}
                      className="text-zinc-500 hover:text-emerald-400 hover:bg-emerald-500/10 p-2 rounded-lg transition-all duration-300 max-md:min-h-11 max-md:min-w-11 max-md:inline-flex max-md:items-center max-md:justify-center"
                      title="Sync to calendar"
                    >
                      <CalendarPlus className="w-3.5 h-3.5" />
                    </button>
                    {bandRole === "ADMIN" && (
                      <>
                        <button aria-label={`Edit ${gig.title}`} onClick={() => openModal(gig)} className="text-zinc-400 hover:text-brand-400 hover:bg-brand-500/10 p-2 rounded-lg transition-all duration-300 max-md:min-h-11 max-md:min-w-11 max-md:inline-flex max-md:items-center max-md:justify-center">
                          <Edit2 className="w-3.5 h-3.5" />
                        </button>
                        <button aria-label={`Delete ${gig.title}`} onClick={() => handleDeleteGig(gig.id)} className="text-zinc-400 hover:text-red-400 hover:bg-red-500/10 p-2 rounded-lg transition-all duration-300 max-md:min-h-11 max-md:min-w-11 max-md:inline-flex max-md:items-center max-md:justify-center">
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </>
                    )}
                  </div>
                </div>
              </motion.div>
            );
          })}
        </AnimatePresence>
      </div>
    );
  }

  return (
    <div className="space-y-8 animate-fade-in relative max-md:space-y-3">
      <header className="workspace-header workspace-header-tools-mobile gap-y-4">
        <div>
          <span className="showprint-label">Run of show</span><h1 ref={pageHeading} tabIndex={-1}>{gigView === "past" ? "Past Gigs" : gigView === "upcoming" ? "All Upcoming Gigs" : "Gigs & Schedules"}</h1>
          <p>{gigView === "past" ? "Find previous gigs, setlists, and payment records." : gigView === "upcoming" ? "See every scheduled gig, starting with the next one." : "Manage your upcoming performances and view logistical details."}</p>
        </div>
        {gigView === "overview" && !isLoading && !loadError && (
          <div role="group" aria-label="Gig shortcuts" className="flex w-full flex-wrap gap-2 sm:w-auto">
            {bandRole === "ADMIN" && (
              <button type="button" className="workspace-primary flex-1 whitespace-nowrap sm:flex-none" onClick={() => openModal()}>
                <CalendarPlus aria-hidden="true" className="size-4 shrink-0" /> Schedule a gig
              </button>
            )}
            <button type="button" className="workspace-secondary flex-1 whitespace-nowrap sm:flex-none" onClick={handleSyncAll} disabled={isSyncingAll} aria-label="Sync upcoming gigs to Google Calendar" title="Sync upcoming gigs to Google Calendar">
              {isSyncingAll ? <Loader2 aria-hidden="true" className="size-4 shrink-0 animate-spin" /> : <CalendarDays aria-hidden="true" className="size-4 shrink-0" />}
              {isSyncingAll ? "Syncing..." : "Sync upcoming gigs"}
            </button>
          </div>
        )}
        {gigView !== "overview" && (
          <button type="button" className="workspace-secondary" onClick={() => openGigView("overview")}>
            <ArrowLeft aria-hidden="true" className="size-4" /> Back To Gigs
          </button>
        )}
      </header>

      {loadError ? (
        <div className="workspace-panel">
          <p role="alert">Could not load gigs.</p>
          <button type="button" className="workspace-secondary mt-3" onClick={refreshGigs}>Try again</button>
        </div>
      ) : isLoading ? (
        <div className="gig-paired-grid mt-4 motion-safe:animate-pulse" role="status">
          <span className="sr-only">Loading gigs</span>
          <div className="workspace-panel min-h-48 md:min-h-56 lg:col-span-2" aria-hidden="true" />
          <div className="workspace-panel min-h-40 md:min-h-52" aria-hidden="true" />
          <div className="workspace-panel min-h-24" aria-hidden="true" />
        </div>
      ) : gigView === "past" ? (
        <PastGigArchive gigs={pastGigs} isAdmin={bandRole === "ADMIN"} onEdit={openModal} onDelete={handleDeleteGig} onMarkPaid={handleReceivePayment} />
      ) : gigView === "upcoming" ? (
        <section className="setroom-run-sheet workspace-panel" aria-label="Scheduled gigs">
          {renderUpcomingRows(upcomingGigs)}
        </section>
      ) : (
        <div className="gig-paired-grid">
            <div className="setroom-gig-ticket workspace-panel relative lg:col-span-2">
            <div className="setroom-gig-stub" aria-hidden="true">
              {nextGig ? <><span>{new Date(nextGig.date).toLocaleDateString(undefined, {month: "short"})}</span><strong>{new Date(nextGig.date).getDate()}</strong></> : <CalendarPlus className="size-8" />}
              <span className="setroom-stub-bars" />
            </div>

            <div className="min-w-0">
              <span className="workspace-kicker mb-4 max-md:mb-2">
                Next Up
              </span>

              {nextGig ? (
                <>
                  <div className={nextGig.notes || nextGig.income ? "grid items-start gap-4 lg:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)] lg:gap-6" : ""}>
                    <div className="min-w-0">
                  <h2 className="text-2xl lg:text-3xl font-extrabold text-white mb-4 max-md:mb-2 wrap-anywhere max-md:text-xl">{nextGig.title}</h2>
                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 max-md:grid-cols-2 max-md:gap-2">
                    <div className="space-y-1">
                      <div className="flex items-center gap-2 text-zinc-400 text-sm max-md:text-xs">
                        <MapPin className="w-4 h-4" />
                        Venue
                      </div>
                      <p className="text-lg font-medium text-white max-md:wrap-break-word max-md:text-sm">{nextGig.venue}</p>
                    </div>
                    <div className="space-y-1">
                      <div className="flex items-center gap-2 text-zinc-400 text-sm max-md:text-xs">
                        <Clock className="w-4 h-4" />
                        Date & Time
                      </div>
                      <p className="text-lg font-medium text-white max-md:wrap-break-word max-md:text-sm">
                        {formatGigDate(nextGig.date)}
                        {nextGig.loadInTime && ` • ${formatGigLoadIn(nextGig.loadInTime)}`}
                      </p>
                    </div>
                  </div>

                    </div>
                  {(nextGig.notes || nextGig.income) && (
                    <div className="gig-nextup-notes p-4 rounded-xl bg-black/20 border border-zinc-800">
                      {nextGig.income && (
                        <p className="text-emerald-400 font-bold mb-2">{nextGig.isPaid ? "Pay received" : "Expected pay"}: {formatMYR(nextGig.income)}</p>
                      )}
                      {nextGig.notes && (
                        <div>
                          <p className="text-zinc-400 text-xs font-bold mb-1">Gig notes</p>
                          <p className="text-zinc-300 text-sm whitespace-pre-wrap wrap-anywhere">{nextGig.notes}</p>
                        </div>
                      )}
                    </div>
                  )}

                  </div>
                  <div className="mt-5 flex flex-col sm:flex-row flex-wrap items-center gap-3 w-full max-md:mt-2.5 max-md:grid max-md:grid-cols-2 max-md:items-stretch max-md:gap-2">
                    <Link href={`/dashboard/gigs/${nextGig.id}`} className="workspace-primary flex-1 lg:flex-none max-md:col-span-2 max-md:w-full">
                      {bandRole === "ADMIN" ? "Manage setlist" : "View setlist"}
                    </Link>
                    <button onClick={() => handleSyncCalendar(nextGig)} className="workspace-secondary w-full flex-1 lg:w-auto lg:flex-none">
                      Sync to calendar
                    </button>
                    <a
                      href={buildWhatsAppUrl(formatGigCallSheet(nextGig))}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="workspace-secondary w-full flex-1 lg:w-auto lg:flex-none max-md:px-2 max-md:text-xs"
                    >
                      <MessageCircle className="w-4 h-4" />
                      Share call sheet
                    </a>
                    {bandRole === "ADMIN" && (
                      <div className="ml-auto flex gap-2 w-full lg:w-auto justify-end mt-2 lg:mt-0 max-md:col-span-2 max-md:mt-0">
                        <button aria-label={`Edit ${nextGig.title}`} onClick={() => openModal(nextGig)} className="p-2.5 glass text-zinc-300 hover:text-brand-400 rounded-xl transition-colors border border-zinc-700 max-md:min-h-11 max-md:min-w-11 max-md:inline-flex max-md:items-center max-md:justify-center">
                          <Edit2 className="w-4 h-4" />
                        </button>
                        <button aria-label={`Delete ${nextGig.title}`} onClick={() => handleDeleteGig(nextGig.id)} className="p-2.5 glass text-zinc-300 hover:text-red-400 rounded-xl transition-colors border border-zinc-700 max-md:min-h-11 max-md:min-w-11 max-md:inline-flex max-md:items-center max-md:justify-center">
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    )}
                  </div>
                </>
              ) : (
                <div className="py-8 max-md:py-3">
                  <h2 className="text-2xl font-bold text-zinc-400 mb-2 max-md:text-xl">No Upcoming Gigs!</h2>
                  <p className="text-zinc-500 text-sm">Time to hit the practice room or book a new show.</p>
                </div>
              )}
            </div>
          </div>
          <section className={`gig-past-panel ${preview.cabinet}`} aria-labelledby="upcoming-gigs-preview">
            <header className={preview.faceplate}>
              <h2 id="upcoming-gigs-preview" className="text-lg font-semibold">Upcoming Gigs</h2>
              <span className={amp.dials} aria-hidden="true"><i /><i /><i /></span>
            </header>
            <div className={preview.grille}>{renderUpcomingRows(upcomingGigs.slice(0, 3))}</div>
            {upcomingGigs.length > 0 && (
              <button type="button" className="workspace-secondary w-full" onClick={() => openGigView("upcoming")}>
                View all upcoming gigs <ArrowRight aria-hidden="true" className="size-4" />
              </button>
            )}
          </section>
          <section className={`gig-past-panel ${runSheet.sheet}`} aria-labelledby="past-gigs-preview">
            <header className={runSheet.header}>
              <h2 id="past-gigs-preview" className={`${runSheet.heading} text-lg font-semibold`}>
                <span className={runSheet.icon}><ClipboardList aria-hidden="true" className="size-4" /></span>
                Past Gigs
              </h2>
            </header>
            {pastGigs.length === 0 ? (
              <p className="text-sm text-zinc-400">No past gigs yet.</p>
            ) : (
              <>
                <ol role="list" className={runSheet.rows}>
                  {pastGigs.slice(0, 3).map((gig, index) => (
                    <li key={gig.id} className={`${runSheet.row} ${preview.pastRow}`}>
                      <span aria-hidden="true" className={runSheet.number}>{String(index + 1).padStart(2, "0")}</span>
                      <PastGigSummary gig={gig} />
                    </li>
                  ))}
                </ol>
                <button type="button" className="workspace-secondary w-full" onClick={() => openGigView("past")}>
                  View all past gigs <ArrowRight aria-hidden="true" className="size-4" />
                </button>
              </>
            )}
          </section>
        </div>
      )}

      {/* Add Gig Modal */}
      {calendarPrompt && (
        <WorkspaceDialog title="Connect Google Calendar" busy={false} onDismiss={() => setCalendarPrompt(undefined)}>
          <p className="text-sm leading-relaxed text-zinc-300">
            {calendarPrompt === "connect"
              ? "Allow GigSpot to add and update gig events in the Google Calendar connected to your account."
              : "Google Calendar sync is available when you use Google to sign in. From this account, you can export individual gigs as calendar files."}
          </p>
          <div className="mt-4 flex flex-wrap justify-end gap-2">
            <button type="button" className="workspace-secondary" onClick={() => setCalendarPrompt(undefined)}>Close</button>
            {calendarPrompt === "connect" && <a href="/api/calendar/connect" className="workspace-primary">Connect Calendar</a>}
          </div>
        </WorkspaceDialog>
      )}
      {isModalOpen && (
        <WorkspaceDialog title={editingGig ? "Edit Gig" : "Schedule a gig"} busy={isSubmitting} onDismiss={() => setIsModalOpen(false)}>
            <form onSubmit={handleCreateGig} className="space-y-4">
              {error && (
                <div className="bg-red-500/10 border border-red-500/20 text-red-400 text-sm px-4 py-3 rounded-xl">
                  {error}
                </div>
              )}
              <div className="space-y-1.5">
                <label htmlFor="gigs-gig-title" className="text-xs font-medium text-zinc-300 ml-1">Gig Title</label>
                <input id="gigs-gig-title" type="text" required value={title} onChange={(e) => setTitle(e.target.value)} className="w-full glass-input rounded-xl px-4 py-2.5 text-sm outline-none max-md:min-w-0 max-md:min-h-11 max-md:max-w-full max-md:text-base" placeholder="Summer Indie Fest" />
              </div>

              <div className="grid grid-cols-2 gap-4 max-md:gap-2">
                <div className="space-y-1.5">
                  <label htmlFor="gigs-date" className="text-xs font-medium text-zinc-300 ml-1">Date</label>
                  <input id="gigs-date" type="date" required value={date} onChange={(e) => setDate(e.target.value)} className="w-full glass-input rounded-xl px-4 py-2.5 text-sm outline-none [color-scheme:dark] max-md:min-w-0 max-md:min-h-11 max-md:max-w-full max-md:text-base" />
                </div>
                <div className="space-y-1.5">
                  <label htmlFor="gigs-load-in-time-optional" className="text-xs font-medium text-zinc-300 ml-1">Load-In Time (Optional)</label>
                  <input id="gigs-load-in-time-optional" type="time" value={loadInTime} onChange={(e) => setLoadInTime(e.target.value)} className="w-full glass-input rounded-xl px-4 py-2.5 text-sm outline-none [color-scheme:dark] max-md:min-w-0 max-md:min-h-11 max-md:max-w-full max-md:text-base" />
                </div>
              </div>

              <div className="space-y-1.5">
                <label htmlFor="gigs-venue" className="text-xs font-medium text-zinc-300 ml-1">Venue</label>
                <input id="gigs-venue" type="text" required value={venue} onChange={(e) => setVenue(e.target.value)} className="w-full glass-input rounded-xl px-4 py-2.5 text-sm outline-none max-md:min-w-0 max-md:min-h-11 max-md:max-w-full max-md:text-base" placeholder="The Grand Theater" />
              </div>

              <div className="space-y-1.5">
                <label htmlFor="gigs-expected-pay" className="text-xs font-medium text-zinc-300 ml-1">Expected pay (RM, optional)</label>
                <div className="relative">
                  <span className="absolute left-4 top-1/2 -translate-y-1/2 text-zinc-400" aria-hidden="true">RM</span>
                  <input id="gigs-expected-pay" type="number" step="0.01" value={income} onChange={(e) => setIncome(e.target.value)} className="w-full glass-input rounded-xl pl-12 pr-4 py-2.5 text-sm outline-none max-md:min-w-0 max-md:min-h-11 max-md:max-w-full max-md:text-base" placeholder="0.00" />
                </div>
              </div>

              <div className="space-y-1.5">
                <label htmlFor="gigs-logistical-notes" className="text-xs font-medium text-zinc-300 ml-1">Gig notes</label>
                <textarea id="gigs-logistical-notes" rows={3} value={notes} onChange={(e) => setNotes(e.target.value)} className="w-full glass-input rounded-xl px-4 py-2.5 text-sm outline-none resize-none max-md:min-w-0 max-md:min-h-11 max-md:max-w-full max-md:text-base" placeholder="Parking around the back..." />
              </div>

              <div className="dialog-actions">
                <button type="button" onClick={() => setIsModalOpen(false)} className="workspace-secondary">
                  Cancel
                </button>
                <button type="submit" disabled={isSubmitting} className="workspace-primary">
                  {isSubmitting && <Loader2 className="w-4 h-4 animate-spin" />}
                  {editingGig ? "Update gig" : "Save gig"}
                </button>
              </div>
            </form>
        </WorkspaceDialog>
      )}
      {confirmation}
    </div>
  );
}
