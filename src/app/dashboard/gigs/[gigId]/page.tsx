"use client";

import { use, useEffect, useState, useSyncExternalStore } from "react";
import { ArrowDown, ArrowLeft, ArrowUp, Calendar, GripVertical, ListMusic, MessageCircle, Moon, Music, NotebookPen, Play, Plus, Sun, Trash2 } from "lucide-react";
import Link from "next/link";
import { formatGigDate } from "@/lib/gig-calendar";
import { Reorder, useDragControls } from "framer-motion";
import toast from "react-hot-toast";
import { WorkspaceDialog } from "@/components/workspace-dialog";
import { SongRehearsalDetails } from "@/components/song-rehearsal-details";
import type { SongRehearsal } from "@/lib/song-rehearsal";
import { buildWhatsAppUrl, formatGigCallSheet } from "@/lib/utils";
import { matchesSongSearch, WorkspaceRequestError, workspaceErrorMessage, workspaceMutation, workspaceRequest, type BandRole } from "@/lib/workspace-requests";

const themeKey = "gigspot.gig-setlist-theme";
const themeChange = "gigspot-gig-theme-change";
let lightTheme = false;

function subscribeToGigTheme(notify: () => void) {
  window.addEventListener(themeChange, notify);
  window.addEventListener("storage", notify);
  return () => {
    window.removeEventListener(themeChange, notify);
    window.removeEventListener("storage", notify);
  };
}

function getGigTheme() {
  try { return localStorage.getItem(themeKey) === "light"; }
  catch { return lightTheme; }
}

function toggleGigTheme() {
  lightTheme = !getGigTheme();
  try { localStorage.setItem(themeKey, lightTheme ? "light" : "dark"); } catch {}
  window.dispatchEvent(new Event(themeChange));
}

type Song = SongRehearsal & { id: string; artist: string | null };
type SetlistSong = { id: string; order: number; song: Song };
type Gig = {
  id: string;
  title: string;
  date: string;
  venue: string;
  loadInTime?: string | null;
  notes?: string | null;
  setlists: { id: string; songs: SetlistSong[] }[];
};
type GigData = { gig: Gig; availableSongs: Song[] };
type SetlistState =
  | { status: "loading" | "error" | "missing" }
  | { status: "ready"; data: GigData; isAdmin: boolean };

function SetlistRow({ item, index, canEdit, busy, allowRemove, first, last, onMove, onRemove, onNotes }: {
  item: SetlistSong;
  index: number;
  canEdit: boolean;
  busy: boolean;
  allowRemove: boolean;
  first: boolean;
  last: boolean;
  onMove: (offset: number) => void;
  onRemove: () => void;
  onNotes: () => void;
}) {
  const dragControls = useDragControls();
  return (
    <Reorder.Item
      value={item}
      dragListener={false}
      dragControls={dragControls}
      className="workspace-row relative flex flex-wrap items-center gap-x-2 gap-y-1 rounded-xl border p-2"
    >
      <span aria-hidden="true" className="w-6 shrink-0 text-center text-xs tabular-nums text-zinc-400"><span className="hidden md:inline">{index + 1}</span><span className="md:hidden">{String(index + 1).padStart(2, "0")}</span></span>
      {canEdit && (
        <span
          aria-hidden="true"
          onPointerDown={(event) => {
            if (!busy) dragControls.start(event);
          }}
          className={`grid size-11 shrink-0 touch-none place-items-center rounded-lg text-zinc-400 ${busy ? "opacity-40" : "cursor-grab hover:bg-white/10 active:cursor-grabbing"}`}
        >
          <GripVertical className="size-5" />
        </span>
      )}
      <div className="min-w-24 flex-1">
        <p className="break-words text-sm font-semibold">{item.song.title}</p>
        <p className="flex flex-wrap gap-x-2 text-xs text-zinc-400">
          {item.song.key && <span>Key {item.song.key}</span>}
          {item.song.tempo !== null && <span>{item.song.tempo} BPM</span>}
        </p>
      </div>
      <div className="ml-auto flex shrink-0 items-center max-md:flex-wrap max-md:justify-end">
        {(item.song.rehearsalNotes || item.song.chordChart) && (
          <button type="button" className="workspace-icon-button" aria-label={`Rehearsal Notes for ${item.song.title}`} onClick={onNotes}><NotebookPen aria-hidden="true" className="size-4" /></button>
        )}
        {canEdit && (
          <>
            <button type="button" className="workspace-icon-button" aria-label={`Move ${item.song.title} up`} disabled={busy || first} onClick={() => onMove(-1)}><ArrowUp aria-hidden="true" className="size-4" /></button>
            <button type="button" className="workspace-icon-button" aria-label={`Move ${item.song.title} down`} disabled={busy || last} onClick={() => onMove(1)}><ArrowDown aria-hidden="true" className="size-4" /></button>
            <button type="button" className="workspace-icon-button hover:text-red-300" aria-label={`Remove ${item.song.title} from setlist`} disabled={busy || !allowRemove} onClick={onRemove}><Trash2 aria-hidden="true" className="size-4" /></button>
          </>
        )}
      </div>
    </Reorder.Item>
  );
}

