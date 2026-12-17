import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { checkAdminStatus } from "@/lib/admin-auth";
import { calculateSplits, SplitType } from "@/lib/settlement-engine";

export async function DELETE(
  req: Request,
  context: { params: Promise<{ slug: string; expenseId: string }> }
) {
  try {
    const { slug, expenseId } = await context.params;

    const group = await prisma.group.findUnique({
      where: { slug },
    });

    if (!group) {
      return NextResponse.json({ error: "Group not found" }, { status: 404 });
    }

    const adminStatus = await checkAdminStatus(req, slug);
    if (adminStatus.hasAdmin && !adminStatus.isAdminLoggedIn) {
      return NextResponse.json(
        { error: "Admin access required. Only the group admin can delete expenses." },
        { status: 403 }
      );
    }

    const existingExpense = await prisma.expense.findFirst({
      where: { id: expenseId, groupId: group.id },
    });

    if (!existingExpense) {
      return NextResponse.json({ error: "Expense not found in this group" }, { status: 404 });
    }

    await prisma.expense.delete({
      where: { id: expenseId },
    });

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("Error deleting expense:", error);
    return NextResponse.json({ error: "Failed to delete expense" }, { status: 500 });
  }
}

export async function PUT(
  req: Request,
  context: { params: Promise<{ slug: string; expenseId: string }> }
) {
  try {
    const { slug, expenseId } = await context.params;
    const body = await req.json();
    const { title, amount, category, payerId, payers, splitType, splits, date, notes } = body;

    if (!title || typeof title !== "string" || !title.trim()) {
      return NextResponse.json({ error: "Expense title is required" }, { status: 400 });
    }

    const group = await prisma.group.findUnique({
      where: { slug },
      include: { members: true },
    });

    if (!group) {
      return NextResponse.json({ error: "Group not found" }, { status: 404 });
    }

    const adminStatus = await checkAdminStatus(req, slug);
    if (adminStatus.hasAdmin && !adminStatus.isAdminLoggedIn) {
      return NextResponse.json(
        { error: "Admin access required. Only the group admin can edit expenses." },
        { status: 403 }
      );
    }

    const existingExpense = await prisma.expense.findFirst({
      where: { id: expenseId, groupId: group.id },
    });

    if (!existingExpense) {
      return NextResponse.json({ error: "Expense not found in this group" }, { status: 404 });
    }

    const numAmount = Number(amount);
    if (!Number.isFinite(numAmount) || numAmount <= 0) {
      return NextResponse.json({ error: "Amount must be a positive number" }, { status: 400 });
    }

    const validMemberIds = new Set(group.members.map((m) => m.id));

    const normalizedPayers: { memberId: string; amountPaid: number }[] = [];
    if (Array.isArray(payers) && payers.length > 0) {
      const seenPayers = new Set<string>();
      for (const p of payers) {
        const amt = Number(p.amountPaid);
        if (!p.memberId || !validMemberIds.has(p.memberId)) {
          return NextResponse.json({ error: "All payers must be members of this group" }, { status: 400 });
        }
        if (seenPayers.has(p.memberId)) {
          return NextResponse.json({ error: "Duplicate payer in multi-payer list" }, { status: 400 });
        }
        if (!Number.isFinite(amt) || amt <= 0) {
          return NextResponse.json({ error: "Each payer contribution must be positive" }, { status: 400 });
        }
        seenPayers.add(p.memberId);
        normalizedPayers.push({ memberId: p.memberId, amountPaid: Math.round(amt * 100) / 100 });
      }
      const paidSum = normalizedPayers.reduce((s, p) => s + p.amountPaid, 0);
      if (Math.abs(paidSum - numAmount) > 0.05) {
        return NextResponse.json(
          { error: `Multi-payer contributions (₹${paidSum.toFixed(2)}) must equal total amount (₹${numAmount.toFixed(2)})` },
          { status: 400 }
        );
      }
    }

    const primaryPayerId =
      normalizedPayers.length > 0
        ? [...normalizedPayers].sort((a, b) => b.amountPaid - a.amountPaid)[0].memberId
        : payerId;

    if (!primaryPayerId || !validMemberIds.has(primaryPayerId)) {
      return NextResponse.json({ error: "Selected payer is not a member of this group" }, { status: 400 });
    }

    let finalSplits: { memberId: string; amountOwed: number; shareValue?: number | null }[] = [];
    if (Array.isArray(splits) && splits.length > 0) {
      const seenMembers = new Set<string>();
      for (const s of splits) {
        if (!s.memberId || !validMemberIds.has(s.memberId)) {
          return NextResponse.json({ error: "All split participants must belong to this group" }, { status: 400 });
        }
        if (seenMembers.has(s.memberId)) {
          return NextResponse.json({ error: "Duplicate member in splits" }, { status: 400 });
        }
        const owed = Number(s.amountOwed);
        if (!Number.isFinite(owed) || owed < 0) {
          return NextResponse.json({ error: "Split amounts cannot be negative" }, { status: 400 });
        }
        seenMembers.add(s.memberId);
        finalSplits.push({
          memberId: s.memberId,
          amountOwed: Math.round(owed * 100) / 100,
          shareValue: s.shareValue !== undefined && s.shareValue !== null ? Number(s.shareValue) : null,
        });
      }

      const splitSum = finalSplits.reduce((sum, s) => sum + s.amountOwed, 0);
      if (Math.abs(splitSum - numAmount) > 0.05) {
        return NextResponse.json(
          { error: `Split amounts (₹${splitSum.toFixed(2)}) must sum to total expense (₹${numAmount.toFixed(2)})` },
          { status: 400 }
        );
      }
    } else {
      const calculated = calculateSplits(
        numAmount,
        (splitType || "EQUAL") as SplitType,
        group.members.map((m) => ({ memberId: m.id })),
        primaryPayerId
      );
      finalSplits = calculated.map((s) => ({
        memberId: s.memberId,
        amountOwed: s.amountOwed,
        shareValue: s.shareValue ?? null,
      }));
    }

    const parsedDate = date ? new Date(date) : existingExpense.date;
    if (Number.isNaN(parsedDate.getTime())) {
      return NextResponse.json({ error: "Invalid expense date" }, { status: 400 });
    }

    const updated = await prisma.$transaction(async (tx) => {
      await tx.expenseSplit.deleteMany({
        where: { expenseId },
      });
      await tx.expensePayer.deleteMany({
        where: { expenseId },
      });

      const expense = await tx.expense.update({
        where: { id: expenseId },
        data: {
          title: title.trim(),
          amount: Math.round(numAmount * 100) / 100,
          category: typeof category === "string" && category.trim() ? category.trim() : "General",
          payerId: primaryPayerId,
          splitType: splitType || "EQUAL",
          notes: notes !== undefined ? (typeof notes === "string" && notes.trim() ? notes.trim() : null) : existingExpense.notes,
          date: parsedDate,
          ...(normalizedPayers.length > 1
            ? {
                payers: {
                  create: normalizedPayers.map((p) => ({
                    memberId: p.memberId,
                    amountPaid: p.amountPaid,
                  })),
                },
              }
            : {}),
          splits: {
            create: finalSplits.map((s) => ({
              memberId: s.memberId,
              amountOwed: s.amountOwed,
              shareValue: s.shareValue ?? null,
            })),
          },
        },
        include: {
          splits: { include: { member: true } },
          payers: { include: { member: true } },
          payer: true,
        },
      });

      return expense;
    });

    return NextResponse.json({ success: true, expense: updated });
  } catch (error) {
    console.error("Error updating expense:", error);
    return NextResponse.json({ error: "Failed to update expense" }, { status: 500 });
  }
}
