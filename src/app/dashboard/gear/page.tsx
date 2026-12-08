"use client";

import { useState, useEffect } from "react";
import { Briefcase, Plus, Loader2, AlertTriangle, ShieldCheck, Edit2, Trash2 } from "lucide-react";
import { motion, AnimatePresence } from "framer-motion";
import toast from "react-hot-toast";
import { WorkspaceDialog, useWorkspaceConfirm } from "@/components/workspace-dialog";
import { WorkspaceRequestError, workspaceErrorMessage, workspaceMutation, workspaceRequest, type BandRole } from "@/lib/workspace-requests";

import styles from "./panel.module.css";

type GearItem = {
  id: string;
  name: string;
  type: string;
  condition: string | null;
  assignedTo: string | null;
};

const gearCategories = [
  { value: "Instrument", label: "Instrument" },
  { value: "PA System", label: "PA System" },
  { value: "Cables/Misc", label: "Cables & accessories" },
  { value: "Lighting", label: "Lighting" },
];

function findGearCategory(type: string) {
  const key = type.trim().toLowerCase();
  return gearCategories.find(({ value }) => value.toLowerCase() === key);
}

type GearMember = { user: { name: string | null; email: string | null } };
type GearRoster = { status: "loading" | "error" } | { status: "ready"; names: string[] };

