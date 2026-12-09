"use client";

import { useState, useEffect, useRef } from "react";
import type { Band } from "@prisma/client";
import { Loader2, Save, Trash2, IdCard, Link2, LogOut } from "lucide-react";
import { WorkspaceDialog } from "@/components/workspace-dialog";
import toast from "react-hot-toast";
import Image from "next/image";
import identityStyles from "../profile-identity.module.css";
import { ProfileCoverPlaceholder, ProfileMediaControl, ProfileMediaControls, profileInitials } from "@/components/profile-media-controls";
import { useRouter } from "next/navigation";
import { resizeUpload } from "@/lib/resize-upload";
import { workspaceRequest } from "@/lib/workspace-requests";

export default function BandProfilePage() {
  const router = useRouter();
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);
  const [loadAttempt, setLoadAttempt] = useState(0);
  const [isSaving, setIsSaving] = useState(false);
  const [leaveOpen, setLeaveOpen] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const [canLeave, setCanLeave] = useState(false);
  const [isDisbanding, setIsDisbanding] = useState(false);
  const [isDisbandModalOpen, setIsDisbandModalOpen] = useState(false);
  const [confirmBandName, setConfirmBandName] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [role, setRole] = useState("MUSICIAN");
  const [savedBand, setSavedBand] = useState({ id: "", name: "", requiresPassword: true });

  const [formData, setFormData] = useState({
    name: "",
    description: "",
    location: "",
    genres: "",
    instagram: "",
    spotify: "",
    youtube: "",
    website: ""
  });

  const [logoPreview, setLogoPreview] = useState<string | null>(null);
  const [coverPreview, setCoverPreview] = useState<string | null>(null);

  const [removeLogo, setRemoveLogo] = useState(false);
  const [removeCover, setRemoveCover] = useState(false);

  const logoInputRef = useRef<HTMLInputElement>(null);
  const coverInputRef = useRef<HTMLInputElement>(null);
  const selectedPresets = useRef<Partial<Record<"logo" | "cover", File>>>({});

  useEffect(() => {
    const controller = new AbortController();
    workspaceRequest<{ band: Band; role: string; requiresPassword: boolean; canLeave: boolean }>(
      "/api/band/profile", "Could not load the band profile.", { signal: controller.signal },
    )
      .then(({ band, role, requiresPassword, canLeave }) => {
        if (controller.signal.aborted) return;
        setRole(role);
        setCanLeave(canLeave);
        setSavedBand({ id: band.id, name: band.name, requiresPassword });
        setFormData({
          name: band.name ?? "",
          description: band.description ?? "",
          location: band.location ?? "",
          genres: band.genres ?? "",
          instagram: band.instagram ?? "",
          spotify: band.spotify ?? "",
          youtube: band.youtube ?? "",
          website: band.website ?? "",
        });
        setLogoPreview(band.logoUrl);
        setCoverPreview(band.coverUrl);
      })
      .catch(() => { if (!controller.signal.aborted) setLoadError(true); })
      .finally(() => { if (!controller.signal.aborted) setIsLoading(false); });
    return () => controller.abort();
  }, [loadAttempt]);

  useEffect(() => () => {
    if (logoPreview?.startsWith("blob:")) URL.revokeObjectURL(logoPreview);
  }, [logoPreview]);
  useEffect(() => () => {
    if (coverPreview?.startsWith("blob:")) URL.revokeObjectURL(coverPreview);
  }, [coverPreview]);

  function chooseProfilePreset(type: "logo" | "cover", file: File) {
    selectedPresets.current[type] = file;
    if (type === "cover") {
      setCoverPreview(URL.createObjectURL(file));
      setRemoveCover(false);
    } else {
      setLogoPreview(URL.createObjectURL(file));
      setRemoveLogo(false);
    }
  }

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>, type: 'logo' | 'cover') => {
    const file = e.target.files?.[0];
    if (file) delete selectedPresets.current[type];
    if (file) {
      const url = URL.createObjectURL(file);
      if (type === 'logo') {
        setLogoPreview(url);
        setRemoveLogo(false);
      } else {
        setCoverPreview(url);
        setRemoveCover(false);
      }
    }
  };

  const handleRemoveImage = (type: 'logo' | 'cover') => {
    delete selectedPresets.current[type];
    if (type === 'logo') {
      setLogoPreview(null);
      setRemoveLogo(true);
      if (logoInputRef.current) logoInputRef.current.value = '';
    } else {
      setCoverPreview(null);
      setRemoveCover(true);
      if (coverInputRef.current) coverInputRef.current.value = '';
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (role !== "ADMIN" || isSaving) return;
    setIsSaving(true);
    const toastId = toast.loading("Saving profile...");
    try {
      const submitData = new FormData();
      Object.entries(formData).forEach(([key, value]) => submitData.append(key, value));
      const logo = selectedPresets.current.logo ?? logoInputRef.current?.files?.[0];
      const cover = selectedPresets.current.cover ?? coverInputRef.current?.files?.[0];
      if (logo) submitData.append("logoFile", await resizeUpload(logo, 512));
      if (cover) submitData.append("coverFile", await resizeUpload(cover, 1600));
      if (removeLogo) submitData.append("removeLogo", "true");
      if (removeCover) submitData.append("removeCover", "true");

      const band = await workspaceRequest<{ name: string; logoUrl: string | null; coverUrl: string | null }>(
        "/api/band/profile", "Could not save the band profile.", { method: "POST", body: submitData },
      );
      setSavedBand((current) => ({ ...current, name: band.name }));
      setLogoPreview(band.logoUrl);
      setCoverPreview(band.coverUrl);
      setRemoveLogo(false);
      setRemoveCover(false);
      if (logoInputRef.current) logoInputRef.current.value = "";
      if (coverInputRef.current) coverInputRef.current.value = "";
      selectedPresets.current = {};
      toast.success("Band profile updated.", { id: toastId });
    } catch (error) {
      toast.error(error instanceof Error && !(error instanceof TypeError) ? error.message : "Could not save the band profile.", { id: toastId });
    } finally {
      setIsSaving(false);
    }
  };

  const handleDisbandBand = async () => {
    if (isDisbanding || confirmBandName !== savedBand.name || (savedBand.requiresPassword && !confirmPassword)) return;
    setIsDisbanding(true);
    const toastId = toast.loading("Disbanding band...");
    try {
      await workspaceRequest("/api/band/profile", "Could not disband the band.", {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ bandId: savedBand.id, confirmation: confirmBandName, password: confirmPassword }),
      });
      toast.success("Band disbanded.", { id: toastId });
      setIsDisbandModalOpen(false);
      router.replace("/dashboard");
      router.refresh();
    } catch (error) {
      toast.error(error instanceof Error && !(error instanceof TypeError) ? error.message : "Could not disband the band.", { id: toastId });
    } finally {
      setIsDisbanding(false);
    }
  };

  const handleLeave = async () => {
    if (leaving || !canLeave) return;
    setLeaving(true);
    try {
      await workspaceRequest("/api/band/leave", "Could not leave the band.", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ bandId: savedBand.id }),
      });
      toast.success("You left the band.");
      setLeaveOpen(false);
      router.replace("/dashboard");
      router.refresh();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not leave the band.");
    } finally { setLeaving(false); }
  };
  if (isLoading) {
    return (
      <div className="space-y-8 animate-pulse relative pb-24 max-md:space-y-4 max-md:pb-0">
        <header className="mb-8">
          <div className="h-10 bg-zinc-800/50 rounded-lg w-64 mb-3 max-md:h-6 max-md:w-40"></div>
          <div className="h-4 bg-zinc-800/50 rounded-lg w-96 max-md:max-w-full"></div>
        </header>

        <div className="setroom-profile-form mt-8 max-md:mt-3">
          {/* Cover Photo Skeleton */}
          <div className="glass-card rounded-[2rem] border border-zinc-800/50 relative mb-8">
            <div className="h-64 md:h-80 w-full bg-zinc-800/30 rounded-[2rem] max-md:h-32"></div>
            <div className="absolute -bottom-10 left-8 md:left-12 max-md:-bottom-3 max-md:left-3">
              <div className="w-32 h-32 md:w-40 md:h-40 rounded-[2rem] bg-zinc-800/50 border-4 border-zinc-900 max-md:size-16"></div>
            </div>
          </div>

          {/* Basic Info Skeleton */}
          <div className="glass-card rounded-[2rem] p-8 md:p-10 border border-zinc-800/50 mt-16 max-md:mt-4 max-md:p-3">
            <div className="h-7 bg-zinc-800/50 rounded-lg w-48 mb-6"></div>
            <div className="space-y-6 max-md:space-y-3">
              <div className="space-y-2">
                <div className="h-3 bg-zinc-800/50 rounded w-24"></div>
                <div className="h-12 bg-zinc-800/30 rounded-xl w-full"></div>
              </div>
              <div className="space-y-2">
                <div className="h-3 bg-zinc-800/50 rounded w-32"></div>
                <div className="h-24 bg-zinc-800/30 rounded-xl w-full"></div>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                <div className="space-y-2">
                  <div className="h-3 bg-zinc-800/50 rounded w-20"></div>
                  <div className="h-12 bg-zinc-800/30 rounded-xl w-full"></div>
                </div>
                <div className="space-y-2">
                  <div className="h-3 bg-zinc-800/50 rounded w-16"></div>
                  <div className="h-12 bg-zinc-800/30 rounded-xl w-full"></div>
                </div>
              </div>
            </div>
          </div>

          {/* Social links Skeleton */}
          <div className="glass-card rounded-[2rem] p-8 md:p-10 border border-zinc-800/50 max-md:p-3">
            <div className="h-7 bg-zinc-800/50 rounded-lg w-40 mb-6"></div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              {[1, 2, 3, 4].map((i) => (
                <div key={i} className="space-y-2">
                  <div className="h-3 bg-zinc-800/50 rounded w-28"></div>
                  <div className="h-12 bg-zinc-800/30 rounded-xl w-full"></div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-8 animate-fade-in relative pb-24 max-md:space-y-4 max-md:pb-0">
      <header className="workspace-header">
        <div>
          <span className="showprint-label">Artist profile</span><h1>Band Profile</h1>
          <p>Manage your band&apos;s identity, images, and public presence.</p>
        </div>
      </header>

      {loadError ? (
        <section className="workspace-panel space-y-3" aria-label="Band profile status">
          <p role="alert">Couldn’t load the band profile.</p>
          <button type="button" className="workspace-secondary" onClick={() => {
            setLoadError(false);
            setIsLoading(true);
            setLoadAttempt((attempt) => attempt + 1);
          }}>Try again</button>
        </section>
      ) : <form onSubmit={handleSubmit} className="setroom-profile-form band-profile-form mt-8 max-md:mt-3">

        <div className={`setroom-id-cover glass-card rounded-2xl ${identityStyles.record}`} data-has-cover={coverPreview ? "true" : undefined}>
          <div className={identityStyles.sleeveHeader} aria-hidden="true"><span>Record sleeve</span><span>Side A</span></div>
          {coverPreview ? (
            <div className="setroom-profile-cover">
              <Image src={coverPreview} alt="Band cover" width={640} height={640} unoptimized className="setroom-profile-cover-photo" />
            </div>
          ) : <ProfileCoverPlaceholder />}
          <div className="setroom-profile-media-row">
            <div className="setroom-profile-identity">
            <div className="setroom-profile-thumb">
              {logoPreview ? <Image src={logoPreview} alt="Band logo" fill unoptimized className="object-cover" /> : <span className="profile-default-initials" aria-hidden="true">{profileInitials(formData.name)}</span>}
            </div>
              <div className="min-w-0">
                <span className="showprint-label">Band identity</span>
                <strong className="wrap-anywhere">{formData.name || "Your band"}</strong>
              </div>
              <span className={identityStyles.sleeveCatalog} aria-hidden="true" />
            </div>
            {role === "ADMIN" && (
              <ProfileMediaControls>
                <ProfileMediaControl label="Cover" editLabel={coverPreview ? "Change cover photo" : "Add cover photo"} removeLabel="Remove cover photo"
                  disabled={isSaving} displayName={formData.name} onPreset={(file) => chooseProfilePreset("cover", file)} onEdit={() => coverInputRef.current?.click()} onRemove={coverPreview ? () => handleRemoveImage("cover") : undefined}>
                  <input type="file" ref={coverInputRef} disabled={isSaving} onChange={(event) => handleFileChange(event, "cover")} accept="image/*" className="hidden" />
                </ProfileMediaControl>
                <ProfileMediaControl label="Logo" editLabel={logoPreview ? "Change band logo" : "Add band logo"} removeLabel="Remove band logo"
                  disabled={isSaving} displayName={formData.name} onPreset={(file) => chooseProfilePreset("logo", file)} onEdit={() => logoInputRef.current?.click()} onRemove={logoPreview ? () => handleRemoveImage("logo") : undefined}>
                  <input type="file" ref={logoInputRef} disabled={isSaving} onChange={(event) => handleFileChange(event, "logo")} accept="image/*" className="hidden" />
                </ProfileMediaControl>
              </ProfileMediaControls>
            )}
          </div>
        </div>

        <div className="setroom-profile-fields">
        {/* Basic Info */}
        <div className="setroom-field-section glass-card border p-5 md:p-7 max-md:p-3">
          <h3 className="text-xl font-bold text-white mb-6 max-md:mb-2 max-md:text-base"><IdCard aria-hidden="true" className="size-4" /> Basic Information</h3>
          <div className="space-y-6 max-md:space-y-3">
            <div className="space-y-2">
              <label htmlFor="band-profile-band-name" className="text-xs font-bold text-zinc-500 ml-1">Band Name</label>
              <input id="band-profile-band-name"
                type="text" required disabled={role !== "ADMIN"}
                value={formData.name} onChange={e => setFormData({...formData, name: e.target.value})}
                className="w-full glass-input rounded-xl px-4 py-3 text-sm text-white disabled:opacity-50 outline-none max-md:min-w-0 max-md:min-h-11 max-md:max-w-full max-md:text-base"
              />
            </div>
            <div className="space-y-2">
              <label htmlFor="band-profile-bio-description" className="text-xs font-bold text-zinc-500 ml-1">Band bio</label>
              <textarea id="band-profile-bio-description"
                rows={4} disabled={role !== "ADMIN"}
                value={formData.description} onChange={e => setFormData({...formData, description: e.target.value})}
                className="w-full glass-input rounded-xl px-4 py-3 text-sm text-white disabled:opacity-50 outline-none resize-none max-md:min-w-0 max-md:min-h-11 max-md:max-w-full max-md:text-base"
              />
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              <div className="space-y-2">
                <label htmlFor="band-profile-location" className="text-xs font-bold text-zinc-500 ml-1">Location</label>
                <input id="band-profile-location"
                  type="text" placeholder="e.g. Los Angeles, CA" disabled={role !== "ADMIN"}
                  value={formData.location} onChange={e => setFormData({...formData, location: e.target.value})}
                  className="w-full glass-input rounded-xl px-4 py-3 text-sm text-white disabled:opacity-50 outline-none max-md:min-w-0 max-md:min-h-11 max-md:max-w-full max-md:text-base"
                />
              </div>
              <div className="space-y-2">
                <label htmlFor="band-profile-genres" className="text-xs font-bold text-zinc-500 ml-1">Genres</label>
                <input id="band-profile-genres"
                  type="text" placeholder="e.g. Rock, Alternative" disabled={role !== "ADMIN"}
                  value={formData.genres} onChange={e => setFormData({...formData, genres: e.target.value})}
                  className="w-full glass-input rounded-xl px-4 py-3 text-sm text-white disabled:opacity-50 outline-none max-md:min-w-0 max-md:min-h-11 max-md:max-w-full max-md:text-base"
                />
              </div>
            </div>
          </div>
        </div>

        {/* Social links */}
        <div className="setroom-field-section band-social-panel glass-card border p-5 md:p-7 max-md:p-3">
          <h3 className="text-xl font-bold text-white mb-6 max-md:mb-2 max-md:text-base"><Link2 aria-hidden="true" className="size-4" /> Social Links</h3>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            <div className="space-y-2">
              <label htmlFor="band-profile-instagram-url" className="text-xs font-bold text-zinc-500 ml-1">Instagram URL</label>
              <input id="band-profile-instagram-url"
                type="url" placeholder="https://instagram.com/..." disabled={role !== "ADMIN"}
                value={formData.instagram} onChange={e => setFormData({...formData, instagram: e.target.value})}
                className="w-full glass-input rounded-xl px-4 py-3 text-sm text-white disabled:opacity-50 outline-none max-md:min-w-0 max-md:min-h-11 max-md:max-w-full max-md:text-base"
              />
            </div>
            <div className="space-y-2">
              <label htmlFor="band-profile-spotify-artist-url" className="text-xs font-bold text-zinc-500 ml-1">Spotify Artist URL</label>
              <input id="band-profile-spotify-artist-url"
                type="url" placeholder="https://open.spotify.com/artist/..." disabled={role !== "ADMIN"}
                value={formData.spotify} onChange={e => setFormData({...formData, spotify: e.target.value})}
                className="w-full glass-input rounded-xl px-4 py-3 text-sm text-white disabled:opacity-50 outline-none max-md:min-w-0 max-md:min-h-11 max-md:max-w-full max-md:text-base"
              />
            </div>
            <div className="space-y-2">
              <label htmlFor="band-profile-youtube-channel-url" className="text-xs font-bold text-zinc-500 ml-1">YouTube Channel URL</label>
              <input id="band-profile-youtube-channel-url"
                type="url" placeholder="https://youtube.com/..." disabled={role !== "ADMIN"}
                value={formData.youtube} onChange={e => setFormData({...formData, youtube: e.target.value})}
                className="w-full glass-input rounded-xl px-4 py-3 text-sm text-white disabled:opacity-50 outline-none max-md:min-w-0 max-md:min-h-11 max-md:max-w-full max-md:text-base"
              />
            </div>
            <div className="space-y-2">
              <label htmlFor="band-profile-website-url" className="text-xs font-bold text-zinc-500 ml-1">Website URL</label>
              <input id="band-profile-website-url"
                type="url" placeholder="https://yourband.com" disabled={role !== "ADMIN"}
                value={formData.website} onChange={e => setFormData({...formData, website: e.target.value})}
                className="w-full glass-input rounded-xl px-4 py-3 text-sm text-white disabled:opacity-50 outline-none max-md:min-w-0 max-md:min-h-11 max-md:max-w-full max-md:text-base"
              />
            </div>
          </div>

          <div className={`band-social-art ${identityStyles.bandWave}`} aria-hidden="true">
            <svg viewBox="0 0 184 56" className="band-social-wave" fill="none">
              <path d="M2 28h180" stroke="currentColor" opacity=".22" />
              <path d="M12 25v6m10-9v12m10-15v18m10-17v16m10-26v36m10-29v22m10-35v48m10-39v30m10-27v24m10-38v52m10-41v30m10-25v20m10-28v36m10-31v26m10-21v16m10-14v12m10-9v6" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
            </svg>
          </div>
          {role === "ADMIN" && <div className="hidden sm:flex justify-end mt-3"><button type="submit" className="workspace-primary w-full" disabled={isSaving}>{isSaving ? <Loader2 className="size-4 animate-spin" /> : <Save className="size-4" />} Save changes</button></div>}
        </div>

        <section className="col-span-full space-y-3 border-t border-white/10 pt-4" aria-label="Band membership">
          <div className={role === "ADMIN" ? "grid grid-cols-2 gap-3" : "grid grid-cols-1"}>
            {role === "ADMIN" && <div className="flex min-w-0 flex-col justify-between gap-3 xl:flex-row xl:items-center rounded-xl border border-red-400/25 bg-red-950/20 p-3 sm:p-4">
              <div><span className="mb-2 inline-flex size-9 items-center justify-center rounded-lg bg-red-400/10 text-red-300"><Trash2 className="size-5" aria-hidden="true" /></span><h3 className="text-sm font-bold text-red-200">Disband band</h3><p className="mt-1 text-xs text-zinc-400">Permanently delete the band and all its data.</p></div>
              <button type="button" className="workspace-secondary !border-red-400/30 !text-red-200 !px-2 w-full xl:w-auto xl:shrink-0 xl:min-w-32" disabled={isSaving} aria-haspopup="dialog" onClick={() => setIsDisbandModalOpen(true)}>Disband band</button>
            </div>}
            <div className="flex min-w-0 flex-col justify-between gap-3 xl:flex-row xl:items-center rounded-xl border border-amber-400/20 bg-amber-400/5 p-3 sm:p-4">
              <div><span className="mb-2 inline-flex size-9 items-center justify-center rounded-lg bg-amber-400/10 text-amber-300"><LogOut className="size-5" aria-hidden="true" /></span><h3 className="text-sm font-bold text-white">Leave band</h3><p className="mt-1 text-xs text-zinc-400">End your membership. The band stays intact.</p></div>
              <button type="button" className="workspace-secondary !px-2 w-full xl:w-auto xl:shrink-0 xl:min-w-32" disabled={!canLeave || isSaving} onClick={() => setLeaveOpen(true)} aria-haspopup="dialog">Leave band</button>
            </div>
            {role === "ADMIN" && <div className="col-span-2 flex items-center justify-end sm:hidden"><button type="submit" className="workspace-primary w-full sm:w-auto sm:min-w-44" disabled={isSaving}>{isSaving ? <Loader2 className="size-4 animate-spin" /> : <Save className="size-4" />} Save changes</button></div>}
          </div>
          {!canLeave && <p className="text-xs text-amber-300">You are the only admin. Make another member an admin before leaving.</p>}
        </section>
        </div>
      </form>}

      {leaveOpen && (
        <WorkspaceDialog title="Leave this band?" tone="danger" busy={leaving} onDismiss={() => setLeaveOpen(false)}>
          <div className="space-y-4">
            <p className="text-sm text-zinc-300">You will lose access to <strong className="text-white">{savedBand.name}</strong>. Its gigs, songs and other band data will remain available to its members.</p>
            <p className="rounded-lg border border-white/10 p-3 text-sm text-zinc-400">To return, you will need to join the band again.</p>
            <div className="dialog-actions">
              <button type="button" className="workspace-secondary" disabled={leaving} onClick={() => setLeaveOpen(false)}>Cancel</button>
              <button type="button" className="workspace-danger" disabled={leaving} onClick={handleLeave}>{leaving ? <Loader2 className="size-4 animate-spin" /> : <LogOut className="size-4" />} Leave band</button>
            </div>
          </div>
        </WorkspaceDialog>
      )}
      {/* Disband Confirmation Modal */}
      {isDisbandModalOpen && (
        <WorkspaceDialog title="Disband this band?" busy={isDisbanding} tone="danger" onDismiss={() => {
          setIsDisbandModalOpen(false);
          setConfirmBandName("");
          setConfirmPassword("");
        }}>
                <p className="text-zinc-300 mb-5 text-sm">
                  This action cannot be undone. This will permanently delete the <strong>{savedBand.name}</strong> band and remove all associated data.
                </p>

                <div className="space-y-4 mb-8">
                  <div className="space-y-1.5">
                    <label htmlFor="band-profile-type-the-band-name-to-confirm" className="text-xs font-bold text-zinc-500 ml-1">Type the band name to confirm</label>
                    <input id="band-profile-type-the-band-name-to-confirm"
                      type="text" required placeholder={savedBand.name}
                      value={confirmBandName} onChange={e => setConfirmBandName(e.target.value)}
                      className="w-full glass-input rounded-xl px-4 py-3 text-sm text-white outline-none max-md:min-w-0 max-md:min-h-11 max-md:max-w-full max-md:text-base"
                    />
                  </div>
                  {savedBand.requiresPassword && <div className="space-y-1.5">
                    <label htmlFor="band-profile-your-password" className="text-xs font-bold text-zinc-500 ml-1">Your Password</label>
                    <input id="band-profile-your-password"
                      type="password" required placeholder="Enter password to confirm"
                      value={confirmPassword} onChange={e => setConfirmPassword(e.target.value)}
                      className="w-full glass-input rounded-xl px-4 py-3 text-sm text-white outline-none max-md:min-w-0 max-md:min-h-11 max-md:max-w-full max-md:text-base"
                    />
                  </div>}
                </div>

                <div className="flex gap-4">
                  <button
                    onClick={() => {
                      setIsDisbandModalOpen(false);
                      setConfirmBandName("");
                      setConfirmPassword("");
                    }}
                    disabled={isDisbanding}
                    className="flex-1 py-3 px-4 glass rounded-xl font-medium text-zinc-300 hover:bg-white/10 transition-colors disabled:opacity-50"
                  >
                    Cancel
                  </button>
                  <button
                    onClick={handleDisbandBand}
                    disabled={isDisbanding || confirmBandName !== savedBand.name || (savedBand.requiresPassword && !confirmPassword)}
                    className="flex-1 py-3 px-4 bg-red-600 hover:bg-red-500 text-white rounded-xl font-bold transition-colors disabled:opacity-50 flex items-center justify-center gap-2"
                  >
                    {isDisbanding ? <Loader2 className="w-4 h-4 animate-spin" /> : <Trash2 className="w-4 h-4" />}
                    Disband band
                  </button>
                </div>
        </WorkspaceDialog>
      )}
    </div>
  );
}
