import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";

export async function POST(req: Request) {
  try {
    const body = await req.json();
    const { group, members, expenses, settlements } = body;

    if (!group?.slug || !group?.name) {
      return NextResponse.json({ error: "Invalid backup data" }, { status: 400 });
    }

    const existing = await prisma.group.findUnique({
      where: { slug: group.slug },
    });

    if (existing) {
      return NextResponse.json({ success: true, message: "Group already exists", slug: existing.slug });
    }

    const result = await prisma.$transaction(async (tx) => {
      const newGroup = await tx.group.create({
        data: {
          name: group.name,
          slug: group.slug,
          currency: group.currency || "INR",
        },
      });

      const memberIdMap: Record<string, string> = {};
      if (Array.isArray(members) && members.length > 0) {
        for (const m of members) {
          const createdMember = await tx.member.create({
            data: {
              name: m.name,
              upiId: m.upiId || null,
              phone: m.phone || null,
              isVirtual: m.isVirtual ?? true,
              groupId: newGroup.id,
            },
          });
          memberIdMap[m.id] = createdMember.id;
        }
      }

      if (Array.isArray(expenses) && expenses.length > 0) {
        for (const e of expenses) {
          const resolvedPayerId = memberIdMap[e.payerId];
          if (!resolvedPayerId) continue;

          const validSplits = (e.splits || []).filter(
            (s: { memberId: string }) => Boolean(memberIdMap[s.memberId])
          );
          const validPayers = (e.payers || []).filter(
            (p: { memberId: string }) => Boolean(memberIdMap[p.memberId])
          );

          await tx.expense.create({
            data: {
              title: e.title,
              amount: e.amount,
              category: e.category || "General",
              date: new Date(e.date || Date.now()),
              splitType: e.splitType || "EQUAL",
              notes: e.notes || null,
              groupId: newGroup.id,
              payerId: resolvedPayerId,
              ...(validPayers.length > 1
                ? {
                    payers: {
                      create: validPayers.map((p: { memberId: string; amountPaid: number }) => ({
                        memberId: memberIdMap[p.memberId],
                        amountPaid: p.amountPaid,
                      })),
                    },
                  }
                : {}),
              splits: {
                create: validSplits.map((s: { memberId: string; amountOwed: number; shareValue?: number | null }) => ({
                  memberId: memberIdMap[s.memberId],
                  amountOwed: s.amountOwed,
                  shareValue: s.shareValue ?? null,
                })),
              },
            },
          });
        }
      }

      if (Array.isArray(settlements) && settlements.length > 0) {
        for (const s of settlements) {
          const payerId = memberIdMap[s.payerId];
          const payeeId = memberIdMap[s.payeeId];
          if (!payerId || !payeeId) continue;

          await tx.settlement.create({
            data: {
              amount: s.amount,
              payerId,
              payeeId,
              settledAt: new Date(s.settledAt || Date.now()),
              notes: s.notes || null,
              groupId: newGroup.id,
            },
          });
        }
      }

      return newGroup;
    });

    return NextResponse.json({ success: true, restored: true, slug: result.slug });
  } catch (error) {
    console.error("Error restoring group from client backup:", error);
    return NextResponse.json({ error: "Failed to restore group" }, { status: 500 });
  }
}
