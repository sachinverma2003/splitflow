import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { calculateSplits, SplitType } from "@/lib/settlement-engine";

export async function POST(
  req: Request,
  context: { params: Promise<{ slug: string }> }
) {
  try {
    const { slug } = await context.params;
    const body = await req.json();
    const {
      title,
      amount,
      category = "General",
      payerId,
      payers,
      splitType = "EQUAL",
      participants = [],
      splits: customSplits,
      date,
      notes,
    } = body;

    if (!title || typeof title !== "string" || !title.trim()) {
      return NextResponse.json({ error: "Expense title is required" }, { status: 400 });
    }

    const numAmount = Number(amount);
    if (!Number.isFinite(numAmount) || numAmount <= 0) {
      return NextResponse.json({ error: "Amount must be a positive number" }, { status: 400 });
    }

    const group = await prisma.group.findUnique({
      where: { slug },
      include: { members: true },
    });

    if (!group) {
      return NextResponse.json({ error: "Group not found" }, { status: 404 });
    }

    const validMemberIds = new Set(group.members.map((m) => m.id));

    // Resolve single or multi-payer inputs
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

    // Determine splits: if customSplits provided, validate and use them; otherwise calculate
    let finalSplits: { memberId: string; amountOwed: number; shareValue?: number }[] = [];

    if (customSplits && Array.isArray(customSplits) && customSplits.length > 0) {
      const seenMembers = new Set<string>();
      for (const s of customSplits) {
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
          shareValue: s.shareValue !== undefined && s.shareValue !== null ? Number(s.shareValue) : undefined,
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
      const validParticipants =
        Array.isArray(participants) && participants.length > 0
          ? participants.filter((p: { memberId: string }) => validMemberIds.has(p.memberId))
          : group.members.map((m) => ({ memberId: m.id, shareValue: 1 }));

      finalSplits = calculateSplits(
        numAmount,
        splitType as SplitType,
        validParticipants,
        primaryPayerId
      );
    }

    if (finalSplits.length === 0) {
      return NextResponse.json({ error: "Expense must have at least one participant" }, { status: 400 });
    }

    const parsedDate = date ? new Date(date) : new Date();
    if (Number.isNaN(parsedDate.getTime())) {
      return NextResponse.json({ error: "Invalid expense date" }, { status: 400 });
    }

    const expense = await prisma.expense.create({
      data: {
        groupId: group.id,
        payerId: primaryPayerId,
        title: title.trim(),
        amount: Math.round(numAmount * 100) / 100,
        category: typeof category === "string" && category.trim() ? category.trim() : "General",
        splitType,
        notes: typeof notes === "string" && notes.trim() ? notes.trim() : null,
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
            shareValue: s.shareValue,
          })),
        },
      },
      include: {
        payer: true,
        payers: {
          include: { member: true },
        },
        splits: {
          include: { member: true },
        },
      },
    });

    return NextResponse.json({ expense });
  } catch (error) {
    console.error("Error creating expense:", error);
    return NextResponse.json({ error: "Failed to create expense" }, { status: 500 });
  }
}
