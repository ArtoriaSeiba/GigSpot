"use client";
import { WorkspaceDialog, useWorkspaceConfirm } from "@/components/workspace-dialog";

import { useState, useEffect } from "react";
import {
  Loader2,
  ShieldAlert,
  Trash2,
  Save,
  Edit2,
  MessageCircle,
  Music, UserPlus
} from "lucide-react";
import { motion, AnimatePresence } from "framer-motion";
import toast from "react-hot-toast";
import { BandLinkInvites } from "@/components/band-link-invites";
import { bandRoleLabel, buildWhatsAppUrl } from "@/lib/utils";

const instrumentIcons = [
  { icon: "🎸", label: "Guitar" },
  { icon: "🎵", label: "Bass / Note" },
  { icon: "🥁", label: "Drums" },
  { icon: "🎤", label: "Vocals" },
  { icon: "🎹", label: "Keys" },
  { icon: "🎷", label: "Horns" },
  { icon: "🎻", label: "Strings" },
  { icon: "🎧", label: "Audio" },
];

function instrumentDetails(value?: string | null) {
  const text = value?.trim() ?? "";
  const preset = instrumentIcons.find(({ icon }) => text.startsWith(icon + " "));
  return preset ? { icon: preset.icon, text: text.slice(preset.icon.length).trimStart() } : { icon: "", text };
}

function InstrumentTag({ value }: { value: string }) {
  const { icon, text } = instrumentDetails(value);
  const autoIcon = /drum|percussion/i.test(text) ? "🥁" : /bass/i.test(text) ? "🎵"
    : /guitar/i.test(text) ? "🎸" : /vocals?|sing/i.test(text) ? "🎤"
    : /keys?|piano|synth/i.test(text) ? "🎹" : "";
  return (
    <span className="inline-flex max-w-full items-center gap-1.5 rounded-lg border border-zinc-700/60 bg-zinc-800/80 px-2.5 py-1 text-xs font-medium text-zinc-200">
      {icon || autoIcon
        ? <span aria-hidden="true" className="shrink-0">{icon || autoIcon}</span>
        : <Music aria-hidden="true" className="size-3 shrink-0 text-brand-300" />}
      <span className="min-w-0 wrap-anywhere">{text}</span>
    </span>
  );
}

type Member = {
  id: string;
  userId: string;
  bandRole: "ADMIN" | "MUSICIAN";
  instrument?: string | null;
  user: {
    name: string | null;
    email: string | null;
    phone?: string | null;
  };
};

type PendingInvite = {
  id: string;
  email: string;
  role: "ADMIN" | "MUSICIAN";
};

