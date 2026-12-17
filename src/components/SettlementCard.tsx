"use client";

import React, { useState } from "react";
import confetti from "canvas-confetti";
import { ArrowRight, QrCode, Smartphone, CheckCircle, IndianRupee, AlertCircle, Crown, RotateCcw, MessageCircle } from "lucide-react";
import { SimplifiedTransaction } from "@/lib/settlement-engine";
import { SettlementQRModal } from "./SettlementQRModal";
import { ConfirmSettlementModal } from "./ConfirmSettlementModal";
import { useToast } from "./Toast";
import { getAdminHeaders } from "@/lib/admin-client";

interface SettlementCardProps {
  transaction: SimplifiedTransaction;
  groupSlug: string;
  groupName?: string;
  onSettled: () => void;
  onAddUpiPrompt?: (memberId: string) => void;
  hasAdmin?: boolean;
  isAdmin?: boolean;
  activeMemberId?: string | null;
}

export function SettlementCard({
  transaction,
  groupSlug,
  groupName = "Trip",
  onSettled,
  onAddUpiPrompt,
  hasAdmin = false,
  isAdmin = false,
  activeMemberId = null,
}: SettlementCardProps) {
  const [showQR, setShowQR] = useState(false);
  const [showConfirmModal, setShowConfirmModal] = useState(false);
  const [isSettling, setIsSettling] = useState(false);
  const [isUnpinning, setIsUnpinning] = useState(false);
  const { toast } = useToast();

  const handleUnpinRoute = async () => {
    try {
      setIsUnpinning(true);
      const res = await fetch(`/api/groups/${groupSlug}/routes?id=${transaction.id}`, {
        method: "DELETE",
        headers: getAdminHeaders(groupSlug),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Failed to unpin route");
      }
      toast("Admin directed route removed. Debts recalculated!", "success");
      onSettled();
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "Error unpinning route";
      toast(msg, "error");
    } finally {
      setIsUnpinning(false);
    }
  };

  const handleMarkSettled = async (paidAmount: number, customNote?: string) => {
    try {
      setIsSettling(true);

      const defaultNote = `Settled via SplitFlow (${transaction.fromMemberName} -> ${transaction.toMemberName})`;
      const finalNotes = customNote ? `${customNote} | ${defaultNote}` : defaultNote;

      const res = await fetch(`/api/groups/${groupSlug}/settlements`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...getAdminHeaders(groupSlug),
        },
        body: JSON.stringify({
          payerId: transaction.fromMemberId,
          payeeId: transaction.toMemberId,
          amount: paidAmount,
          notes: finalNotes,
        }),
      });

      if (!res.ok) {
        const errData = await res.json().catch(() => ({}));
        throw new Error(errData.error || "Failed to record settlement");
      }

      // Trigger Confetti Celebration!
      try {
        confetti({
          particleCount: 80,
          spread: 70,
          origin: { y: 0.6 },
          colors: ["#10b981", "#34d399", "#6ee7b7", "#f59e0b", "#38bdf8"],
        });
      } catch {
        // Confetti fallback
      }

      toast(
        `Settled! ₹${paidAmount.toFixed(2)} from ${transaction.fromMemberName} to ${transaction.toMemberName}`,
        "success"
      );
      onSettled();
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : "Error settling payment";
      toast(message, "error");
    } finally {
      setIsSettling(false);
    }
  };

  const isUserDebtor = Boolean(activeMemberId && activeMemberId === transaction.fromMemberId);
  const isUserCreditor = Boolean(activeMemberId && activeMemberId === transaction.toMemberId);

  const handleNudgeWhatsApp = () => {
    const groupTitle = groupName || "Trip";
    const shareUrl = typeof window !== "undefined" ? window.location.href : "";
    const formattedAmount = transaction.amount.toLocaleString("en-IN", {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    });

    let text = `Hey ${transaction.fromMemberName}! 👋\n\nFriendly reminder for our *${groupTitle}* trip settlement:\n\n💰 *Amount:* ₹${formattedAmount}\n👉 *Payee:* ${transaction.toMemberName}`;

    if (transaction.toUpiId) {
      text += `\n💳 *UPI ID:* ${transaction.toUpiId}`;
      text += `\n📲 *Pay via UPI:* ${transaction.upiPaymentLink}`;
    }

    text += `\n\nView group ledger:\n👉 ${shareUrl}`;

    let phonePrefix = "";
    if (transaction.fromPhone) {
      const digits = transaction.fromPhone.replace(/\D/g, "");
      if (digits.length === 10) {
        phonePrefix = `91${digits}`;
      } else if (digits.length > 10) {
        phonePrefix = digits;
      }
    }

    const waUrl = `https://wa.me/${phonePrefix}?text=${encodeURIComponent(text)}`;
    window.open(waUrl, "_blank");
  };

  return (
    <div className={`border rounded-2xl p-3.5 sm:p-5 transition-all shadow-lg ${
      isUserDebtor
        ? "bg-rose-950/20 border-rose-500/50 shadow-rose-950/20"
        : isUserCreditor
        ? "bg-emerald-950/20 border-emerald-500/50 shadow-emerald-950/20"
        : isAdmin && transaction.isCustomRoute
        ? "bg-slate-900/95 border-purple-500/40 shadow-purple-950/20"
        : "bg-slate-900/90 border-slate-800 hover:border-slate-700/80 hover:shadow-emerald-950/20"
    }`}>
      {/* Active Member Personal Notice */}
      {(isUserDebtor || isUserCreditor) && (
        <div className="flex items-center justify-between gap-2 mb-2.5 pb-2 border-b border-slate-800/80">
          {isUserDebtor ? (
            <div className="flex items-center gap-1.5 text-[10px] sm:text-[11px] font-bold text-rose-300 bg-rose-500/15 px-2.5 py-0.5 rounded-full border border-rose-500/30">
              <span>⚠️ You owe ₹{transaction.amount.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</span>
            </div>
          ) : (
            <div className="flex items-center gap-1.5 text-[10px] sm:text-[11px] font-bold text-emerald-300 bg-emerald-500/15 px-2.5 py-0.5 rounded-full border border-emerald-500/30">
              <span>💰 {transaction.fromMemberName} owes you ₹{transaction.amount.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</span>
            </div>
          )}
        </div>
      )}

      {isAdmin && transaction.isCustomRoute && (
        <div className="flex items-center justify-between gap-2 mb-2.5 pb-2 border-b border-purple-500/20">
          <div className="flex items-center gap-1.5 text-[10px] sm:text-[11px] font-bold text-purple-300 bg-purple-500/15 px-2.5 py-0.5 rounded-full border border-purple-500/30">
            <Crown className="w-3 h-3 text-purple-400" />
            <span>Admin Directed</span>
          </div>
          <button
            onClick={handleUnpinRoute}
            disabled={isUnpinning}
            className="flex items-center gap-1 text-[11px] text-slate-400 hover:text-rose-400 font-medium transition-colors"
            title="Unpin this custom route and recalculate automatically"
          >
            <RotateCcw className="w-3 h-3" />
            <span>{isUnpinning ? "Resetting..." : "Unpin Route"}</span>
          </button>
        </div>
      )}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 sm:gap-4">
        {/* Debtor & Creditor Flow */}
        <div className="flex items-center justify-between sm:justify-start gap-2 sm:gap-4 px-1">
          {/* Debtor Avatar */}
          <div className="flex flex-col items-center">
            <div className="w-10 h-10 sm:w-11 sm:h-11 rounded-full bg-rose-500/10 border border-rose-500/30 flex items-center justify-center text-rose-400 font-bold text-sm sm:text-base shadow-inner">
              {transaction.fromMemberName.charAt(0).toUpperCase()}
            </div>
            <span className="text-[11px] sm:text-xs font-semibold text-slate-300 mt-1 max-w-[70px] sm:max-w-[80px] truncate text-center">
              {transaction.fromMemberName}
            </span>
          </div>

          {/* Flow Direction & Amount */}
          <div className="flex flex-col items-center px-2 flex-1 sm:flex-none">
            <div className="flex items-center gap-1 text-slate-400 text-[10px] sm:text-xs uppercase tracking-wider font-bold">
              <span>owes</span>
              <ArrowRight className="w-3 h-3 sm:w-3.5 sm:h-3.5 text-emerald-400 animate-pulse" />
            </div>
            <div className="flex items-center text-lg sm:text-2xl font-black text-white mt-0.5">
              <IndianRupee className="w-4 h-4 sm:w-5 sm:h-5 text-emerald-400" />
              <span>{transaction.amount.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</span>
            </div>
          </div>

          {/* Creditor Avatar */}
          <div className="flex flex-col items-center">
            <div className="w-10 h-10 sm:w-11 sm:h-11 rounded-full bg-emerald-500/10 border border-emerald-500/30 flex items-center justify-center text-emerald-400 font-bold text-sm sm:text-base shadow-inner">
              {transaction.toMemberName.charAt(0).toUpperCase()}
            </div>
            <span className="text-[11px] sm:text-xs font-semibold text-slate-300 mt-1 max-w-[70px] sm:max-w-[80px] truncate text-center">
              {transaction.toMemberName}
            </span>
          </div>
        </div>

        {/* Action Buttons */}
        <div className="grid grid-cols-3 sm:flex sm:flex-wrap items-center gap-2 w-full sm:w-auto sm:justify-end pt-2 sm:pt-0 border-t border-slate-800/80 sm:border-t-0">
          {transaction.toUpiId ? (
            <>
              {/* Pay via UPI deep link (GPay, PhonePe, Paytm) */}
              <a
                href={transaction.upiPaymentLink}
                className="col-span-3 sm:col-auto flex items-center justify-center gap-2 px-3.5 py-2.5 sm:py-2 bg-emerald-500 hover:bg-emerald-600 text-slate-950 rounded-xl text-xs font-bold transition-all shadow-md shadow-emerald-500/20 active:scale-95 text-center"
                title="Direct UPI App Deep Link (GPay / PhonePe / Paytm)"
              >
                <Smartphone className="w-3.5 h-3.5 text-slate-950" />
                <span>Pay ₹{transaction.amount.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} via UPI</span>
              </a>

              {/* Show Dynamic QR Code */}
              <button
                onClick={() => setShowQR(true)}
                className="flex items-center justify-center gap-1.5 px-3 py-2 bg-slate-800 hover:bg-slate-700 text-slate-200 rounded-xl text-xs font-semibold transition-colors border border-slate-700/60 active:scale-95 min-h-[40px]"
              >
                <QrCode className="w-3.5 h-3.5 text-sky-400" />
                <span>QR</span>
              </button>

              {/* WhatsApp Nudge Button */}
              <button
                type="button"
                onClick={handleNudgeWhatsApp}
                className="flex items-center justify-center gap-1.5 px-3 py-2 bg-emerald-500/10 hover:bg-emerald-500/20 text-emerald-300 border border-emerald-500/30 rounded-xl text-xs font-semibold transition-colors active:scale-95 min-h-[40px]"
                title={`Send friendly WhatsApp payment reminder to ${transaction.fromMemberName}`}
              >
                <MessageCircle className="w-3.5 h-3.5 text-[#25D366]" />
                <span>Nudge</span>
              </button>

              {/* Mark Settled Button */}
              <button
                type="button"
                onClick={() => setShowConfirmModal(true)}
                disabled={isSettling}
                className="flex items-center justify-center gap-1.5 px-3 py-2 bg-slate-800/90 hover:bg-slate-700 text-slate-200 border border-slate-700/70 rounded-xl text-xs font-semibold transition-all active:scale-95 disabled:opacity-50 min-h-[40px]"
              >
                <CheckCircle className="w-3.5 h-3.5 text-emerald-400" />
                <span>{isSettling ? "..." : "Settle"}</span>
              </button>
            </>
          ) : (
            <>
              <button
                type="button"
                onClick={() => onAddUpiPrompt && onAddUpiPrompt(transaction.toMemberId)}
                className="flex items-center justify-center gap-1 px-3 py-2 bg-slate-800/60 border border-slate-700/50 hover:border-amber-500/40 text-slate-400 hover:text-amber-300 rounded-xl text-xs transition-colors min-h-[40px]"
              >
                <AlertCircle className="w-3.5 h-3.5 text-amber-400" />
                <span>Add UPI</span>
              </button>

              {/* WhatsApp Nudge Button */}
              <button
                type="button"
                onClick={handleNudgeWhatsApp}
                className="flex items-center justify-center gap-1.5 px-3 py-2 bg-emerald-500/10 hover:bg-emerald-500/20 text-emerald-300 border border-emerald-500/30 rounded-xl text-xs font-semibold transition-colors active:scale-95 min-h-[40px]"
                title={`Send friendly WhatsApp payment reminder to ${transaction.fromMemberName}`}
              >
                <MessageCircle className="w-3.5 h-3.5 text-[#25D366]" />
                <span>Nudge</span>
              </button>

              <button
                type="button"
                onClick={() => setShowConfirmModal(true)}
                disabled={isSettling}
                className="flex items-center justify-center gap-1.5 px-3.5 py-2 bg-emerald-500 hover:bg-emerald-600 active:scale-95 text-slate-950 rounded-xl text-xs font-bold transition-all shadow-md shadow-emerald-500/20 disabled:opacity-50 min-h-[40px]"
              >
                <CheckCircle className="w-3.5 h-3.5" />
                <span>{isSettling ? "..." : "Mark Settled"}</span>
              </button>
            </>
          )}
        </div>
      </div>

      {/* Render QR Modal if opened */}
      {transaction.toUpiId && transaction.upiPaymentLink && (
        <SettlementQRModal
          isOpen={showQR}
          onClose={() => setShowQR(false)}
          payeeName={transaction.toMemberName}
          payeeUpi={transaction.toUpiId}
          amount={transaction.amount}
          upiPaymentLink={transaction.upiPaymentLink}
        />
      )}

      {/* Confirm Settlement Modal */}
      {showConfirmModal && (
        <ConfirmSettlementModal
          key={`${transaction.id}-${transaction.amount}`}
          isOpen={showConfirmModal}
          onClose={() => setShowConfirmModal(false)}
          onConfirm={handleMarkSettled}
          fromMemberName={transaction.fromMemberName}
          toMemberName={transaction.toMemberName}
          amount={transaction.amount}
          toUpiId={transaction.toUpiId}
          hasAdmin={hasAdmin}
          isAdmin={isAdmin}
        />
      )}
    </div>
  );
}
