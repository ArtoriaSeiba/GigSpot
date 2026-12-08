"use client";

import { useEffect, useState } from "react";
import { bandRoleLabel } from "@/lib/utils";
import { ArrowRight, Briefcase, Calendar, ClipboardList, MapPin, Music2, Plus, Ticket, Users } from "lucide-react";
import Link from "next/link";
import amp from "./dashboard-amp.module.css";
import runSheet from "./dashboard-run-sheet.module.css";
import { CreateBandForm } from "@/components/create-band-form";
import { switchActiveBand } from "@/lib/switch-active-band";
import { dashboardPreviewPage } from "@/lib/dashboard-preview";
import { formatGigDate } from "@/lib/gig-calendar";

type Overview = {
  hasBand: boolean;
  activeBandId?: string;
  bands: { id: string; name: string; role: string; memberCount: number }[];
  nextGigs: { id: string; bandId: string; title: string; date: string; venue: string; band: { name: string } }[];
  recentTasks: { id: string; title: string; status: string; assignedName: string | null }[];
  totalStats: { members: number; songs: number; gear: number };
};

type OverviewState =
  | { status: "loading" | "error" }
  | { status: "ready"; data: Overview; activeBandId?: string };

export default function OverviewDashboard() {
  const [overview, setOverview] = useState<OverviewState>({ status: "loading" });
  const [attempt, setAttempt] = useState(0);
  const [isCreateBandModalOpen, setIsCreateBandModalOpen] = useState(false);
  const [openTasksPage, setOpenTasksPage] = useState(1);
  const [bandsPage, setBandsPage] = useState(1);

  useEffect(() => {
    const controller = new AbortController();
    const options = { signal: controller.signal };

    async function loadOverview() {
      try {
        const response = await fetch("/api/dashboard/overview?summary=1", options);
        if (!response.ok) throw new Error("Overview request failed");
        const data: Overview = await response.json();
        if (!controller.signal.aborted) {
          setOverview({ status: "ready", data, activeBandId: data.activeBandId });
        }
      } catch {
        if (!controller.signal.aborted) setOverview({ status: "error" });
      }
    }

    void loadOverview();
    return () => controller.abort();
  }, [attempt]);

  const data = overview.status === "ready" ? overview.data : null;
  const activeBandId = overview.status === "ready" ? overview.activeBandId : undefined;
  const activeBand = data?.bands.find((band) => band.id === activeBandId);
  const nextGig = data?.nextGigs[0];
  const openTasks = data?.recentTasks ?? [];
  const tasksPreview = dashboardPreviewPage(openTasks, openTasksPage);
  const firstVisibleTask = openTasks.indexOf(tasksPreview.items[0]) + 1;
  const otherBands = (data?.bands ?? []).filter((band) => band.id !== activeBandId);
  const bandsPreview = dashboardPreviewPage(activeBand ? [activeBand, ...otherBands] : otherBands, bandsPage);

  return (
    <div className="setroom-overview space-y-5 sm:space-y-6 max-md:space-y-3">
      <header className="workspace-header workspace-header-inline-mobile">
        <div>
          <span className="showprint-label">Band Workspace</span>
          <h1>Dashboard</h1>
          {activeBand && (
            <div className="mt-1 inline-flex max-w-full items-stretch rounded-md border border-brand-300/25 bg-brand-300/8 text-brand-100">
              <span aria-hidden="true" className="grid shrink-0 place-items-center border-r border-dashed border-brand-300/30 px-2 py-1.5 text-brand-300">
                <Ticket className="size-3.5" />
              </span>
              <span className="min-w-0 wrap-anywhere px-2 py-1.5 text-xs font-semibold leading-4">{activeBand.name}</span>
            </div>
          )}
        </div>
        {data?.hasBand && (
          <Link href="/dashboard/gigs" className="workspace-secondary">
            <Calendar aria-hidden="true" className="size-4 text-brand-300" /> View gigs
          </Link>
        )}
      </header>

      {overview.status === "loading" && (
        <div role="status">
          <span className="sr-only">Loading Dashboard</span>
          <div aria-hidden="true" className="space-y-5 motion-safe:animate-pulse">
            <div className="workspace-panel h-72 max-md:h-44" />
            <div className="grid grid-cols-3 gap-3">
              <div className="workspace-panel h-24 max-md:h-16" /><div className="workspace-panel h-24 max-md:h-16" /><div className="workspace-panel h-24 max-md:h-16" />
            </div>
            <div className="workspace-panel h-48" />
          </div>
        </div>
      )}

      {overview.status === "error" && (
        <section className="workspace-panel space-y-3" aria-labelledby="dashboard-error">
          <h2 id="dashboard-error" role="alert" className="text-lg font-semibold">Couldn’t load the dashboard</h2>
          <p className="text-sm text-zinc-400">Try loading your gigs and tasks again.</p>
          <button type="button" className="workspace-primary" onClick={() => {
            setOverview({ status: "loading" });
            setAttempt((previous) => previous + 1);
          }}>Try again</button>
        </section>
      )}

      {data && !data.hasBand && <CreateBandForm />}

      {data?.hasBand && (
        <>
          <section className="setroom-overview-hero workspace-panel workspace-hero flex min-h-72 flex-col justify-center p-5 sm:p-8 lg:p-9 max-md:min-h-0 max-md:p-4!" aria-labelledby="next-gig">
            <div aria-hidden="true" className="setroom-overview-record"><span /><span /><span /></div>
            <div className="relative z-10 max-w-full space-y-4 sm:max-w-[70%] max-md:space-y-2">
              <h2 id="next-gig" className="workspace-kicker"><span aria-hidden="true" className="size-1.5 rounded-full bg-brand-300" /> Next Gig</h2>
              {nextGig ? (
                <>
                  <div>
                    <h3 className="break-words text-4xl font-bold leading-[1.05] tracking-tight sm:text-5xl lg:text-6xl max-md:text-2xl!">{nextGig.title}</h3>
                    {nextGig.bandId !== activeBandId && <p className="mt-2 break-words text-sm font-semibold text-brand-200">{nextGig.band.name}</p>}
                    <div className="mt-4 flex flex-wrap gap-x-5 gap-y-2 text-sm text-zinc-200 max-md:mt-2 max-md:gap-x-2 max-md:text-xs">
                      <time dateTime={nextGig.date} className="inline-flex items-center gap-2">
                        <Calendar aria-hidden="true" className="size-4 shrink-0 text-brand-300" />
                        {formatGigDate(nextGig.date, true)}
                      </time>
                      <span className="flex min-w-0 items-start gap-2">
                        <MapPin aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-brand-300" />
                        <span className="min-w-0 break-words">{nextGig.venue}</span>
                      </span>
                    </div>
                  </div>
                  {nextGig.bandId === activeBandId ? (
                    <Link href={`/dashboard/gigs/${nextGig.id}`} className="workspace-primary">
                      Open gig <ArrowRight aria-hidden="true" className="size-4" />
                    </Link>
                  ) : (
                    <button type="button" onClick={() => switchActiveBand(nextGig.bandId, `/dashboard/gigs/${nextGig.id}`)} className="workspace-primary">
                      Switch band and open gig <ArrowRight aria-hidden="true" className="size-4" />
                    </button>
                  )}
                </>
              ) : (
                <>
                  <h3 className="text-3xl font-bold tracking-tight sm:text-4xl max-md:text-xl!">No Upcoming Gigs</h3>
                  <Link href="/dashboard/gigs" className="workspace-primary">View gigs <ArrowRight aria-hidden="true" className="size-4" /></Link>
                </>
              )}
            </div>
          </section>

          <dl className="showprint-dashboard-stats grid grid-cols-3 gap-2.5 sm:gap-4" aria-label="Band At A Glance">
            {[
              { label: "Members", value: data.totalStats.members, icon: Users, tone: "bg-brand-400/12 text-brand-200" },
              { label: "Songs", value: data.totalStats.songs, icon: Music2, tone: "bg-cyan-400/10 text-cyan-200" },
              { label: "Gear Items", value: data.totalStats.gear, icon: Briefcase, tone: "bg-amber-400/10 text-amber-200" },
            ].map(({ label, value, icon: Icon, tone }) => (
              <div key={label} className="workspace-panel relative grid gap-2 p-3 sm:gap-1 sm:py-4 sm:pr-4 sm:pl-18 max-md:gap-1 max-md:p-2! max-md:text-center">
                <dt className="text-xs font-medium text-zinc-300 sm:text-sm max-md:text-xs!">
                  <span className={`mb-2 grid size-8 place-items-center rounded-lg sm:absolute sm:top-4 sm:left-4 sm:mb-0 sm:size-11 sm:rounded-xl max-md:static! max-md:mx-auto max-md:mb-1! max-md:size-7! ${tone}`}>
                    <Icon aria-hidden="true" className="size-4 sm:size-5" />
                  </span>
                  {label}
                </dt>
                <dd className="text-xl font-semibold leading-none tabular-nums sm:text-2xl max-md:text-lg!">{value}</dd>
              </div>
            ))}
          </dl>

          <div className="setroom-overview-details grid items-start gap-4 lg:grid-cols-[minmax(0,1.7fr)_minmax(0,1fr)] lg:gap-5">
            <section className={runSheet.sheet} aria-labelledby="dashboard-tasks">
              <header className={runSheet.header}>
                <div className={runSheet.heading}>
                  <span className={runSheet.icon}><ClipboardList aria-hidden="true" className="size-4" /></span>
                  <h2 id="dashboard-tasks" className="text-lg font-semibold tracking-tight">Open Tasks</h2>
                </div>
                <Link href="/dashboard/tasks" className="inline-flex min-h-11 items-center gap-2 rounded-lg text-sm font-medium text-brand-200 hover:text-white">
                  View tasks <ArrowRight aria-hidden="true" className="size-4" />
                </Link>
              </header>
              {openTasks.length === 0 ? (
                <p className="py-3 text-sm text-zinc-400">{activeBand?.role === "ADMIN" ? "No open tasks for this band." : "No open tasks assigned to you in this band."}</p>
              ) : (
                <ol className={runSheet.rows} start={firstVisibleTask} role="list">
                  {tasksPreview.items.map((task, index) => (
                    <li key={task.id} className={runSheet.row}>
                      <span className={runSheet.number} aria-hidden="true">{String(firstVisibleTask + index).padStart(2, "0")}</span>
                      <div className="min-w-0">
                        <p className="break-words text-sm font-semibold">{task.title}</p>
                        {task.assignedName && <p className="mt-0.5 break-words text-xs text-zinc-400">{task.assignedName}</p>}
                      </div>
                      <span className={`inline-flex shrink-0 items-center gap-1.5 rounded-full px-2 py-1 text-xs whitespace-nowrap ${task.status === "IN_PROGRESS" ? "bg-cyan-400/10 text-cyan-200" : "bg-white/7 text-zinc-300"}`}>
                        <span aria-hidden="true" className="size-1.5 rounded-full bg-current" />
                        {task.status === "IN_PROGRESS" ? "In progress" : "Pending"}
                      </span>
                    </li>
                  ))}
                </ol>
              )}
              <DashboardPager label="Open Tasks" page={tasksPreview.page} pageCount={tasksPreview.pageCount} onChange={setOpenTasksPage} />
            </section>

            <section className={amp.cabinet} aria-labelledby="my-bands">
              <header className={amp.faceplate}>
                <h2 id="my-bands">My Bands</h2>
                <span className={amp.dials} aria-hidden="true"><i /><i /><i /></span>
                <button type="button" onClick={() => setIsCreateBandModalOpen(true)} aria-label="Create Band" title="Create Band" className={amp.add}>
                  <Plus aria-hidden="true" className="size-5" />
                </button>
              </header>
              <div className={amp.grille}>
                {bandsPreview.items.length === 0 && <p className={amp.empty}>No bands yet.</p>}
                <ul className={amp.list}>
                  {bandsPreview.items.map((band) => (
                    <li key={band.id} className={amp.channel} data-active={band.id === activeBandId}>
                      <span aria-hidden="true" className={amp.channelBadge}>{band.name.charAt(0).toUpperCase()}</span>
                      <div className="min-w-0 flex-1">
                        <p className="break-words text-sm font-semibold">{band.name}</p>
                        <p className="text-xs text-zinc-400">{band.memberCount} {band.memberCount === 1 ? "member" : "members"} · {bandRoleLabel(band.role)}</p>
                      </div>
                      {band.id === activeBandId && <span className={amp.active}><i aria-hidden="true" /> Active</span>}
                    </li>
                  ))}
                </ul>
                <DashboardPager label="My Bands" page={bandsPreview.page} pageCount={bandsPreview.pageCount} onChange={setBandsPage} />
              </div>
            </section>
          </div>
        </>
      )}

      {isCreateBandModalOpen && <CreateBandForm onCancel={() => setIsCreateBandModalOpen(false)} />}
    </div>
  );
}

function DashboardPager({ label, page, pageCount, onChange }: {
  label: string;
  page: number;
  pageCount: number;
  onChange: (page: number) => void;
}) {
  if (pageCount <= 1) return null;

  return (
    <div className="mt-auto pt-4">
      <nav aria-label={label + " pages"} className="flex flex-wrap items-center justify-between gap-2 border-t border-white/10 pt-3">
        <button type="button" className="workspace-secondary" disabled={page === 1} onClick={() => onChange(page - 1)}>Previous</button>
        <span aria-live="polite" className="px-1 text-xs tabular-nums text-zinc-400">Page {page} of {pageCount}</span>
        <button type="button" className="workspace-secondary" disabled={page === pageCount} onClick={() => onChange(page + 1)}>Next</button>
      </nav>
    </div>
  );
}