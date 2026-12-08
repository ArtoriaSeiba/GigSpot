"use client";

import { useState, useEffect, useRef } from "react";
import Image from "next/image";
import identityStyles from "../profile-identity.module.css";
import { ProfileCoverPlaceholder, ProfileMediaControl, ProfileMediaControls, profileInitials } from "@/components/profile-media-controls";
import { bandRoleLabel } from "@/lib/utils";
import { CalendarDays, Loader2, Save, Phone, FileText, Music2, IdCard, Contact } from "lucide-react";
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
  const selectedPresets = useRef<Partial<Record<"avatar" | "cover", File>>>({});

  function chooseProfilePreset(type: "avatar" | "cover", file: File) {
    selectedPresets.current[type] = file;
    if (type === "cover") {
      setCoverImage(URL.createObjectURL(file));
      setRemoveCover(false);
    } else {
      setImage(URL.createObjectURL(file));
      setRemoveAvatar(false);
    }
  }

  const handleImageChange = (e: React.ChangeEvent<HTMLInputElement>, type: 'avatar' | 'cover') => {
    const file = e.target.files?.[0];
    if (file) delete selectedPresets.current[type];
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
    delete selectedPresets.current[type];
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
      const avatar = selectedPresets.current.avatar ?? avatarInputRef.current?.files?.[0];
      const cover = selectedPresets.current.cover ?? coverInputRef.current?.files?.[0];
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
      selectedPresets.current = {};
      toast.success("Profile updated successfully.");
    } catch (error) {
      setSaveError(error instanceof Error && !(error instanceof TypeError) ? error.message : "Could not save your profile. Try again.");
    } finally {
      setIsSaving(false);
    }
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
    <div className="space-y-8 animate-fade-in relative pb-24 max-md:space-y-4 max-md:pb-0">
      <header className="workspace-header">
        <div>
          <span className="showprint-label">Your pass</span><h1>My Profile</h1>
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
          }}>Try again</button>
        </div>
      ) : <form onSubmit={handleSave} className="setroom-profile-form personal-profile-form mt-8 max-md:mt-3">

        <div className={`setroom-id-cover glass-card rounded-2xl ${identityStyles.pass}`} data-has-cover={coverImage ? "true" : undefined}>
          <div className={identityStyles.passHeader} aria-hidden="true" />
          {coverImage ? (
            <div className="setroom-profile-cover">
              <Image src={coverImage} alt="Profile cover" width={640} height={640} unoptimized className="setroom-profile-cover-photo" />
            </div>
          ) : <ProfileCoverPlaceholder />}
          <div className="setroom-profile-media-row">
            <div className="setroom-profile-identity">
            <div className="setroom-profile-thumb">
              {image ? <Image src={image} alt="Profile photo" fill unoptimized className="object-cover" /> : <span className="profile-default-initials" aria-hidden="true">{profileInitials(name)}</span>}
            </div>
              <div className="min-w-0">
                <span className="showprint-label">Member pass</span>
                <strong className="wrap-anywhere">{name || "Your profile"}</strong>
              </div>
            </div>

              <ProfileMediaControls>
                <ProfileMediaControl label="Cover" editLabel={coverImage ? "Change cover photo" : "Add cover photo"} removeLabel="Remove cover photo"
                  disabled={isSaving} displayName={name} onPreset={(file) => chooseProfilePreset("cover", file)} onEdit={() => coverInputRef.current?.click()} onRemove={coverImage ? () => removeImage("cover") : undefined}>
                  <input type="file" ref={coverInputRef} disabled={isSaving} onChange={(event) => handleImageChange(event, "cover")} accept="image/jpeg,image/png,image/webp" className="hidden" />
                </ProfileMediaControl>
                <ProfileMediaControl label="Photo" editLabel={image ? "Change profile photo" : "Add profile photo"} removeLabel="Remove profile photo"
                  disabled={isSaving} displayName={name} onPreset={(file) => chooseProfilePreset("avatar", file)} onEdit={() => avatarInputRef.current?.click()} onRemove={image ? () => removeImage("avatar") : undefined}>
                  <input type="file" ref={avatarInputRef} disabled={isSaving} onChange={(event) => handleImageChange(event, "avatar")} accept="image/jpeg,image/png,image/webp" className="hidden" />
                </ProfileMediaControl>
              </ProfileMediaControls>

          </div>
        </div>

        <div className="setroom-profile-fields">
        {/* Basic Info */}
        <div className="setroom-field-section glass-card border p-5 md:p-7 max-md:p-3">
          <h3 className="text-xl font-bold text-white mb-6 max-md:mb-2 max-md:text-base"><IdCard aria-hidden="true" className="size-4" /> Basic Information</h3>
          <div className="space-y-6 max-md:space-y-3">
            <div className="space-y-2">
              <label htmlFor="profile-full-name" className="text-xs font-bold text-zinc-500 ml-1">Full Name</label>
              <input id="profile-full-name"
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="w-full glass-input rounded-xl px-4 py-3 text-sm text-white outline-none max-md:min-w-0 max-md:min-h-11 max-md:max-w-full max-md:text-base"
                placeholder="John Doe"
              />
            </div>

            <div className="space-y-2">
              <label htmlFor="profile-email-address" className="text-xs font-bold text-zinc-500 ml-1">Email Address</label>
              <input id="profile-email-address"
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
        <div className="setroom-field-section glass-card border p-5 md:p-7 max-md:p-3">
          <h3 className="text-xl font-bold text-white mb-6 max-md:mb-2 max-md:text-base"><Contact aria-hidden="true" className="size-4" /> Contact & Details</h3>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            <div className="space-y-2">
              <label className="text-xs font-bold text-zinc-500 ml-1 flex items-center gap-2">
                <Phone className="w-4 h-4 text-brand-400" /> Phone Number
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
                <FileText className="w-4 h-4 text-brand-400" /> Short Bio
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
                <CalendarDays className="w-4 h-4 text-emerald-400" /> Availability notes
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
        <section className={`setroom-field-section setroom-profile-bands glass-card border p-5 md:p-7 max-md:p-3 ${identityStyles.roster}`} aria-labelledby="profile-bands-title">
          <h3 id="profile-bands-title" className="text-xl font-bold mb-4 max-md:mb-3 max-md:text-base">
            <Music2 aria-hidden="true" className="size-4" /> My Bands
            <span className={identityStyles.rosterCount}>{bands.length} {bands.length === 1 ? "band" : "bands"}</span>
          </h3>
          {bands.length === 0 ? (
            <p className="p-4 text-sm text-zinc-400">You are not in any bands yet.</p>
          ) : (
            <ul className={identityStyles.rosterList} role="list">
              {bands.map((b, index) => (
                <li key={b.bandId} className={identityStyles.rosterRow}>
                  <span className={identityStyles.rosterNumber} aria-hidden="true">{String(index + 1).padStart(2, "0")}</span>
                  <span className="min-w-0 wrap-anywhere text-sm font-semibold text-white">{b.band.name}</span>
                  <span className={identityStyles.rosterRole}>{bandRoleLabel(b.bandRole)}</span>
                </li>
              ))}
            </ul>
          )}
        </section>

        {saveError && <p role="alert" className="text-sm text-red-300">{saveError}</p>}
        <div className="flex justify-end pt-4 setroom-save-actions max-md:pt-2">
          <button
            type="submit" disabled={isSaving}
            className="workspace-primary"
          >
            {isSaving ? <Loader2 className="w-5 h-5 animate-spin" /> : <Save className="w-5 h-5" />}
            Save changes
          </button>
        </div>

        </div>
      </form>}
    </div>
  );
}
