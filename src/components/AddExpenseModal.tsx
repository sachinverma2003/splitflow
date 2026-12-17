"use client";

import React, { useState, useMemo } from "react";
import {
  X,
  Receipt,
  Check,
  Percent,
  Divide,
  Scale,
  IndianRupee,
  Sparkles,
  Users,
  FileText,
} from "lucide-react";
import { SplitType, calculateSplits } from "@/lib/settlement-engine";
import { useToast } from "./Toast";

interface Member {
  id: string;
  name: string;
  upiId?: string | null;
  phone?: string | null;
  isVirtual: boolean;
}

export interface ExpenseDraft {
  id?: string;
  title: string;
  amount: number;
  category: string;
  payerId: string;
  payers?: { memberId: string; amountPaid: number }[];
  splitType: SplitType;
  notes?: string | null;
  splits?: { memberId: string; amountOwed: number; shareValue?: number | null }[];
}

interface AddExpenseModalProps {
  isOpen: boolean;
  onClose: () => void;
  groupSlug: string;
  members: Member[];
  activeMemberId?: string | null;
  initialDraft?: ExpenseDraft | null;
  onExpenseAdded: () => void;
}

const CATEGORIES = [
  { id: "Food", name: "Food & Dining", emoji: "🍽️" },
  { id: "Travel", name: "Travel & Transport", emoji: "🚕" },
  { id: "Stay", name: "Stay & Villa", emoji: "🏨" },
  { id: "Drinks", name: "Drinks & Party", emoji: "🍸" },
  { id: "Activities", name: "Activities", emoji: "🏖️" },
  { id: "Shopping", name: "Shopping", emoji: "🛍️" },
  { id: "General", name: "General Expense", emoji: "📦" },
];