export default function BandManagementPage() {
  const { ask, confirmation } = useWorkspaceConfirm();
  const [members, setMembers] = useState<Member[]>([]);
  const [pendingInvites, setPendingInvites] = useState<PendingInvite[]>([]);
  const [bandName, setBandName] = useState("our band");
  const [isLoading, setIsLoading] = useState(true);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [error, setError] = useState("");
  const [bandRole, setBandRole] = useState("MUSICIAN");

  // Edit member State
  const [editingMember, setEditingMember] = useState<Member | null>(null);
  const [editRole, setEditRole] = useState("MUSICIAN");
  const [editInstrument, setEditInstrument] = useState("");
  const [editIcon, setEditIcon] = useState("");
  const [isEditSubmitting, setIsEditSubmitting] = useState(false);

  const fetchMembers = async (signal?: AbortSignal) => {
    try {
      const roleRes = await fetch("/api/band/role", { signal });
      if (roleRes.ok) {
        const { role } = await roleRes.json();
        setBandRole(role);
      }

      const res = await fetch("/api/band/members", { signal });
      if (res.ok) {
        const data = await res.json();
        setMembers(Array.isArray(data.members) ? data.members : []);
        setPendingInvites(Array.isArray(data.pendingInvites) ? data.pendingInvites : []);
        if (data.bandName) setBandName(data.bandName);
      } else if (res.status === 403) {
        setError("You do not have permission to view this page. Only band admins can manage members and invites.");
      }
    } catch (e) {
      if (!signal?.aborted) console.error(e);
    } finally {
      if (!signal?.aborted) setIsLoading(false);
    }
  };

  useEffect(() => {
    const controller = new AbortController();
    void Promise.resolve().then(() => {
      if (!controller.signal.aborted) return fetchMembers(controller.signal);
    });
    return () => controller.abort();
  }, []);

  const handleRemove = async (userId: string) => {
    if (!(await ask({ title: "Remove this member?", description: "They will no longer have access to this band workspace.", action: "Remove member", danger: true }))) return;
    try {
      const res = await fetch("/api/band/members", {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ userId }),
      });
      if (res.ok) {
        fetchMembers();
        toast.success("Member removed successfully");
      } else {
        const data = await res.json();
        toast.error(data.error || "Failed to remove member");
      }
    } catch {
      toast.error("An error occurred");
    }
  };

  const handleEditSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingMember) return;
    setIsEditSubmitting(true);
    try {
      const res = await fetch("/api/band/members", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          memberId: editingMember.id,
          role: editRole,
          instrument: editInstrument.trim() ? [editIcon, editInstrument.trim()].filter(Boolean).join(" ") : null,
        }),
      });
      if (res.ok) {
        setEditingMember(null);
        fetchMembers();
        toast.success("Member updated");
      } else {
        const data = await res.json();
        toast.error(data.error || "Failed to update member");
      }
    } catch {
      toast.error("An error occurred");
    } finally {
      setIsEditSubmitting(false);
    }
  };

  const cancelInvite = async (inviteId: string) => {
    if (!(await ask({ title: "Cancel pending invite?", action: "Cancel Invite", danger: true }))) return;
    try {
      const res = await fetch("/api/band/members", {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ inviteId }),
      });
      if (res.ok) fetchMembers();
    } catch (e) {
      console.error(e);
    }
  };

  if (isLoading) {
    return (
      <div className="space-y-8 animate-pulse relative">
        <header className="flex flex-col lg:flex-row lg:items-center justify-between items-start gap-4">
          <div className="space-y-2">
            <div className="h-8 w-32 bg-zinc-800/50 rounded-lg"></div>
            <div className="hidden lg:block h-4 w-96 bg-zinc-800/50 rounded"></div>
          </div>
          <div className="h-10 w-full lg:w-40 bg-zinc-800/50 rounded-xl"></div>
        </header>

        <div className="glass-card rounded-3xl p-4 md:p-6 border border-zinc-800/50 bg-zinc-900/20">
          <div className="hidden lg:block overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-zinc-800/50">
                  <th className="pb-4 pl-2"><div className="h-4 w-24 bg-zinc-800/50 rounded"></div></th>
                  <th className="pb-4"><div className="h-4 w-32 bg-zinc-800/50 rounded"></div></th>
                  <th className="pb-4"><div className="h-4 w-16 bg-zinc-800/50 rounded"></div></th>
                  <th className="pb-4 pr-2"><div className="h-4 w-16 bg-zinc-800/50 rounded ml-auto"></div></th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-800/30">
                {[1, 2, 3].map((i) => (
                  <tr key={i}>
                    <td className="py-4 pl-2"><div className="h-5 w-32 bg-zinc-800/50 rounded"></div></td>
                    <td className="py-4"><div className="h-4 w-48 bg-zinc-800/30 rounded"></div></td>
                    <td className="py-4"><div className="h-6 w-20 bg-zinc-800/50 rounded-full"></div></td>
                    <td className="py-4 pr-2">
                      <div className="flex justify-end gap-2">
                        <div className="h-8 w-8 bg-zinc-800/50 rounded-lg"></div>
                        <div className="h-8 w-8 bg-zinc-800/50 rounded-lg"></div>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    );
  }

  if (error && members.length === 0) {
    return (
      <div className="max-w-6xl mx-auto py-12 text-center max-md:p-3">
        <ShieldAlert className="w-16 h-16 text-red-500 mx-auto mb-4" />
        <h2 className="text-2xl font-bold text-white mb-2 max-md:text-lg">Access Denied</h2>
        <p className="text-zinc-400">{error}</p>
      </div>
    );
  }

  return (
    <div className="space-y-8 animate-fade-in relative max-md:space-y-3">
      <header className="workspace-header workspace-header-inline-mobile">
        <div>
          <span className="showprint-label">Crew list</span><h1>Band Members</h1>
          <p>Manage your band members, instruments, and invite links.</p>
        </div>
        {bandRole === "ADMIN" && (
          <button
            onClick={() => setIsModalOpen(true)}
            className="workspace-primary"
          >
            <UserPlus aria-hidden="true" className="size-4" />
            Invite member
          </button>
        )}
      </header>

      <motion.div
        initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.2 }}
        className="setroom-roster glass-card rounded-2xl p-4 md:p-6 max-md:p-3"
      >
        <div className="setroom-roster-title"><span>MEMBERS</span><span>{members.length}</span></div>
        {/* Desktop Table */}
        <div className="hidden lg:block overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-zinc-800 text-zinc-400 text-sm">
                <th className="pb-4 font-medium pl-2">Name</th>
                <th className="pb-4 font-medium">Instrument</th>
                <th className="pb-4 font-medium">Contact</th>
                <th className="pb-4 font-medium">Role</th>
                <th className="pb-4 font-medium text-right pr-2">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-800/50">
              <AnimatePresence>
                {members.map((member, i) => (
                  <motion.tr
                    initial={{ opacity: 0, x: -10 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: 0.05 * i }}
                    key={member.id}
                    className="hover:bg-white/5 transition-colors group"
                  >
                    <td className="py-4 pl-2 font-bold text-zinc-200">
                      <span className="setroom-roster-no" aria-hidden="true">{String(i + 1).padStart(2, "0")}</span>
                      {member.user.name || "Unknown Musician"}
                    </td>
                    <td className="py-4">
                      {member.instrument ? (
                        <InstrumentTag value={member.instrument} />
                      ) : (
                        <span className="text-xs text-zinc-500 italic">Not Set</span>
                      )}
                    </td>
                    <td className="py-4 text-zinc-400 text-sm">
                      <div>{member.user.email}</div>
                      {member.user.phone && (
                        <div className="text-xs text-emerald-400/90 mt-0.5">{member.user.phone}</div>
                      )}
                    </td>
                    <td className="py-4">
                      <span className={`px-2.5 py-1 rounded text-xs font-bold tracking-wider ${
                        member.bandRole === "ADMIN"
                          ? "bg-red-500/10 text-red-400 border border-red-500/20"
                          : "bg-brand-500/10 text-brand-400 border border-brand-500/20"
                      }`}>
                        {bandRoleLabel(member.bandRole)}
                      </span>
                    </td>
                    <td className="py-4 text-right pr-2">
                      <div className="inline-flex items-center gap-1">
                        {member.user.phone && (
                          <a
                            href={buildWhatsAppUrl(`Hey ${member.user.name || ""}!`, member.user.phone)}
                            target="_blank"
                            rel="noopener noreferrer"
                            title="Message On WhatsApp"
                            className="text-emerald-400 hover:text-emerald-300 transition-colors p-2 rounded-lg hover:bg-emerald-500/10"
                          >
                            <MessageCircle className="w-4 h-4" />
                          </a>
                        )}
                        {bandRole === "ADMIN" && (
                          <>
                            <button
                              onClick={() => {
                                setEditingMember(member);
                                setEditRole(member.bandRole);
                                const instrument = instrumentDetails(member.instrument);
                                setEditInstrument(instrument.text);
                                setEditIcon(instrument.icon);
                              }}
                              title="Edit member"
                              className="text-zinc-500 hover:text-brand-400 transition-colors p-2 rounded-lg hover:bg-white/5"
                            >
                              <Edit2 className="w-4 h-4" />
                            </button>
                            <button
                              onClick={() => handleRemove(member.userId)}
                              title="Remove member"
                              className="text-zinc-500 hover:text-red-400 transition-colors p-2 rounded-lg hover:bg-white/5"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </>
                        )}
                      </div>
                    </td>
                  </motion.tr>
                ))}
              </AnimatePresence>
            </tbody>
          </table>
        </div>

        {/* Mobile Cards */}
        <div className="setroom-roster-compact grid gap-3 min-[42rem]:grid-cols-2 lg:hidden">
          <AnimatePresence>
            {members.map((member, i) => (
              <motion.div
                initial={{ opacity: 0, x: -10 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: 0.05 * i }}
                key={member.id}
                className="setroom-roster-pass flex min-w-0 flex-col gap-3 p-4 max-md:p-3"
              >
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="min-w-0 grow">
                    <span className="setroom-roster-no" aria-hidden="true">{String(i + 1).padStart(2, "0")}</span>
                    <h4 className="font-bold text-zinc-200 text-lg leading-tight max-md:wrap-anywhere max-md:text-base">{member.user.name || "Unknown Musician"}</h4>
                    <p className="text-sm text-zinc-400 mt-0.5 max-md:wrap-anywhere max-md:text-xs">{member.user.email}</p>
                    {member.user.phone && (
                      <p className="text-xs text-emerald-400 mt-0.5">{member.user.phone}</p>
                    )}
                  </div>
                  {member.instrument && (
                    <InstrumentTag value={member.instrument} />
                  )}
                </div>
                <div className="flex items-center justify-between pt-2 border-t border-zinc-800/50 mt-1">
                  <span className={`px-2.5 py-1 rounded text-xs font-bold tracking-wider ${
                    member.bandRole === "ADMIN"
                      ? "bg-red-500/10 text-red-400 border border-red-500/20"
                      : "bg-brand-500/10 text-brand-400 border border-brand-500/20"
                  }`}>
                    {bandRoleLabel(member.bandRole)}
                  </span>
                  <div className="flex gap-1">
                    {member.user.phone && (
                      <a
                        href={buildWhatsAppUrl(`Hey ${member.user.name || ""}!`, member.user.phone)}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-emerald-400 hover:text-emerald-300 p-2 rounded-lg hover:bg-emerald-500/10 transition-colors"
                      >
                        <MessageCircle className="w-4 h-4" />
                      </a>
                    )}
                    {bandRole === "ADMIN" && (
                      <>
                        <button
                          onClick={() => {
                            setEditingMember(member);
                            setEditRole(member.bandRole);
                            const instrument = instrumentDetails(member.instrument);
                            setEditInstrument(instrument.text);
                            setEditIcon(instrument.icon);
                          }}
                          className="text-zinc-500 hover:text-brand-400 p-2 rounded-lg hover:bg-brand-500/10 transition-colors"
                        >
                          <Edit2 className="w-4 h-4" />
                        </button>
                        <button onClick={() => handleRemove(member.userId)} className="text-zinc-500 hover:text-red-400 p-2 rounded-lg hover:bg-red-500/10 transition-colors">
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </>
                    )}
                  </div>
                </div>
              </motion.div>
            ))}
          </AnimatePresence>
        </div>
      </motion.div>

      {bandRole === "ADMIN" && pendingInvites.length > 0 && (
        <motion.div
          initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.3 }}
          className="setroom-roster glass-card rounded-2xl p-4 md:p-6 max-md:p-3"
        >
          <h2 className="text-xl md:text-2xl font-bold text-white mb-4 max-md:mb-2 max-md:text-lg">Pending Account Invites</h2>

          {/* Desktop Table */}
          <div className="hidden lg:block overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-zinc-800 text-zinc-400 text-sm">
                  <th className="pb-4 font-medium pl-2">Email</th>
                  <th className="pb-4 font-medium">Role</th>
                  <th className="pb-4 font-medium text-right pr-2">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-800/50">
                {pendingInvites.map((invite) => (
                  <tr key={invite.id} className="hover:bg-white/5 transition-colors group">
                    <td className="py-4 pl-2 text-zinc-400">{invite.email}</td>
                    <td className="py-4">
                      <span className={`px-2.5 py-1 rounded text-xs font-bold tracking-wider ${
                        invite.role === "ADMIN"
                          ? "bg-red-500/10 text-red-400 border border-red-500/20"
                          : "bg-brand-500/10 text-brand-400 border border-brand-500/20"
                      }`}>
                        {bandRoleLabel(invite.role)}
                      </span>
                    </td>
                    <td className="py-4 text-right pr-2">
                      <button onClick={() => cancelInvite(invite.id)} className="text-zinc-500 hover:text-red-400 transition-colors p-2 rounded-lg hover:bg-white/5">
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* Mobile Cards */}
          <div className="lg:hidden space-y-3 max-md:space-y-2 max-md:max-h-80 max-md:overflow-y-auto">
            {pendingInvites.map((invite) => (
              <div key={invite.id} className="setroom-roster-pass flex min-w-0 flex-col gap-3 p-4 max-md:p-3">
                <p className="text-sm font-medium text-zinc-300">{invite.email}</p>
                <div className="flex items-center justify-between pt-2 border-t border-zinc-800/50 mt-1">
                  <span className={`px-2.5 py-1 rounded text-xs font-bold tracking-wider ${
                    invite.role === "ADMIN"
                      ? "bg-red-500/10 text-red-400 border border-red-500/20"
                      : "bg-brand-500/10 text-brand-400 border border-brand-500/20"
                  }`}>
                    {bandRoleLabel(invite.role)}
                  </span>
                  <button onClick={() => cancelInvite(invite.id)} className="text-zinc-500 hover:text-red-400 p-2 rounded-lg hover:bg-red-500/10 transition-colors">
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </motion.div>
      )}

      {bandRole === "ADMIN" && (
        <BandLinkInvites bandName={bandName} open={isModalOpen} onClose={() => setIsModalOpen(false)} />
      )}

      {/* Edit Modal */}
      {editingMember && (
        <WorkspaceDialog title={"Edit member"} busy={isEditSubmitting} onDismiss={() => setEditingMember(null)}>
            <form onSubmit={handleEditSubmit} className="space-y-4">
              <div className="space-y-1.5">
                <label htmlFor="band-member-name" className="text-xs font-medium text-zinc-300 ml-1">Member Name</label>
                <input id="band-member-name" type="text" disabled value={editingMember.user.name || editingMember.user.email || ""} className="w-full glass-input rounded-xl px-4 py-2.5 text-sm outline-none opacity-50 max-md:min-w-0 max-md:min-h-11 max-md:max-w-full max-md:text-base" />
              </div>

              <div className="space-y-1.5">
                <label htmlFor="band-instrument" className="text-xs font-medium text-zinc-300 ml-1">Instrument</label>
                <input id="band-instrument"
                  type="text"
                  maxLength={185}
                  value={editInstrument}
                  onChange={(e) => setEditInstrument(e.target.value)}
                  className="w-full glass-input rounded-xl px-4 py-2.5 text-sm outline-none max-md:min-w-0 max-md:min-h-11 max-md:max-w-full max-md:text-base"
                  placeholder="e.g. lead guitar, drums, bass, vocals"
                />
              </div>

              <fieldset className="space-y-2">
                <legend className="text-xs font-medium text-zinc-300">Instrument icon</legend>
                <div className="flex flex-wrap gap-1.5" aria-label="Instrument icon choices">
                  <button type="button" className={`workspace-secondary px-2.5 ${!editIcon ? "border-brand-400 bg-brand-400/10" : ""}`}
                    aria-pressed={!editIcon} onClick={() => setEditIcon("")}>Auto</button>
                  {instrumentIcons.map(({ icon, label }) => (
                    <button key={icon} type="button" aria-label={label} title={label} aria-pressed={editIcon === icon}
                      className={`workspace-secondary size-11 p-0 ${editIcon === icon ? "border-brand-400 bg-brand-400/10" : ""}`}
                      onClick={() => setEditIcon(icon)}><span aria-hidden="true">{icon}</span></button>
                  ))}
                </div>
              </fieldset>

              <div className="space-y-1.5">
                <label htmlFor="band-access-level" className="text-xs font-medium text-zinc-300 ml-1">Access level</label>
                <select aria-describedby="band-role-help" id="band-access-level" value={editRole} onChange={(e) => setEditRole(e.target.value)} className="w-full glass-input rounded-xl px-4 py-2.5 text-sm outline-none [color-scheme:dark] max-md:min-w-0 max-md:min-h-11 max-md:max-w-full max-md:text-base">
                  <option value="MUSICIAN">Musician</option>
                  <option value="ADMIN">Admin</option>
                </select>
                <p id="band-role-help" className="text-xs leading-relaxed text-zinc-400">Admins manage the band workspace and members. Musicians can view band information and update their assigned tasks.</p>
              </div>

              <div className="dialog-actions">
                <button type="button" onClick={() => setEditingMember(null)} className="workspace-secondary">
                  Cancel
                </button>
                <button type="submit" disabled={isEditSubmitting} className="workspace-primary">
                  {isEditSubmitting ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
                  Save changes
                </button>
              </div>
            </form>
        </WorkspaceDialog>
      )}
      {confirmation}
    </div>
  );
}