export default function GearInventoryPage() {
  const { ask, confirmation } = useWorkspaceConfirm();
  const [gearItems, setGearItems] = useState<GearItem[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);
  const [loadAttempt, setLoadAttempt] = useState(0);
  const [formError, setFormError] = useState("");
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingGear, setEditingGear] = useState<GearItem | null>(null);
  const [roster, setRoster] = useState<GearRoster>({ status: "loading" });
  const [rosterAttempt, setRosterAttempt] = useState(0);

  // Form State
  const [name, setName] = useState("");
  const [type, setType] = useState("Instrument");
  const [condition, setCondition] = useState("Good");
  const [assignedTo, setAssignedTo] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [bandRole, setBandRole] = useState("MUSICIAN");

  const openModal = (item?: GearItem) => {
    if (item) {
      setEditingGear(item);
      setName(item.name);
      setType(findGearCategory(item.type)?.value ?? item.type);
      setCondition(item.condition || "Good");
      setAssignedTo(item.assignedTo || "");
    } else {
      setEditingGear(null);
      setName("");
      setType("Instrument");
      setCondition("Good");
      setAssignedTo("");
    }
    setFormError("");
    setRoster({ status: "loading" });
    setIsModalOpen(true);
  };

  function refreshGear() {
    setLoadError(false);
    setIsLoading(true);
    setLoadAttempt((attempt) => attempt + 1);
  }

  useEffect(() => {
    const controller = new AbortController();
    const options = { signal: controller.signal };
    const gear = workspaceRequest<GearItem[]>("/api/gear", "Could not load gear.", options).catch((error: unknown) => {
      if (error instanceof WorkspaceRequestError && error.status === 404) return [];
      throw error;
    });
    Promise.all([gear, workspaceRequest<BandRole>("/api/band/role", "Could not load band role.", options)])
      .then(([items, membership]) => {
        if (!controller.signal.aborted) {
          setGearItems(items);
          setBandRole(membership.role);
        }
      })
      .catch(() => { if (!controller.signal.aborted) setLoadError(true); })
      .finally(() => { if (!controller.signal.aborted) setIsLoading(false); });
    return () => controller.abort();
  }, [loadAttempt]);

  useEffect(() => {
    if (!isModalOpen) return;
    const controller = new AbortController();
    workspaceRequest<{ members: GearMember[] }>("/api/band/members", "Could not load band members.", { signal: controller.signal })
      .then(({ members }) => {
        if (controller.signal.aborted) return;
        const labels = members.map(({ user }) => user.name?.trim() || user.email?.trim() || "").filter(Boolean);
        setRoster({ status: "ready", names: Array.from(new Set(labels)).sort((a, b) => a.localeCompare(b)) });
      })
      .catch(() => { if (!controller.signal.aborted) setRoster({ status: "error" }); });
    return () => controller.abort();
  }, [isModalOpen, rosterAttempt]);

  const memberNames = roster.status === "ready" ? roster.names : [];

  const handleAddGear = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSubmitting) return;
    setIsSubmitting(true);
    setFormError("");
    try {
      await workspaceMutation("/api/gear", editingGear ? "PUT" : "POST", {
        id: editingGear?.id, name, type, condition, assignedTo,
      }, "Could not save the gear item. Try again.");
      setIsModalOpen(false);
      refreshGear();
    } catch (error) {
      setFormError(workspaceErrorMessage(error, "Could not save the gear item. Try again."));
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleDelete = async (id: string) => {
    if (!(await ask({ title: "Delete this gear item?", action: "Delete Item", danger: true }))) return;
    try {
      await workspaceMutation("/api/gear", "DELETE", { id }, "Could not delete the gear item. Try again.");
      refreshGear();
    } catch (error) {
      toast.error(workspaceErrorMessage(error, "Could not delete the gear item. Try again."));
    }
  };

  return (
    <div className="space-y-8 animate-fade-in relative max-md:space-y-3">
      <header className="workspace-header workspace-header-inline-mobile">
        <div>
          <span className="showprint-label">Backline</span><h1>Gear Inventory</h1></div>
        {bandRole === "ADMIN" && (
          <motion.button
            whileHover={{ scale: 1.05 }}
            whileTap={{ scale: 0.95 }}
            onClick={() => openModal()}
            className="workspace-primary shrink-0"
          >
            <Plus className="w-5 h-5" />
            Add gear
          </motion.button>
        )}
      </header>

      {loadError ? (
        <div className="workspace-panel">
          <p role="alert">Could not load gear.</p>
          <button type="button" className="workspace-secondary mt-3" onClick={refreshGear}>Try again</button>
        </div>
      ) : isLoading ? (
        <div className="glass-card rounded-3xl p-6 mt-8 animate-pulse max-md:mt-0 max-md:p-3">
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4 max-md:gap-2 min-[25rem]:max-md:grid-cols-2">
            {[1, 2, 3, 4, 5, 6].map((i) => (
              <div key={i} className="glass p-5 rounded-2xl border border-zinc-800/50 bg-zinc-900/20 max-md:min-w-0 max-md:p-3">
                <div className="h-6 w-3/4 bg-zinc-800/50 rounded-lg mb-4"></div>
                <div className="h-6 w-24 bg-zinc-800/30 rounded mb-6"></div>
                <div className="border-t border-zinc-800/30 pt-4 space-y-3">
                  <div className="flex justify-between max-md:gap-1 max-md:[&>*]:min-w-0">
                    <div className="h-4 w-20 bg-zinc-800/50 rounded"></div>
                    <div className="h-4 w-16 bg-zinc-800/30 rounded"></div>
                  </div>
                  <div className="flex justify-between max-md:gap-1 max-md:[&>*]:min-w-0">
                    <div className="h-4 w-20 bg-zinc-800/50 rounded"></div>
                    <div className="h-4 w-24 bg-zinc-800/30 rounded"></div>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      ) : (
        <section className={`workspace-panel ${styles.roadCase}`} aria-labelledby="gear-inventory-heading">
          <header className={styles.rail}>
            <h2 id="gear-inventory-heading"><Briefcase aria-hidden="true" className="size-4" /> Equipment</h2>
          </header>
          {gearItems.length === 0 ? (
            <div className="text-center py-12">
              <div className="w-16 h-16 bg-zinc-900/50 rounded-2xl flex items-center justify-center mx-auto mb-4 border border-zinc-800">
                <Briefcase className="w-8 h-8 text-zinc-500" />
              </div>
              <h3 className="text-xl font-bold text-white mb-2">No Gear Logged Yet</h3>
              <p className="text-zinc-400">Add instruments, cables, and PA equipment to manage who holds what.</p>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4 max-md:gap-2 min-[25rem]:max-md:grid-cols-2">
              <AnimatePresence>
                {gearItems.map((item, index) => (
                  <motion.div
                    initial={{ opacity: 0, scale: 0.95 }}
                    animate={{ opacity: 1, scale: 1 }}
                    exit={{ opacity: 0, scale: 0.9 }}
                    key={item.id}
                    className="setroom-roadcase border p-4 group relative flex min-w-0 flex-col max-md:p-3"
                  >
                    {bandRole === "ADMIN" && (
                      <div className="order-last mt-auto flex justify-end gap-1 pt-3">
                        <button aria-label={`Edit ${item.name}`} onClick={() => openModal(item)} className="p-1.5 rounded-lg bg-zinc-900/80 text-zinc-400 hover:text-brand-400 max-md:min-h-11 max-md:min-w-11 max-md:inline-grid max-md:place-items-center"><Edit2 className="w-4 h-4" /></button>
                        <button aria-label={`Delete ${item.name}`} onClick={() => handleDelete(item.id)} className="p-1.5 rounded-lg bg-zinc-900/80 text-zinc-400 hover:text-red-400 max-md:min-h-11 max-md:min-w-11 max-md:inline-grid max-md:place-items-center"><Trash2 className="w-4 h-4" /></button>
                      </div>
                    )}
                    <div aria-hidden="true" className="setroom-roadcase-tag"><Briefcase className="size-3.5" /> KIT {String(index + 1).padStart(2, "0")}</div>
                    <div className="mb-2 min-w-0">
                      <h3 className="text-lg font-bold text-zinc-100 max-md:wrap-anywhere max-md:text-sm">{item.name}</h3>
                    </div>
                    <div className="mb-2 max-md:mb-1">
                      <span className="px-2.5 py-1 rounded bg-zinc-900/80 text-xs font-semibold text-zinc-400 border border-zinc-800 max-md:inline-block max-md:max-w-full max-md:wrap-anywhere max-md:px-1.5">
                        {findGearCategory(item.type)?.label ?? item.type}
                      </span>
                    </div>

                    <div className="space-y-1.5 mt-2 text-sm border-t border-zinc-800/50 pt-3 max-md:mt-1 max-md:pt-2 max-md:text-xs">
                      <div className="flex items-center justify-between text-zinc-400 max-md:flex-wrap max-md:gap-x-2 max-md:wrap-anywhere">
                        <span className="flex items-center gap-2">
                          {item.condition === "Needs Repair" ? <AlertTriangle className="w-4 h-4 text-red-400" /> : <ShieldCheck className="w-4 h-4 text-zinc-300" />}
                          Condition
                        </span>
                        <span className={item.condition === "Needs Repair" ? "text-red-400 font-medium" : "text-emerald-400 font-medium"}>
                          {item.condition === "Needs Repair" ? "Needs Repair" : item.condition}
                        </span>
                      </div>
                      <div className="flex items-center justify-between text-zinc-400 max-md:flex-wrap max-md:gap-x-2 max-md:wrap-anywhere">
                        <span>Assigned To</span>
                        <span className="text-zinc-200 font-medium">{item.assignedTo || "Unassigned"}</span>
                      </div>
                    </div>
                  </motion.div>
                ))}
              </AnimatePresence>
            </div>
          )}
        </section>
      )}

      {/* Add Gear Modal */}
      {isModalOpen && (
        <WorkspaceDialog title={editingGear ? "Edit gear" : "Add gear"} busy={isSubmitting} onDismiss={() => setIsModalOpen(false)}>
            <form onSubmit={handleAddGear} className="space-y-4">
              {formError && <p role="alert" className="text-sm text-red-300">{formError}</p>}
              <div className="space-y-1.5">
                <label htmlFor="gear-name" className="text-xs font-medium text-zinc-300 ml-1">Item Name / Model</label>
                <input id="gear-name" type="text" required value={name} onChange={(e) => setName(e.target.value)} className="w-full glass-input rounded-xl px-4 py-2.5 text-sm outline-none max-md:min-w-0 max-md:min-h-11 max-md:max-w-full max-md:text-base" placeholder="Fender Stratocaster" />
              </div>

              <div className="grid grid-cols-1 gap-3 min-[26rem]:grid-cols-2 sm:gap-4">
                <div className="space-y-1.5">
                  <label htmlFor="gear-category" className="text-xs font-medium text-zinc-300 ml-1">Category</label>
                  <select id="gear-category" value={type} onChange={(e) => setType(e.target.value)} className="w-full glass-input rounded-xl px-4 py-2.5 text-sm outline-none [color-scheme:dark] max-md:min-w-0 max-md:min-h-11 max-md:max-w-full max-md:text-base">
                    {!findGearCategory(type) && <option value={type}>{type} (current)</option>}
                    {gearCategories.map(({ value, label }) => <option key={value} value={value}>{label}</option>)}
                  </select>
                </div>
                <div className="space-y-1.5">
                  <label htmlFor="gear-condition" className="text-xs font-medium text-zinc-300 ml-1">Condition</label>
                  <select id="gear-condition" value={condition} onChange={(e) => setCondition(e.target.value)} className="w-full glass-input rounded-xl px-4 py-2.5 text-sm outline-none [color-scheme:dark] max-md:min-w-0 max-md:min-h-11 max-md:max-w-full max-md:text-base">
                    <option value="Excellent">Excellent</option>
                    <option value="Good">Good</option>
                    <option value="Fair">Fair</option>
                    <option value="Needs Repair">Needs Repair</option>
                  </select>
                </div>
              </div>

              <div className="space-y-1.5">
                <label htmlFor="gear-owner" className="text-xs font-medium text-zinc-300 ml-1">Assigned Member (Optional)</label>
                <select id="gear-owner" value={assignedTo} disabled={isSubmitting || roster.status !== "ready"} onChange={(e) => setAssignedTo(e.target.value)} className="workspace-input [color-scheme:dark]">
                  <option value="">Unassigned</option>
                  {assignedTo && !memberNames.includes(assignedTo) && <option value={assignedTo}>{assignedTo} (current)</option>}
                  {memberNames.map((member) => <option key={member} value={member}>{member}</option>)}
                </select>
                {roster.status === "loading" && <p role="status" className="text-xs text-zinc-400">Loading band members…</p>}
                {roster.status === "ready" && memberNames.length === 0 && <p className="text-xs text-zinc-400">No band members to assign yet.</p>}
                {roster.status === "error" && (
                  <p role="status" className="text-xs text-zinc-300">
                    Could not load band members.{" "}
                    <button type="button" className="text-brand-200 underline" onClick={() => { setRoster({ status: "loading" }); setRosterAttempt((value) => value + 1); }}>Try again</button>
                  </p>
                )}
              </div>

              <div className="dialog-actions">
                <button type="button" disabled={isSubmitting} onClick={() => setIsModalOpen(false)} className="workspace-secondary">
                  Cancel
                </button>
                <button type="submit" disabled={isSubmitting} className="workspace-primary">
                  {isSubmitting && <Loader2 className="w-4 h-4 animate-spin" />}
                  {editingGear ? "Update gear" : "Save gear"}
                </button>
              </div>
            </form>
        </WorkspaceDialog>
      )}
      {confirmation}
    </div>
  );
}