export function AddExpenseModal({
  isOpen,
  onClose,
  groupSlug,
  members,
  activeMemberId = null,
  initialDraft = null,
  onExpenseAdded,
}: AddExpenseModalProps) {
  const defaultPayer =
    initialDraft?.payerId && members.some((m) => m.id === initialDraft.payerId)
      ? initialDraft.payerId
      : activeMemberId && members.some((m) => m.id === activeMemberId)
      ? activeMemberId
      : members[0]?.id || "";

  const [title, setTitle] = useState(initialDraft?.title || "");
  const [amountStr, setAmountStr] = useState(
    initialDraft?.amount ? initialDraft.amount.toString() : ""
  );
  const [category, setCategory] = useState(initialDraft?.category || "Food");
  const [notes, setNotes] = useState(initialDraft?.notes || "");
  const [payerId, setPayerId] = useState(defaultPayer);
  const [isMultiPayer, setIsMultiPayer] = useState(
    Boolean(initialDraft?.payers && initialDraft.payers.length > 1)
  );
  const [multiPayerValues, setMultiPayerValues] = useState<Record<string, string>>(() => {
    const init: Record<string, string> = {};
    if (initialDraft?.payers && initialDraft.payers.length > 0) {
      initialDraft.payers.forEach((p) => {
        init[p.memberId] = p.amountPaid.toString();
      });
    }
    return init;
  });

  const [splitType, setSplitType] = useState<SplitType>(initialDraft?.splitType || "EQUAL");

  const [selectedMemberIds, setSelectedMemberIds] = useState<string[]>(() => {
    if (initialDraft?.splits && initialDraft.splits.length > 0) {
      const positiveIds = initialDraft.splits
        .filter((s) => s.amountOwed > 0)
        .map((s) => s.memberId)
        .filter((id) => members.some((m) => m.id === id));
      if (positiveIds.length > 0) return positiveIds;
      const allSplitIds = initialDraft.splits
        .map((s) => s.memberId)
        .filter((id) => members.some((m) => m.id === id));
      if (allSplitIds.length > 0) return allSplitIds;
    }
    return members.map((m) => m.id);
  });

  const [exactValues, setExactValues] = useState<Record<string, string>>(() => {
    const init: Record<string, string> = {};
    if (initialDraft?.splitType === "EXACT" && initialDraft.splits) {
      initialDraft.splits.forEach((s) => {
        init[s.memberId] = s.amountOwed.toString();
      });
    }
    return init;
  });

  const [pctValues, setPctValues] = useState<Record<string, string>>(() => {
    const init: Record<string, string> = {};
    if (initialDraft?.splitType === "PERCENTAGE" && initialDraft.splits) {
      initialDraft.splits.forEach((s) => {
        init[s.memberId] = (s.shareValue ?? 0).toString();
      });
    }
    return init;
  });

  const [shareValues, setShareValues] = useState<Record<string, string>>(() => {
    const init: Record<string, string> = {};
    members.forEach((m) => {
      init[m.id] = "1";
    });
    if (initialDraft?.splits && initialDraft.splits.length > 0) {
      members.forEach((m) => {
        const found = initialDraft.splits?.find((s) => s.memberId === m.id);
        if (initialDraft.splitType === "SHARES") {
          init[m.id] = found ? (found.shareValue ?? 0).toString() : "0";
        } else {
          init[m.id] = found && found.amountOwed > 0 ? "1" : "0";
        }
      });
    }
    return init;
  });

  const [date, setDate] = useState(() => {
    const d = new Date();
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, "0");
    const day = String(d.getDate()).padStart(2, "0");
    return `${y}-${m}-${day}`;
  });
  const [isSubmitting, setIsSubmitting] = useState(false);
  const { toast } = useToast();

  const parsedAmount = useMemo(() => {
    const val = parseFloat(amountStr);
    return Number.isNaN(val) || val <= 0 ? 0 : val;
  }, [amountStr]);

  const toggleMemberSelection = (id: string) => {
    setSelectedMemberIds((prev) => {
      if (prev.includes(id)) {
        if (prev.length === 1) return prev;
        return prev.filter((mId) => mId !== id);
      }
      return [...prev, id];
    });
  };

  const selectAllMembers = () => {
    setSelectedMemberIds(members.map((m) => m.id));
  };

  const handleToggleMultiPayer = () => {
    if (!isMultiPayer && parsedAmount > 0 && Object.keys(multiPayerValues).length === 0) {
      setMultiPayerValues({ [payerId]: parsedAmount.toFixed(2) });
    }
    setIsMultiPayer((prev) => !prev);
  };

  const multiPayerList = useMemo(() => {
    if (!isMultiPayer) return [];
    return members
      .map((m) => ({
        memberId: m.id,
        amountPaid: parseFloat(multiPayerValues[m.id] || "0") || 0,
      }))
      .filter((p) => p.amountPaid > 0);
  }, [isMultiPayer, members, multiPayerValues]);

  const multiPayerValidation = useMemo(() => {
    if (!isMultiPayer) return { isValid: true, message: "" };
    if (parsedAmount <= 0) return { isValid: false, message: "Enter total amount first" };
    const sum = multiPayerList.reduce((acc, p) => acc + p.amountPaid, 0);
    const diff = Math.round((parsedAmount - sum) * 100) / 100;
    if (Math.abs(diff) > 0.05) {
      return {
        isValid: false,
        message: diff > 0 ? `₹${diff.toFixed(2)} left to assign to payers` : `₹${Math.abs(diff).toFixed(2)} over total paid`,
      };
    }
    if (multiPayerList.length === 0) {
      return { isValid: false, message: "Enter payer amounts" };
    }
    return { isValid: true, message: `${multiPayerList.length} payers match total` };
  }, [isMultiPayer, parsedAmount, multiPayerList]);

  const effectivePrimaryPayerId = useMemo(() => {
    if (isMultiPayer && multiPayerList.length > 0) {
      return [...multiPayerList].sort((a, b) => b.amountPaid - a.amountPaid)[0].memberId;
    }
    return payerId;
  }, [isMultiPayer, multiPayerList, payerId]);

  const previewSplits = useMemo(() => {
    if (parsedAmount <= 0) return [];

    if (splitType === "EQUAL") {
      const participants = selectedMemberIds.map((id) => ({ memberId: id }));
      return calculateSplits(parsedAmount, "EQUAL", participants, effectivePrimaryPayerId);
    }

    if (splitType === "EXACT") {
      const participants = members.map((m) => ({
        memberId: m.id,
        shareValue: Math.max(0, parseFloat(exactValues[m.id] || "0") || 0),
      }));
      return calculateSplits(parsedAmount, "EXACT", participants, effectivePrimaryPayerId);
    }

    if (splitType === "PERCENTAGE") {
      const participants = members.map((m) => ({
        memberId: m.id,
        shareValue: Math.max(0, parseFloat(pctValues[m.id] || "0") || 0),
      }));
      return calculateSplits(parsedAmount, "PERCENTAGE", participants, effectivePrimaryPayerId);
    }

    if (splitType === "SHARES") {
      const participants = members.map((m) => {
        const raw = shareValues[m.id];
        const parsed = raw !== undefined && raw !== "" ? parseFloat(raw) : 1;
        return {
          memberId: m.id,
          shareValue: Number.isNaN(parsed) ? 0 : Math.max(0, parsed),
        };
      });
      return calculateSplits(parsedAmount, "SHARES", participants, effectivePrimaryPayerId);
    }

    return [];
  }, [parsedAmount, splitType, selectedMemberIds, exactValues, pctValues, shareValues, members, effectivePrimaryPayerId]);

  const validationInfo = useMemo(() => {
    if (parsedAmount <= 0) return { isValid: false, message: "Enter an amount" };
    if (!multiPayerValidation.isValid) return multiPayerValidation;

    if (splitType === "EQUAL") {
      if (selectedMemberIds.length === 0) {
        return { isValid: false, message: "Select at least 1 person" };
      }
      return { isValid: true, message: "Split evenly" };
    }

    if (splitType === "EXACT") {
      const sum = previewSplits.reduce((acc, s) => acc + s.amountOwed, 0);
      const diff = Math.round((parsedAmount - sum) * 100) / 100;
      if (Math.abs(diff) > 0.05) {
        return {
          isValid: false,
          message: diff > 0 ? `₹${diff.toFixed(2)} remaining to assign` : `₹${Math.abs(diff).toFixed(2)} over allocated`,
        };
      }
      return { isValid: true, message: "Amounts match total exactly" };
    }

    if (splitType === "PERCENTAGE") {
      const totalPct = members.reduce(
        (sum, m) => sum + Math.max(0, parseFloat(pctValues[m.id] || "0") || 0),
        0
      );
      const diff = Math.round((100 - totalPct) * 100) / 100;
      if (Math.abs(diff) > 0.05) {
        return {
          isValid: false,
          message: diff > 0 ? `${diff}% remaining (Total must be 100%)` : `${Math.abs(diff)}% over 100%`,
        };
      }
      return { isValid: true, message: "Percentages add up to 100%" };
    }

    if (splitType === "SHARES") {
      const totalShares = members.reduce((sum, m) => {
        const raw = shareValues[m.id];
        const parsed = raw !== undefined && raw !== "" ? parseFloat(raw) : 1;
        return sum + (Number.isNaN(parsed) ? 0 : Math.max(0, parsed));
      }, 0);
      if (totalShares <= 0) {
        return { isValid: false, message: "Total shares must be greater than 0" };
      }
      return { isValid: true, message: `Split proportionally (${totalShares} total shares)` };
    }

    return { isValid: true, message: "Valid" };
  }, [parsedAmount, multiPayerValidation, splitType, selectedMemberIds, previewSplits, members, pctValues, shareValues]);

  if (!isOpen) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    if (!title.trim()) {
      toast("Please enter a title for the expense", "error");
      return;
    }

    if (parsedAmount <= 0) {
      toast("Please enter a valid amount", "error");
      return;
    }

    if (!validationInfo.isValid) {
      toast(validationInfo.message, "error");
      return;
    }

    const payload = {
      title: title.trim(),
      amount: parsedAmount,
      category,
      payerId: effectivePrimaryPayerId,
      ...(isMultiPayer && multiPayerList.length > 1 ? { payers: multiPayerList } : {}),
      splitType,
      splits: previewSplits,
      date: date ? `${date}T12:00:00` : new Date().toISOString(),
      notes: notes.trim() || null,
    };

    try {
      setIsSubmitting(true);

      const res = await fetch(`/api/groups/${groupSlug}/expenses`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Failed to log expense");
      }

      toast(`Added "${title.trim()}" (₹${parsedAmount})`, "success");
      onExpenseAdded();
      onClose();
    } catch (err: unknown) {
      const isNetworkFailure =
        typeof navigator !== "undefined" && (!navigator.onLine || err instanceof TypeError);

      if (isNetworkFailure && typeof window !== "undefined") {
        try {
          const queueKey = `splitflow_offline_queue_${groupSlug}`;
          const existing = JSON.parse(localStorage.getItem(queueKey) || "[]");
          existing.push({ ...payload, queuedAt: new Date().toISOString() });
          localStorage.setItem(queueKey, JSON.stringify(existing));
          toast("Offline: Expense saved locally & will sync when back online!", "info");
          onExpenseAdded();
          onClose();
          return;
        } catch {
          // fall through to normal error toast
        }
      }

      const message = err instanceof Error ? err.message : "Error saving expense";
      toast(message, "error");
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4 bg-black/80 backdrop-blur-sm animate-in fade-in duration-200">
      <div className="relative w-full max-w-lg max-h-[94vh] sm:max-h-[88vh] rounded-t-3xl sm:rounded-2xl bg-slate-900 border border-slate-800 shadow-2xl flex flex-col overflow-hidden">
        <div className="w-12 h-1 bg-slate-700/80 rounded-full mx-auto mt-2.5 sm:hidden shrink-0" />

        {/* Sticky Header */}
        <div className="p-3.5 sm:p-5 border-b border-slate-800/80 bg-slate-900 flex items-center justify-between shrink-0">
          <div className="flex items-center gap-2.5 sm:gap-3">
            <div className="p-2 sm:p-2.5 bg-emerald-500/10 border border-emerald-500/20 rounded-xl text-emerald-400">
              <Receipt className="w-5 h-5 sm:w-6 sm:h-6" />
            </div>
            <div>
              <h3 className="text-base sm:text-xl font-bold text-slate-100">
                {initialDraft ? "Duplicate Expense" : "Add an Expense"}
              </h3>
              <p className="text-[11px] sm:text-xs text-slate-400">
                Track bills, stays, cabs, multi-payer & proxy payments
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 sm:p-2 text-slate-400 hover:text-white rounded-lg hover:bg-slate-800 transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="flex flex-col flex-1 overflow-hidden min-h-0">
          <div className="overflow-y-auto p-4 sm:p-6 space-y-4 flex-1 overscroll-contain">
            {/* Title & Category */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="sm:col-span-2">
                <label className="block text-xs font-semibold text-slate-300 mb-1.5">
                  Expense Description <span className="text-rose-400">*</span>
                </label>
                <input
                  type="text"
                  required
                  placeholder="e.g. Munnar Tea Estate Jeep, Varkala Cliff Dinner"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  className="w-full px-3.5 py-2.5 bg-slate-950 border border-slate-800 focus:border-emerald-500 focus:ring-1 focus:ring-emerald-500 rounded-xl text-sm text-slate-100 placeholder-slate-500 outline-none transition-all"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1.5">Category</label>
                <select
                  value={category}
                  onChange={(e) => setCategory(e.target.value)}
                  className="w-full px-3 py-2.5 bg-slate-950 border border-slate-800 focus:border-emerald-500 rounded-xl text-sm text-slate-200 outline-none transition-all"
                >
                  {CATEGORIES.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.emoji} {c.name}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {/* Amount & Date */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1.5">
                  Total Amount <span className="text-rose-400">*</span>
                </label>
                <div className="relative">
                  <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-emerald-400 font-bold">
                    ₹
                  </div>
                  <input
                    type="number"
                    step="0.01"
                    min="0.01"
                    required
                    placeholder="0.00"
                    value={amountStr}
                    onChange={(e) => setAmountStr(e.target.value)}
                    className="w-full pl-8 pr-3.5 py-2.5 bg-slate-950 border border-slate-800 focus:border-emerald-500 focus:ring-1 focus:ring-emerald-500 rounded-xl text-lg font-bold text-white placeholder-slate-600 outline-none transition-all"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1.5">Date</label>
                <input
                  type="date"
                  value={date}
                  onChange={(e) => setDate(e.target.value)}
                  className="w-full px-3.5 py-2.5 bg-slate-950 border border-slate-800 focus:border-emerald-500 rounded-xl text-sm text-slate-200 outline-none transition-all"
                />
              </div>
            </div>

            {/* Optional Note */}
            <div>
              <label className="flex items-center gap-1.5 text-xs font-semibold text-slate-300 mb-1.5">
                <FileText className="w-3.5 h-3.5 text-slate-400" />
                <span>Notes / Bill Details <span className="text-slate-500 font-normal">(Optional)</span></span>
              </label>
              <input
                type="text"
                placeholder="e.g. Room #204 + breakfast, Driver Ramesh toll"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                className="w-full px-3.5 py-2 bg-slate-950 border border-slate-800 focus:border-emerald-500 rounded-xl text-xs text-slate-200 placeholder-slate-500 outline-none transition-all"
              />
            </div>

            {/* Paid by (Single or Multi-Payer) */}
            <div className="p-3.5 rounded-xl bg-slate-950/70 border border-slate-800 space-y-2.5">
              <div className="flex items-center justify-between">
                <label className="text-xs font-semibold text-slate-300 flex items-center gap-1.5">
                  <span>Paid by</span>
                  <span className="text-[10px] px-2 py-0.5 rounded-full bg-emerald-500/10 text-emerald-400 font-mono">
                    {isMultiPayer ? "Multi-payer" : "Single payer"}
                  </span>
                </label>
                <button
                  type="button"
                  onClick={handleToggleMultiPayer}
                  className="flex items-center gap-1 text-[11px] font-semibold text-sky-400 hover:text-sky-300 hover:underline"
                >
                  <Users className="w-3 h-3" />
                  <span>{isMultiPayer ? "Switch to 1 Payer" : "Split between 2+ payers"}</span>
                </button>
              </div>

              {!isMultiPayer ? (
                <select
                  value={payerId}
                  onChange={(e) => setPayerId(e.target.value)}
                  className="w-full px-3.5 py-2.5 bg-slate-900 border border-slate-800 focus:border-emerald-500 rounded-xl text-sm font-semibold text-slate-100 outline-none transition-all"
                >
                  {members.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.name} {m.upiId ? `• ${m.upiId}` : ""}
                    </option>
                  ))}
                </select>
              ) : (
                <div className="space-y-2 max-h-40 overflow-y-auto pr-1">
                  <div className="flex items-center justify-between text-[11px]">
                    <span className="text-slate-400">Enter how much each person paid upfront:</span>
                    <span className={multiPayerValidation.isValid ? "text-emerald-400 font-medium" : "text-rose-400 font-medium"}>
                      {multiPayerValidation.message}
                    </span>
                  </div>
                  {members.map((m) => (
                    <div key={m.id} className="flex items-center justify-between gap-3 text-xs">
                      <span className="font-medium text-slate-300 truncate max-w-[150px]">{m.name}</span>
                      <div className="relative w-32">
                        <span className="absolute left-2.5 top-2 text-slate-500 font-bold">₹</span>
                        <input
                          type="number"
                          step="0.01"
                          min="0"
                          placeholder="0.00"
                          value={multiPayerValues[m.id] || ""}
                          onChange={(e) =>
                            setMultiPayerValues({ ...multiPayerValues, [m.id]: e.target.value })
                          }
                          className="w-full pl-6 pr-2 py-1.5 bg-slate-900 border border-slate-800 rounded-lg text-right font-mono text-slate-100 outline-none focus:border-emerald-500"
                        />
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Split Mode Selector */}
            <div>
              <div className="flex items-center justify-between mb-2">
                <label className="text-xs font-semibold text-slate-300">Split Method</label>
                <span className="text-xs text-slate-400">4 split modes supported</span>
              </div>

              <div className="grid grid-cols-4 gap-1 p-1 bg-slate-950 rounded-xl border border-slate-800 text-xs font-medium">
                <button
                  type="button"
                  onClick={() => setSplitType("EQUAL")}
                  className={`flex items-center justify-center gap-1.5 py-2 rounded-lg transition-all ${
                    splitType === "EQUAL"
                      ? "bg-emerald-500 text-slate-950 font-bold shadow-md shadow-emerald-500/20"
                      : "text-slate-400 hover:text-slate-200"
                  }`}
                >
                  <Divide className="w-3.5 h-3.5" />
                  <span>Equal</span>
                </button>

                <button
                  type="button"
                  onClick={() => setSplitType("EXACT")}
                  className={`flex items-center justify-center gap-1.5 py-2 rounded-lg transition-all ${
                    splitType === "EXACT"
                      ? "bg-emerald-500 text-slate-950 font-bold shadow-md shadow-emerald-500/20"
                      : "text-slate-400 hover:text-slate-200"
                  }`}
                >
                  <IndianRupee className="w-3.5 h-3.5" />
                  <span>Exact</span>
                </button>

                <button
                  type="button"
                  onClick={() => setSplitType("PERCENTAGE")}
                  className={`flex items-center justify-center gap-1.5 py-2 rounded-lg transition-all ${
                    splitType === "PERCENTAGE"
                      ? "bg-emerald-500 text-slate-950 font-bold shadow-md shadow-emerald-500/20"
                      : "text-slate-400 hover:text-slate-200"
                  }`}
                >
                  <Percent className="w-3.5 h-3.5" />
                  <span>% Split</span>
                </button>

                <button
                  type="button"
                  onClick={() => setSplitType("SHARES")}
                  className={`flex items-center justify-center gap-1.5 py-2 rounded-lg transition-all ${
                    splitType === "SHARES"
                      ? "bg-emerald-500 text-slate-950 font-bold shadow-md shadow-emerald-500/20"
                      : "text-slate-400 hover:text-slate-200"
                  }`}
                >
                  <Scale className="w-3.5 h-3.5" />
                  <span>Shares</span>
                </button>
              </div>
            </div>

            {/* Participant Breakdown & Inputs based on Split Mode */}
            <div className="border border-slate-800 rounded-xl p-3 bg-slate-950/60 max-h-56 overflow-y-auto">
              {splitType === "EQUAL" && (
                <div>
                  <div className="flex items-center justify-between text-xs text-slate-400 mb-2">
                    <span>Include in split ({selectedMemberIds.length} of {members.length}):</span>
                    <button
                      type="button"
                      onClick={selectAllMembers}
                      className="text-emerald-400 hover:underline text-[11px] font-medium"
                    >
                      Select All
                    </button>
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    {members.map((m) => {
                      const isSelected = selectedMemberIds.includes(m.id);
                      return (
                        <div
                          key={m.id}
                          onClick={() => toggleMemberSelection(m.id)}
                          className={`flex items-center gap-2 p-2 rounded-lg cursor-pointer border text-xs transition-all ${
                            isSelected
                              ? "bg-emerald-500/10 border-emerald-500/40 text-slate-100"
                              : "bg-slate-900/50 border-slate-800/80 text-slate-400 hover:border-slate-700"
                          }`}
                        >
                          <div
                            className={`w-4 h-4 rounded flex items-center justify-center border shrink-0 ${
                              isSelected
                                ? "bg-emerald-500 border-emerald-500 text-slate-950"
                                : "border-slate-700 bg-slate-800"
                            }`}
                          >
                            {isSelected && <Check className="w-3 h-3 stroke-[3]" />}
                          </div>
                          <span className="truncate font-medium">{m.name}</span>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {splitType === "EXACT" && (
                <div className="space-y-2">
                  <p className="text-xs text-slate-400 mb-2">
                    Enter exact amounts for each member (Total: ₹{parsedAmount.toFixed(2)}):
                  </p>
                  {members.map((m) => (
                    <div key={m.id} className="flex items-center justify-between gap-3 text-xs">
                      <span className="font-medium text-slate-300 truncate max-w-[150px]">{m.name}</span>
                      <div className="relative w-32">
                        <span className="absolute left-2.5 top-2 text-slate-500 font-bold">₹</span>
                        <input
                          type="number"
                          step="0.01"
                          min="0"
                          placeholder="0.00"
                          value={exactValues[m.id] ?? ""}
                          onChange={(e) =>
                            setExactValues({ ...exactValues, [m.id]: e.target.value })
                          }
                          className="w-full pl-6 pr-2 py-1.5 bg-slate-900 border border-slate-800 rounded-lg text-right font-mono text-slate-100 outline-none focus:border-emerald-500"
                        />
                      </div>
                    </div>
                  ))}
                </div>
              )}

              {splitType === "PERCENTAGE" && (
                <div className="space-y-2">
                  <p className="text-xs text-slate-400 mb-2">
                    Enter percentage share for each person (Total must be 100%):
                  </p>
                  {members.map((m) => (
                    <div key={m.id} className="flex items-center justify-between gap-3 text-xs">
                      <span className="font-medium text-slate-300 truncate max-w-[150px]">{m.name}</span>
                      <div className="relative w-28">
                        <input
                          type="number"
                          step="0.1"
                          min="0"
                          placeholder="0"
                          value={pctValues[m.id] ?? ""}
                          onChange={(e) =>
                            setPctValues({ ...pctValues, [m.id]: e.target.value })
                          }
                          className="w-full pr-6 pl-2 py-1.5 bg-slate-900 border border-slate-800 rounded-lg text-right font-mono text-slate-100 outline-none focus:border-emerald-500"
                        />
                        <span className="absolute right-2.5 top-2 text-slate-500 font-bold">%</span>
                      </div>
                    </div>
                  ))}
                </div>
              )}

              {splitType === "SHARES" && (
                <div className="space-y-2">
                  <p className="text-xs text-slate-400 mb-2">
                    Enter relative units (0 = excluded, 1 = normal, 2 = double):
                  </p>
                  {members.map((m) => (
                    <div key={m.id} className="flex items-center justify-between gap-3 text-xs">
                      <span className="font-medium text-slate-300 truncate max-w-[150px]">{m.name}</span>
                      <div className="relative w-24">
                        <input
                          type="number"
                          min="0"
                          step="0.5"
                          placeholder="1"
                          value={shareValues[m.id] ?? "1"}
                          onChange={(e) =>
                            setShareValues({ ...shareValues, [m.id]: e.target.value })
                          }
                          className="w-full px-2 py-1.5 bg-slate-900 border border-slate-800 rounded-lg text-right font-mono text-slate-100 outline-none focus:border-emerald-500"
                        />
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Real-time Calculation Preview Card */}
            {parsedAmount > 0 && previewSplits.length > 0 && (
              <div className="p-3 bg-slate-950/80 rounded-xl border border-slate-800/80 text-xs">
                <div className="flex items-center justify-between mb-2">
                  <span className="font-semibold text-slate-300 flex items-center gap-1.5">
                    <Sparkles className="w-3.5 h-3.5 text-emerald-400" />
                    Live Calculated Allocation Preview:
                  </span>
                  <span
                    className={`text-[11px] font-medium px-2 py-0.5 rounded-full ${
                      validationInfo.isValid
                        ? "bg-emerald-500/10 text-emerald-400 border border-emerald-500/20"
                        : "bg-rose-500/10 text-rose-400 border border-rose-500/20"
                    }`}
                  >
                    {validationInfo.message}
                  </span>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 pt-1 max-h-40 overflow-y-auto">
                  {previewSplits.map((s) => {
                    const mName = members.find((m) => m.id === s.memberId)?.name || "Member";
                    return (
                      <div
                        key={s.memberId}
                        className="flex items-center justify-between bg-slate-900/60 px-2.5 py-1.5 rounded-lg border border-slate-800/60"
                      >
                        <span className="text-slate-400 truncate max-w-[70px]">{mName}</span>
                        <span className="font-mono font-bold text-slate-200">₹{s.amountOwed.toFixed(2)}</span>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </div>

          {/* Sticky Footer */}
          <div className="p-3.5 sm:p-4 border-t border-slate-800/80 bg-slate-900/95 backdrop-blur-md flex items-center justify-end gap-2.5 shrink-0 pb-safe">
            <button
              type="button"
              onClick={onClose}
              className="flex-1 sm:flex-none py-2.5 sm:py-2 px-4 text-xs font-semibold text-slate-400 hover:text-white rounded-xl hover:bg-slate-800 border border-slate-800 sm:border-0 transition-colors text-center"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isSubmitting || !validationInfo.isValid || parsedAmount <= 0}
              className="flex-2 sm:flex-none flex items-center justify-center gap-2 py-2.5 px-6 bg-emerald-500 hover:bg-emerald-600 active:scale-95 disabled:opacity-40 text-slate-950 font-bold rounded-xl text-xs transition-all shadow-lg shadow-emerald-500/20"
            >
              <Receipt className="w-4 h-4" />
              <span>{isSubmitting ? "Logging..." : "Save Expense"}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