export default function GigSetlistPage({ params }: { params: Promise<{ gigId: string }> }) {
  const { gigId } = use(params);
  return <GigSetlist key={gigId} gigId={gigId} />;
}

function GigSetlist({ gigId }: { gigId: string }) {
  const light = useSyncExternalStore(subscribeToGigTheme, getGigTheme, () => false);
  const [state, setState] = useState<SetlistState>({ status: "loading" });
  const [attempt, setAttempt] = useState(0);
  const [query, setQuery] = useState("");
  const [mobilePanel, setMobilePanel] = useState<"setlist" | "repertoire">("setlist");
  const [viewing, setViewing] = useState<Song>();
  const [draft, setDraft] = useState<SetlistSong[] | null>(null);
  const [pending, setPending] = useState<string | null>(null);
  const [saveStatus, setSaveStatus] = useState<"idle" | "saved" | "error">("idle");
  const endpoint = `/api/gigs/${gigId}`;

  useEffect(() => {
    const controller = new AbortController();
    const options = { signal: controller.signal };

    async function load() {
      try {
        const [data, band] = await Promise.all([
          workspaceRequest<GigData>(endpoint, "Could not load this gig.", options),
          workspaceRequest<BandRole>("/api/band/role", "Could not load your band.", options),
        ]);
        if (!controller.signal.aborted) setState({ status: "ready", data, isAdmin: band.role === "ADMIN" });
      } catch (error) {
        if (!controller.signal.aborted) {
          setState({ status: error instanceof WorkspaceRequestError && error.status === 404 ? "missing" : "error" });
        }
      }
    }

    void load();
    return () => controller.abort();
  }, [endpoint, attempt]);

  if (state.status !== "ready") {
    return (
      <section className="workspace-panel space-y-3">
        {state.status === "loading" && <p role="status" className="text-sm text-zinc-400">Loading Gig And Setlist…</p>}
        {state.status === "missing" && <h1 className="text-xl font-semibold">Gig Not Found In The Active Band</h1>}
        {state.status === "error" && (
          <>
            <p role="alert">Could not load this gig.</p>
            <button type="button" className="workspace-secondary" onClick={() => {
              setState({ status: "loading" });
              setAttempt((value) => value + 1);
            }}>Try again</button>
          </>
        )}
        {state.status !== "loading" && <Link href="/dashboard/gigs" className="block text-sm text-brand-300">Back To Gigs</Link>}
      </section>
    );
  }

  const { gig, availableSongs } = state.data;
  const { isAdmin } = state;
  const savedSetlist = gig.setlists[0];
  const savedSongs = savedSetlist?.songs ?? [];
  const songs = draft ?? savedSongs;
  const added = new Set(savedSongs.map((item) => item.song.id));
  const available = availableSongs.filter((song) => !added.has(song.id));
  const matches = available.filter((song) => matchesSongSearch(song, query));
  const busy = pending !== null;

  function updateSetlist(id: string, next: SetlistSong[]) {
    setState((current) => {
      if (current.status !== "ready") return current;
      const [firstSetlist, ...otherSetlists] = current.data.gig.setlists;
      return {
        ...current,
        data: {
          ...current.data,
          gig: { ...current.data.gig, setlists: [{ ...firstSetlist, id, songs: next }, ...otherSetlists] },
        },
      };
    });
  }

  function reorder(next: SetlistSong[]) {
    if (busy || !isAdmin) return;
    setDraft(next.every((item, index) => item.id === savedSongs[index]?.id) ? null : next);
    setSaveStatus("idle");
  }

  function move(index: number, offset: number) {
    const next = [...songs];
    const destination = index + offset;
    if (destination < 0 || destination >= next.length) return;
    [next[index], next[destination]] = [next[destination], next[index]];
    reorder(next);
  }

  async function saveOrder() {
    if (!isAdmin || busy || !draft || !savedSetlist) return;
    setPending("order");
    setSaveStatus("idle");
    const orderedSongs = draft.map((item, index) => ({ ...item, order: index + 1 }));
    try {
      await workspaceMutation(endpoint, "PUT", {
        reorderedSongs: orderedSongs.map(({ id, order }) => ({ id, order })),
      }, "Could not save setlist order.");
      updateSetlist(savedSetlist.id, orderedSongs);
      setDraft(null);
      setSaveStatus("saved");
      toast.success("Setlist order saved.");
    } catch {
      setSaveStatus("error");
      toast.error("Could not save the order. Your changes are ready to retry.");
    } finally {
      setPending(null);
    }
  }

  async function addSong(songId: string) {
    if (!isAdmin || busy || draft) return;
    setPending(songId);
    try {
      const item = await workspaceMutation<SetlistSong & { setlistId: string }>(endpoint, "POST", { songId }, "Could not add the song.");
      updateSetlist(item.setlistId, [...savedSongs, item]);
      setSaveStatus("idle");
      toast.success("Song added to the setlist.");
    } catch (error) {
      toast.error(workspaceErrorMessage(error, "Could not add the song. Please try again."));
    } finally {
      setPending(null);
    }
  }

  async function removeSong(setlistSongId: string) {
    if (!isAdmin || busy || draft || !savedSetlist) return;
    setPending(setlistSongId);
    try {
      await workspaceMutation(endpoint, "DELETE", { setlistSongId }, "Could not remove the song.");
      updateSetlist(savedSetlist.id, savedSongs.filter((item) => item.id !== setlistSongId));
      setSaveStatus("idle");
      toast.success("Song removed from the setlist.");
    } catch (error) {
      toast.error(workspaceErrorMessage(error, "Could not remove the song. Please try again."));
    } finally {
      setPending(null);
    }
  }

  return (
    <div className="gig-detail space-y-6 max-md:space-y-3" data-gig-theme={light ? "light" : "dark"}>
      <Link href="/dashboard/gigs" className="inline-flex min-h-11 items-center gap-2 rounded-lg text-sm text-zinc-300 hover:text-white">
        <ArrowLeft aria-hidden="true" className="size-4" /> Back To Gigs
      </Link>
      <header className="workspace-header workspace-header-tools-mobile">
        <div className="min-w-0">
          <h1 className="break-words">{gig.title}</h1>
          <p className="flex items-center gap-2"><Calendar aria-hidden="true" className="size-4" />{formatGigDate(gig.date)}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          {savedSetlist && savedSongs.length > 0 && !draft && (
            <>
              <Link href={`/dashboard/rehearse/stage/${encodeURIComponent(gig.id)}/${encodeURIComponent(savedSetlist.id)}?from=gig`} className="workspace-primary w-auto">
                <ListMusic aria-hidden="true" className="size-4" /> Open Stage View
              </Link>
              <Link href={`/dashboard/rehearse/${encodeURIComponent(savedSetlist.id)}?gigId=${encodeURIComponent(gig.id)}`} className="workspace-secondary">
                <Play aria-hidden="true" className="size-4" /> Practice in AR
              </Link>
            </>
          )}
          <a href={buildWhatsAppUrl(formatGigCallSheet(gig))} target="_blank" rel="noopener noreferrer" className="workspace-secondary">
            <MessageCircle aria-hidden="true" className="size-4" /> Share call sheet
          </a>
        </div>
        <button type="button" className="gig-theme-toggle workspace-secondary" onClick={toggleGigTheme}>
          {light ? <Moon aria-hidden="true" size={16} /> : <Sun aria-hidden="true" size={16} />}
          {light ? "Dark mode" : "Light mode"}
        </button>
      </header>

      <div className={`gig-detail-panels grid items-stretch gap-4 ${isAdmin ? "gig-detail-panels-editable" : ""}`}>
        {isAdmin && <div className="gig-mobile-tabs" aria-label="Gig setlist panels">
          <button type="button" aria-pressed={mobilePanel === "setlist"} aria-controls="gig-setlist-panel" onClick={() => setMobilePanel("setlist")}><ListMusic aria-hidden="true" size={16} /> Setlist <span>{songs.length}</span></button>
          <button type="button" aria-pressed={mobilePanel === "repertoire"} aria-controls="gig-repertoire-panel" onClick={() => setMobilePanel("repertoire")}><Plus aria-hidden="true" size={16} /> Add songs <span>{available.length}</span></button>
        </div>}
        <section id="gig-setlist-panel" className="workspace-panel space-y-4" aria-labelledby="setlist-title" data-mobile-active={!isAdmin || mobilePanel === "setlist"}>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 id="setlist-title" className="text-lg font-semibold"><span className="gig-setlist-emblem"><ListMusic aria-hidden="true" size={16} /></span>Gig Setlist</h2>
            <span className="text-sm text-zinc-400">{songs.length} {songs.length === 1 ? "song" : "songs"}</span>
          </div>
          {isAdmin && songs.length > 1 && (
            <p className="text-sm text-zinc-400"><span className="hidden md:inline">Drag the handles or use the arrow buttons to move songs. Save the order when you’re done.</span><span className="md:hidden">Drag or use arrows to reorder. Save when done.</span></p>
          )}
          {draft && (
            <div className="space-y-3 rounded-lg border border-brand-500/30 bg-brand-500/10 p-3">
              <p role={saveStatus === "error" ? "alert" : "status"} className="text-sm">
                {saveStatus === "error" ? "Could not save the order. Retry or discard your changes." : pending === "order" ? "Saving order…" : "Save or discard your new order before adding or removing songs."}
              </p>
              <div className="flex flex-wrap gap-2">
                <button type="button" className="workspace-primary" disabled={busy} onClick={() => void saveOrder()}>{pending === "order" ? "Saving…" : saveStatus === "error" ? "Retry save" : "Save order"}</button>
                <button type="button" className="workspace-secondary" disabled={busy} onClick={() => {
                  setDraft(null);
                  setSaveStatus("idle");
                }}>Discard changes</button>
              </div>
            </div>
          )}
          {saveStatus === "saved" && <p role="status" className="text-sm text-emerald-300">Order Saved.</p>}
          {songs.length === 0 ? (
            <div className="space-y-2 py-6 text-center">
              <Music aria-hidden="true" className="mx-auto size-7 text-brand-300" />
              <p className="font-medium">No songs in this setlist yet</p>
              <p className="text-sm text-zinc-400">{isAdmin ? "Add songs from your band’s repertoire." : "Songs will appear here when a band admin adds them."}</p>
            </div>
          ) : (
            <Reorder.Group as="ol" axis="y" values={songs} onReorder={reorder} className="space-y-2">
              {songs.map((item, index) => (
                <SetlistRow key={item.id} item={item} index={index} canEdit={isAdmin} busy={busy} allowRemove={!draft} first={index === 0} last={index === songs.length - 1} onMove={(offset) => move(index, offset)} onRemove={() => void removeSong(item.id)} onNotes={() => setViewing(item.song)} />
              ))}
            </Reorder.Group>
          )}
        </section>

        {isAdmin && (
          <section id="gig-repertoire-panel" className="workspace-panel space-y-4" aria-labelledby="setlist-picker-title" data-mobile-active={mobilePanel === "repertoire"}>
            <h2 id="setlist-picker-title" className="text-lg font-semibold"><span className="gig-setlist-emblem"><Music aria-hidden="true" size={16} /></span>Add From Repertoire</h2>
            {availableSongs.length === 0 ? (
              <p className="text-sm text-zinc-400">Your repertoire is empty. <Link href="/dashboard/repertoire" className="text-brand-300 underline">Add Songs To The Repertoire</Link></p>
            ) : available.length === 0 ? (
              <p className="text-sm text-zinc-400">All repertoire songs are in the setlist.</p>
            ) : (
              <>
                <label className="grid gap-2 text-sm font-medium">
                  <span>Search songs</span>
                  <input className="workspace-input" type="search" placeholder="Title or artist" value={query} onChange={(event) => setQuery(event.target.value)} />
                </label>
                <p role="status" className="text-sm text-zinc-400">{matches.length === 0 ? "No matching songs." : `${matches.length} ${matches.length === 1 ? "song" : "songs"} available`}</p>
                <ul className="workspace-nav max-h-[28rem] divide-y divide-zinc-800 overflow-y-auto max-md:max-h-80 max-md:overflow-y-auto">
                  {matches.map((song) => (
                    <li key={song.id} className="flex items-center justify-between gap-3 py-2">
                      <div className="min-w-0">
                        <p className="break-words text-sm font-medium">{song.title}</p>
                        {song.artist && <p className="break-words text-xs text-zinc-400">{song.artist}</p>}
                      </div>
                      <button type="button" disabled={busy || Boolean(draft)} onClick={() => void addSong(song.id)} aria-label={pending === song.id ? `Adding ${song.title}` : `Add ${song.title} to setlist`} className="workspace-icon-button bg-brand-500/15 text-brand-200"><Plus aria-hidden="true" className="size-5" /></button>
                    </li>
                  ))}
                </ul>
              </>
            )}
          </section>
        )}
      </div>
      {viewing && (
        <WorkspaceDialog title={`Rehearsal Notes · ${viewing.title}`} busy={false} wide onDismiss={() => setViewing(undefined)}>
          <SongRehearsalDetails song={viewing} />
        </WorkspaceDialog>
      )}
    </div>
  );
}
