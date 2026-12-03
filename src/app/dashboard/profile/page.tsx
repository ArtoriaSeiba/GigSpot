"use client";

import { useState, useEffect, useRef } from "react";
import Image from "next/image";
import { bandRoleLabel } from "@/lib/utils";
import { CalendarDays, Loader2, Save, Phone, FileText, Music2, Trash2, Image as ImageIcon } from "lucide-react";
import toast from "react-hot-toast";
import { resizeUpload } from "@/lib/resize-upload";
import { workspaceRequest } from "@/lib/workspace-requests";

type Profile = {
  name: string | null;
  email: string | null;
  availability: string | null;
  phone: string | null;
  bio: string | null;
  image: string | null;
  coverImage: string | null;
  bandMembers: { bandId: string; bandRole: string; band: { name: string } }[];
};

export default function ProfilePage() {
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [loadError, setLoadError] = useState(false);
  const [loadAttempt, setLoadAttempt] = useState(0);
  const [saveError, setSaveError] = useState("");

  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [availability, setAvailability] = useState("");
  const [phone, setPhone] = useState("");
  const [bio, setBio] = useState("");
  const [bands, setBands] = useState<Profile["bandMembers"]>([]);
  const [image, setImage] = useState<string | null>(null);
  const [coverImage, setCoverImage] = useState<string | null>(null);
  const [removeAvatar, setRemoveAvatar] = useState(false);
  const [removeCover, setRemoveCover] = useState(false);
  
  const avatarInputRef = useRef<HTMLInputElement>(null);
  const coverInputRef = useRef<HTMLInputElement>(null);

  const handleImageChange = (e: React.ChangeEvent<HTMLInputElement>, type: 'avatar' | 'cover') => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (type === "avatar") {
      setImage(URL.createObjectURL(file));
      setRemoveAvatar(false);
    } else {
      setCoverImage(URL.createObjectURL(file));
      setRemoveCover(false);
    }
  };

  useEffect(() => () => {
    if (image?.startsWith("blob:")) URL.revokeObjectURL(image);
  }, [image]);
  useEffect(() => () => {
    if (coverImage?.startsWith("blob:")) URL.revokeObjectURL(coverImage);
  }, [coverImage]);

  useEffect(() => {
    const controller = new AbortController();
    workspaceRequest<Profile>("/api/profile", "Could not load your profile.", { signal: controller.signal })
      .then((data) => {
        if (controller.signal.aborted) return;
        setName(data.name ?? "");
        setEmail(data.email ?? "");
        setAvailability(data.availability ?? "");
        setPhone(data.phone ?? "");
        setBio(data.bio ?? "");
        setBands(data.bandMembers);
        setImage(data.image);
        setCoverImage(data.coverImage);
      })
      .catch(() => { if (!controller.signal.aborted) setLoadError(true); })
      .finally(() => { if (!controller.signal.aborted) setIsLoading(false); });
    return () => controller.abort();
  }, [loadAttempt]);

  function removeImage(type: "avatar" | "cover") {
    const input = type === "avatar" ? avatarInputRef.current : coverInputRef.current;
    if (input) input.value = "";
    if (type === "avatar") {
      setImage(null);
      setRemoveAvatar(true);
    } else {
      setCoverImage(null);
      setRemoveCover(true);
    }
  }

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSaving) return;
    setIsSaving(true);
    setSaveError("");
    try {
      const form = new FormData();
      Object.entries({ name, availability, phone, bio }).forEach(([key, value]) => form.set(key, value));
      const avatar = avatarInputRef.current?.files?.[0];
      const cover = coverInputRef.current?.files?.[0];
      if (avatar) form.set("avatarFile", await resizeUpload(avatar, 512));
      if (cover) form.set("coverFile", await resizeUpload(cover, 1600));
      if (removeAvatar) form.set("removeAvatar", "true");
      if (removeCover) form.set("removeCover", "true");
      const { user } = await workspaceRequest<{ user: Profile }>("/api/profile", "Could not save your profile. Try again.", { method: "PUT", body: form });
      setImage(user.image);
      setCoverImage(user.coverImage);
      setRemoveAvatar(false);
      setRemoveCover(false);
      if (avatarInputRef.current) avatarInputRef.current.value = "";
      if (coverInputRef.current) coverInputRef.current.value = "";
      toast.success("Profile updated successfully.");
    } catch (error) {
      setSaveError(error instanceof Error && !(error instanceof TypeError) ? error.message : "Could not save your profile. Try again.");
    } finally {
      setIsSaving(false);
    }
  };

  if (isLoading) {
    return (
      <div className="max-w-5xl mx-auto space-y-8 animate-pulse relative px-2 pb-24 max-md:space-y-4 max-md:px-0 max-md:pb-0">
        <header className="mb-8">
          <div className="h-10 bg-zinc-800/50 rounded-lg w-64 mb-3 max-md:h-6 max-md:w-40"></div>
          <div className="h-4 bg-zinc-800/50 rounded-lg w-96 max-md:max-w-full"></div>
        </header>

        <div className="space-y-16 mt-8 max-md:space-y-4 max-md:mt-3">
          {/* Cover Photo Skeleton */}
          <div className="glass-card rounded-[2rem] border border-zinc-800/50 relative mb-12">
            <div className="h-64 md:h-80 w-full bg-zinc-800/30 rounded-[2rem] max-md:h-32"></div>
            <div className="absolute -bottom-10 left-8 md:left-12 max-md:-bottom-3 max-md:left-3">
              <div className="w-32 h-32 md:w-40 md:h-40 rounded-[2rem] bg-zinc-800/50 border-4 border-zinc-900 max-md:size-16"></div>
            </div>
          </div>

          {/* Basic Info Skeleton */}
          <div className="glass-card rounded-[2rem] p-8 md:p-10 border border-zinc-800/50 max-md:p-3">
            <div className="h-7 bg-zinc-800/50 rounded-lg w-48 mb-6"></div>
            <div className="space-y-6 max-md:space-y-3">
              <div className="space-y-2">
                <div className="h-3 bg-zinc-800/50 rounded w-24"></div>
                <div className="h-12 bg-zinc-800/30 rounded-xl w-full"></div>
              </div>
              <div className="space-y-2">
                <div className="h-3 bg-zinc-800/50 rounded w-32"></div>
                <div className="h-12 bg-zinc-800/30 rounded-xl w-full"></div>
              </div>
            </div>
          </div>

          {/* Contact & Availability Skeleton */}
          <div className="glass-card rounded-[2rem] p-8 md:p-10 border border-zinc-800/50 max-md:p-3">
            <div className="h-7 bg-zinc-800/50 rounded-lg w-48 mb-6"></div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              <div className="space-y-2">
                <div className="h-3 bg-zinc-800/50 rounded w-24"></div>
                <div className="h-12 bg-zinc-800/30 rounded-xl w-full"></div>
              </div>
              <div className="space-y-2">
                <div className="h-3 bg-zinc-800/50 rounded w-24"></div>
                <div className="h-12 bg-zinc-800/30 rounded-xl w-full"></div>
              </div>
              <div className="space-y-2 md:col-span-2">
                <div className="h-3 bg-zinc-800/50 rounded w-36"></div>
                <div className="h-24 bg-zinc-800/30 rounded-xl w-full"></div>
              </div>
            </div>
          </div>
          
          {/* My bands Skeleton */}
          <div className="glass-card rounded-[2rem] p-8 md:p-10 border border-zinc-800/50 max-md:p-3">
            <div className="h-7 bg-zinc-800/50 rounded-lg w-32 mb-6"></div>
            <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-4">
              {[1, 2, 3].map((i) => (
                <div key={i} className="h-24 bg-zinc-800/30 rounded-2xl w-full"></div>
              ))}
            </div>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="max-w-5xl mx-auto space-y-8 animate-fade-in relative px-2 pb-24 max-md:space-y-4 max-md:px-0 max-md:pb-0">
      <header className="workspace-header">
        <div>
          <h1>My Profile</h1>
          <p>Manage your personal settings, identity, and availability.</p>
        </div>
      </header>

      {loadError ? (
        <div className="workspace-panel">
          <p role="alert">Could not load your profile.</p>
          <button type="button" className="workspace-secondary mt-3" onClick={() => {
            setLoadError(false);
            setIsLoading(true);
            setLoadAttempt((attempt) => attempt + 1);
          }}>Try Again</button>
        </div>
      ) : <form onSubmit={handleSave} className="space-y-16 mt-8 max-md:space-y-4 max-md:mt-3">
        
        {/* Cover Photo */}
        <div className="glass-card rounded-[2rem] border border-zinc-800 overflow-visible relative group mb-12">
          <div className="h-64 md:h-80 w-full bg-zinc-900 relative rounded-[2rem] overflow-hidden max-md:h-32">
            {coverImage ? (
              <Image src={coverImage} alt="Cover" fill unoptimized className="object-cover" />
            ) : (
              <div className="w-full h-full flex flex-col items-center justify-center text-zinc-600">
                <ImageIcon className="w-12 h-12 mb-2 opacity-50" />
                <span className="text-sm font-medium">No Cover Photo</span>
              </div>
            )}
            
            <div className="absolute inset-0 bg-black/60 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center gap-4 max-md:inset-auto max-md:top-2 max-md:right-2 max-md:gap-1 max-md:bg-transparent max-md:opacity-100">
              <button type="button" onClick={() => coverInputRef.current?.click()} className="px-6 py-3 bg-white/10 hover:bg-white/20 text-white rounded-xl backdrop-blur-md font-bold transition-colors max-md:min-h-11 max-md:px-3 max-md:py-2 max-md:text-xs">
                Upload Cover Photo
              </button>
              {coverImage && (
                <button type="button" disabled={isSaving} onClick={() => removeImage("cover")} className="p-3 bg-red-500/20 hover:bg-red-500/40 text-red-300 rounded-xl backdrop-blur-md transition-colors" title="Remove Cover Photo">
                  <Trash2 className="w-5 h-5" />
                </button>
              )}
              <input type="file" disabled={isSaving} ref={coverInputRef} onChange={(e) => handleImageChange(e, 'cover')} accept="image/jpeg,image/png,image/webp" className="hidden" />
            </div>
          </div>
          
          {/* Avatar overlay */}
          <div className="absolute -bottom-10 left-8 md:left-12 flex items-end max-md:-bottom-3 max-md:left-3">
            <div className="relative group/avatar">
              <div className="w-32 h-32 md:w-40 md:h-40 rounded-[2rem] bg-zinc-950 border-4 border-zinc-900 overflow-hidden relative shadow-2xl max-md:size-16 max-md:overflow-visible">
                {image ? (
                  <Image src={image} alt="Profile" fill unoptimized className="object-cover max-md:rounded-[inherit]" />
                ) : (
                  <div className="w-full h-full flex flex-col items-center justify-center text-zinc-600 bg-zinc-900 max-md:rounded-[inherit]">
                    <ImageIcon className="w-8 h-8 opacity-50" />
                  </div>
                )}
                
                <div className="absolute inset-0 bg-black/60 opacity-0 group-hover/avatar:opacity-100 transition-opacity flex flex-col items-center justify-center gap-2 max-md:inset-auto max-md:left-full max-md:bottom-0 max-md:ml-2 max-md:flex-row max-md:gap-1 max-md:bg-transparent max-md:opacity-100">
                  <button type="button" onClick={() => avatarInputRef.current?.click()} className="text-xs text-white font-bold bg-white/20 px-3 py-2 rounded-lg backdrop-blur-sm max-md:min-h-11 max-md:whitespace-nowrap">
                    Change Photo
                  </button>
                  {image && (
                    <button type="button" disabled={isSaving} onClick={() => removeImage("avatar")} className="text-xs text-red-300 font-bold bg-red-500/20 hover:bg-red-500/40 px-3 py-2 rounded-lg backdrop-blur-sm max-md:min-h-11">
                      Remove
                    </button>
                  )}
                  <input type="file" disabled={isSaving} ref={avatarInputRef} onChange={(e) => handleImageChange(e, 'avatar')} accept="image/jpeg,image/png,image/webp" className="hidden" />
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Basic Info */}
        <div className="glass-card rounded-[2rem] p-8 md:p-10 border border-zinc-800 max-md:p-3">
          <h3 className="text-xl font-bold text-white mb-6 max-md:mb-2 max-md:text-base">Basic Information</h3>
          <div className="space-y-6 max-md:space-y-3">
            <div className="space-y-2">
              <label className="text-xs font-bold text-zinc-500 ml-1">Full Name</label>
              <input 
                type="text" 
                value={name} 
                onChange={(e) => setName(e.target.value)}
                className="w-full glass-input rounded-xl px-4 py-3 text-sm text-white outline-none max-md:min-w-0 max-md:min-h-11 max-md:max-w-full max-md:text-base"
                placeholder="John Doe" 
              />
            </div>

            <div className="space-y-2">
              <label className="text-xs font-bold text-zinc-500 ml-1">Email Address</label>
              <input 
                type="email" 
                value={email} 
                disabled
                className="w-full glass-input rounded-xl px-4 py-3 text-sm text-zinc-400 outline-none opacity-50 cursor-not-allowed bg-black/20 max-md:min-w-0 max-md:min-h-11 max-md:max-w-full max-md:text-base"
              />
              <p className="text-xs text-zinc-500 ml-1">Email address is linked to your login and cannot be changed.</p>
            </div>
          </div>
        </div>

        {/* Contact & Availability */}
        <div className="glass-card rounded-[2rem] p-8 md:p-10 border border-zinc-800 max-md:p-3">
          <h3 className="text-xl font-bold text-white mb-6 max-md:mb-2 max-md:text-base">Contact & Details</h3>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            <div className="space-y-2">
              <label className="text-xs font-bold text-zinc-500 ml-1 flex items-center gap-2">
                <Phone className="w-4 h-4 text-indigo-400" /> Phone Number
              </label>
              <input 
                type="tel"
                value={phone} 
                onChange={(e) => setPhone(e.target.value)}
                className="w-full glass-input rounded-xl px-4 py-3 text-sm text-white outline-none max-md:min-w-0 max-md:min-h-11 max-md:max-w-full max-md:text-base"
                placeholder="+1 (555) 000-0000" 
              />
            </div>
            
            <div className="space-y-2">
              <label className="text-xs font-bold text-zinc-500 ml-1 flex items-center gap-2">
                <FileText className="w-4 h-4 text-indigo-400" /> Short Bio
              </label>
              <input 
                type="text"
                value={bio} 
                onChange={(e) => setBio(e.target.value)}
                className="w-full glass-input rounded-xl px-4 py-3 text-sm text-white outline-none max-md:min-w-0 max-md:min-h-11 max-md:max-w-full max-md:text-base"
                placeholder="Bassist, 10 years experience..." 
              />
            </div>
            
            <div className="space-y-2 md:col-span-2">
              <label className="text-xs font-bold text-zinc-500 ml-1 flex items-center gap-2">
                <CalendarDays className="w-4 h-4 text-emerald-400" /> My Availability Notes
              </label>
              <textarea 
                rows={3}
                value={availability} 
                onChange={(e) => setAvailability(e.target.value)}
                className="w-full glass-input rounded-xl px-4 py-3 text-sm text-white outline-none resize-none max-md:min-w-0 max-md:min-h-11 max-md:max-w-full max-md:text-base"
                placeholder="E.g., I'm usually free on weekends, but busy every Tuesday night." 
              />
            </div>
          </div>
        </div>

        {/* My bands */}
        <div className="glass-card rounded-[2rem] p-8 md:p-10 border border-zinc-800 max-md:p-3">
          <h3 className="text-xl font-bold text-white mb-6 flex items-center gap-2 max-md:mb-2 max-md:text-base">
            <Music2 className="w-5 h-5 text-cyan-400" /> My Bands
          </h3>
          {bands.length === 0 ? (
            <div className="p-6 text-center border border-dashed border-zinc-700/50 rounded-2xl">
              <p className="text-sm text-zinc-500 italic">You are not in any bands yet.</p>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-4">
              {bands.map((b) => (
                <div key={b.bandId} className="bg-zinc-900/50 hover:bg-zinc-900 rounded-2xl p-5 flex flex-col border border-zinc-800/50 transition-colors">
                  <span className="font-bold text-white text-lg">{b.band.name}</span>
                  <span className="text-xs font-bold text-indigo-400 mt-2">{bandRoleLabel(b.bandRole)}</span>
                </div>
              ))}
            </div>
          )}
        </div>

        {saveError && <p role="alert" className="text-sm text-red-300">{saveError}</p>}
        <div className="flex justify-end pt-4 max-md:sticky max-md:bottom-[calc(4rem+env(safe-area-inset-bottom))] max-md:z-10 max-md:rounded-xl max-md:border max-md:border-(--gig-stroke) max-md:bg-(--gig-surface-deep) max-md:p-2">
          <button 
            type="submit" disabled={isSaving} 
            className="workspace-primary"
          >
            {isSaving ? <Loader2 className="w-5 h-5 animate-spin" /> : <Save className="w-5 h-5" />}
            Save Profile Changes
          </button>
        </div>

      </form>}
    </div>
  );
}
