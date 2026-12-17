import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { CustomRoute } from "@/lib/settlement-engine";

export async function POST(
  req: Request,
  context: { params: Promise<{ slug: string }> }
) {
  try {
    const { slug } = await context.params;
    const body = await req.json();
    const { payerId, payeeId, amount, notes } = body;

    const numAmount = Number(amount);
    if (!payerId || !payeeId || !Number.isFinite(numAmount) || numAmount <= 0) {
      return NextResponse.json({ error: "Invalid settlement parameters" }, { status: 400 });
    }

    if (payerId === payeeId) {
      return NextResponse.json({ error: "Payer and payee cannot be the same member" }, { status: 400 });
    }

    const group = await prisma.group.findUnique({
      where: { slug },
      include: { members: true },
    });

    if (!group) {
      return NextResponse.json({ error: "Group not found" }, { status: 404 });
    }

    const payer = group.members.find((m) => m.id === payerId);
    const payee = group.members.find((m) => m.id === payeeId);

    if (!payer || !payee) {
      return NextResponse.json({ error: "Payer or payee not found in group" }, { status: 404 });
    }

    const roundedAmount = Math.round(numAmount * 100) / 100;

    const settlement = await prisma.$transaction(async (tx) => {
      const created = await tx.settlement.create({
        data: {
          groupId: group.id,
          payerId,
          payeeId,
          amount: roundedAmount,
          notes: typeof notes === "string" && notes.trim() ? notes.trim() : null,
        },
        include: {
          payer: true,
          payee: true,
        },
      });

      // Automatically clear or reduce any matching Admin custom directed route
      if (group.customRoutes) {
        try {
          const parsedRoutes = JSON.parse(group.customRoutes) as CustomRoute[];
          if (Array.isArray(parsedRoutes) && parsedRoutes.length > 0) {
            let changed = false;
            const updatedRoutes: CustomRoute[] = [];
            for (const r of parsedRoutes) {
              if (r.fromMemberId === payerId && r.toMemberId === payeeId) {
                changed = true;
                const remaining = Math.round((r.amount - roundedAmount) * 100) / 100;
                if (remaining > 0.01) {
                  updatedRoutes.push({ ...r, amount: remaining });
                }
              } else {
                updatedRoutes.push(r);
              }
            }
            if (changed) {
              await tx.group.update({
                where: { id: group.id },
                data: {
                  customRoutes: updatedRoutes.length > 0 ? JSON.stringify(updatedRoutes) : null,
                },
              });
            }
          }
        } catch {
          // ignore malformed customRoutes
        }
      }

      return created;
    });

    return NextResponse.json({ settlement });
  } catch (error) {
    console.error("Error creating settlement:", error);
    return NextResponse.json({ error: "Failed to record settlement" }, { status: 500 });
  }
}
