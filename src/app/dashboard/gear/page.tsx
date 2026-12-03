"use client";

import { useState, useEffect } from "react";
import { Briefcase, Plus, Loader2, X, AlertTriangle, ShieldCheck, Edit2, Trash2 } from "lucide-react";
import { motion, AnimatePresence } from "framer-motion";
import toast from "react-hot-toast";
import { WorkspaceRequestError, workspaceErrorMessage, workspaceMutation, workspaceRequest, type BandRole } from "@/lib/workspace-requests";

type GearItem = {
  id: string;
  name: string;
  type: string;
  condition: string | null;
  assignedTo: string | null;
};

export default function GearInventoryPage() {
  const [gearItems, setGearItems] = useState<GearItem[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);
  const [loadAttempt, setLoadAttempt] = useState(0);
  const [formError, setFormError] = useState("");
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingGear, setEditingGear] = useState<GearItem | null>(null);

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
      setType(item.type);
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
    if (!confirm("Delete this gear item?")) return;
    try {
      await workspaceMutation("/api/gear", "DELETE", { id }, "Could not delete the gear item. Try again.");
      refreshGear();
    } catch (error) {
      toast.error(workspaceErrorMessage(error, "Could not delete the gear item. Try again."));
    }
  };

  return (
    <div className="max-w-6xl mx-auto space-y-8 animate-fade-in relative max-md:space-y-3">
      <header className="workspace-header">
        <div>
          <h1>Gear Inventory</h1></div>
        {bandRole === "ADMIN" && (
          <motion.button 
            whileHover={{ scale: 1.05 }}
            whileTap={{ scale: 0.95 }}
            onClick={() => openModal()}
            className="workspace-primary shrink-0"
          >
            <Plus className="w-5 h-5" />
            Add Item
          </motion.button>
        )}
      </header>

      {loadError ? (
        <div className="workspace-panel">
          <p role="alert">Could not load gear.</p>
          <button type="button" className="workspace-secondary mt-3" onClick={refreshGear}>Try Again</button>
        </div>
      ) : isLoading ? (
        <div className="glass-card rounded-3xl p-6 mt-8 animate-pulse max-md:mt-0 max-md:p-3">
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4 max-md:grid-cols-2 max-md:gap-2">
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
        <div className="glass-card rounded-3xl p-6 max-md:p-3">
          {gearItems.length === 0 ? (
            <div className="text-center py-12">
              <div className="w-16 h-16 bg-zinc-900/50 rounded-2xl flex items-center justify-center mx-auto mb-4 border border-zinc-800">
                <Briefcase className="w-8 h-8 text-zinc-500" />
              </div>
              <h3 className="text-xl font-bold text-white mb-2">No Gear Logged Yet</h3>
              <p className="text-zinc-400">Add instruments, cables, and PA equipment to manage who holds what.</p>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4 max-md:grid-cols-2 max-md:gap-2">
              <AnimatePresence>
                {gearItems.map((item) => (
                  <motion.div 
                    initial={{ opacity: 0, scale: 0.95 }}
                    animate={{ opacity: 1, scale: 1 }}
                    exit={{ opacity: 0, scale: 0.9 }}
                    key={item.id} 
                    className="glass p-5 rounded-2xl border border-zinc-800/50 hover:border-amber-500/30 transition-colors group relative max-md:flex max-md:min-w-0 max-md:flex-col max-md:p-3"
                  >
                    {bandRole === "ADMIN" && (
                      <div className="absolute top-2 right-2 flex gap-1 transition-opacity max-md:static max-md:order-last max-md:mt-auto max-md:justify-end">
                        <button onClick={() => openModal(item)} className="p-1.5 rounded-lg bg-zinc-900/80 text-zinc-400 hover:text-indigo-400 max-md:min-h-11 max-md:min-w-11 max-md:inline-grid max-md:place-items-center"><Edit2 className="w-4 h-4" /></button>
                        <button onClick={() => handleDelete(item.id)} className="p-1.5 rounded-lg bg-zinc-900/80 text-zinc-400 hover:text-red-400 max-md:min-h-11 max-md:min-w-11 max-md:inline-grid max-md:place-items-center"><Trash2 className="w-4 h-4" /></button>
                      </div>
                    )}
                    <div className="flex justify-between items-start mb-3 pr-14 max-md:mb-2 max-md:pr-0">
                      <h3 className="text-lg font-bold text-zinc-100 max-md:wrap-anywhere max-md:text-sm">{item.name}</h3>
                    </div>
                    <div className="mb-4 max-md:mb-1">
                      <span className="px-2.5 py-1 rounded bg-zinc-900/80 text-xs font-semibold text-zinc-400 border border-zinc-800 max-md:inline-block max-md:max-w-full max-md:wrap-anywhere max-md:px-1.5">
                        {item.type.toLowerCase() === "pa system" ? "PA System" : item.type}
                      </span>
                    </div>
                    
                    <div className="space-y-2 mt-4 text-sm border-t border-zinc-800/50 pt-3 max-md:mt-1 max-md:pt-2 max-md:text-xs">
                      <div className="flex items-center justify-between text-zinc-400 max-md:flex-wrap max-md:gap-x-2 max-md:wrap-anywhere">
                        <span className="flex items-center gap-2">
                          {item.condition === "Needs Repair" ? <AlertTriangle className="w-4 h-4 text-red-400" /> : <ShieldCheck className="w-4 h-4 text-emerald-400" />}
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
        </div>
      )}

      {/* Add Gear Modal */}
      {isModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm animate-fade-in">
          <motion.div 
            initial={{ opacity: 0, scale: 0.95, y: 20 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            className="glass-card rounded-3xl w-full max-w-lg p-6 border border-zinc-700/50 shadow-2xl relative max-md:max-h-[calc(100dvh-1.5rem)] max-md:overflow-y-auto max-md:p-3"
          >
            <button onClick={() => setIsModalOpen(false)} className="absolute top-4 right-4 text-zinc-400 hover:text-white max-md:top-1 max-md:right-1 max-md:min-h-11 max-md:min-w-11 max-md:inline-grid max-md:place-items-center">
              <X className="w-5 h-5" />
            </button>
            <h2 className="text-2xl font-bold text-white mb-6 max-md:mb-2 max-md:text-lg max-md:pr-11">{editingGear ? "Edit Gear" : "Log New Gear"}</h2>
            
            <form onSubmit={handleAddGear} className="space-y-4">
              {formError && <p role="alert" className="text-sm text-red-300">{formError}</p>}
              <div className="space-y-1.5">
                <label className="text-xs font-medium text-zinc-300 ml-1">Item Name / Model</label>
                <input type="text" required value={name} onChange={(e) => setName(e.target.value)} className="w-full glass-input rounded-xl px-4 py-2.5 text-sm outline-none max-md:min-w-0 max-md:min-h-11 max-md:max-w-full max-md:text-base" placeholder="Fender Stratocaster" />
              </div>
              
              <div className="grid grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <label className="text-xs font-medium text-zinc-300 ml-1">Category</label>
                  <select value={type} onChange={(e) => setType(e.target.value)} className="w-full glass-input rounded-xl px-4 py-2.5 text-sm outline-none [color-scheme:dark] max-md:min-w-0 max-md:min-h-11 max-md:max-w-full max-md:text-base">
                    <option value="Instrument">Instrument</option>
                    <option value="PA System">PA System</option>
                    <option value="Cables/Misc">Cables/Misc</option>
                    <option value="Lighting">Lighting</option>
                  </select>
                </div>
                <div className="space-y-1.5">
                  <label className="text-xs font-medium text-zinc-300 ml-1">Condition</label>
                  <select value={condition} onChange={(e) => setCondition(e.target.value)} className="w-full glass-input rounded-xl px-4 py-2.5 text-sm outline-none [color-scheme:dark] max-md:min-w-0 max-md:min-h-11 max-md:max-w-full max-md:text-base">
                    <option value="Excellent">Excellent</option>
                    <option value="Good">Good</option>
                    <option value="Fair">Fair</option>
                    <option value="Needs Repair">Needs Repair</option>
                  </select>
                </div>
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-medium text-zinc-300 ml-1">Assigned Member (Optional)</label>
                <input type="text" value={assignedTo} onChange={(e) => setAssignedTo(e.target.value)} className="w-full glass-input rounded-xl px-4 py-2.5 text-sm outline-none max-md:min-w-0 max-md:min-h-11 max-md:max-w-full max-md:text-base" placeholder="Band member name" />
              </div>

              <div className="pt-4 flex gap-3">
                <button type="button" onClick={() => setIsModalOpen(false)} className="flex-1 py-3 rounded-xl font-medium text-sm text-zinc-300 glass hover:bg-white/5 transition-colors">
                  Cancel
                </button>
                <button type="submit" disabled={isSubmitting} className="flex-1 py-3 rounded-xl font-medium text-sm text-white bg-amber-600 hover:bg-amber-500 transition-colors flex items-center justify-center gap-2">
                  {isSubmitting && <Loader2 className="w-4 h-4 animate-spin" />}
                  {editingGear ? "Update Gear" : "Save Gear"}
                </button>
              </div>
            </form>
          </motion.div>
        </div>
      )}
    </div>
  );
}
