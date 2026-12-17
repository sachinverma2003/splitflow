import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { checkAdminStatus } from "@/lib/admin-auth";

export async function PATCH(
  req: Request,
  context: { params: Promise<{ slug: string; memberId: string }> }
) {
  try {
    const { slug, memberId } = await context.params;
    const body = await req.json();
    const { name, upiId, phone } = body;

    const group = await prisma.group.findUnique({
      where: { slug },
      include: { members: true },
    });

    if (!group) {
      return NextResponse.json({ error: "Group not found" }, { status: 404 });
    }

    const existingMember = group.members.find((m) => m.id === memberId);
    if (!existingMember) {
      return NextResponse.json({ error: "Member not found in this group" }, { status: 404 });
    }

    const trimmedName = typeof name === "string" ? name.trim() : undefined;
    if (name !== undefined && !trimmedName) {
      return NextResponse.json({ error: "Member name cannot be empty" }, { status: 400 });
    }

    if (trimmedName) {
      const duplicate = group.members.find(
        (m) => m.id !== memberId && m.name.toLowerCase() === trimmedName.toLowerCase()
      );
      if (duplicate) {
        return NextResponse.json(
          { error: "A member with this name already exists in the group" },
          { status: 409 }
        );
      }
    }

    const updated = await prisma.member.update({
      where: { id: memberId },
      data: {
        ...(trimmedName ? { name: trimmedName } : {}),
        upiId: upiId !== undefined ? (upiId ? String(upiId).trim() : null) : undefined,
        phone: phone !== undefined ? (phone ? String(phone).trim() : null) : undefined,
      },
    });

    return NextResponse.json({ member: updated });
  } catch (error) {
    console.error("Error updating member:", error);
    return NextResponse.json({ error: "Failed to update member" }, { status: 500 });
  }
}

export async function DELETE(
  req: Request,
  context: { params: Promise<{ slug: string; memberId: string }> }
) {
  try {
    const { slug, memberId } = await context.params;

    const group = await prisma.group.findUnique({
      where: { slug },
      include: {
        members: true,
      },
    });

    if (!group) {
      return NextResponse.json({ error: "Group not found" }, { status: 404 });
    }

    const existingMember = group.members.find((m) => m.id === memberId);
    if (!existingMember) {
      return NextResponse.json({ error: "Member not found in this group" }, { status: 404 });
    }

    const adminStatus = await checkAdminStatus(req, slug);
    if (adminStatus.hasAdmin && !adminStatus.isAdminLoggedIn) {
      return NextResponse.json(
        { error: "Admin access required. Only the group admin can remove members." },
        { status: 403 }
      );
    }

    if (group.adminMemberId === memberId) {
      return NextResponse.json(
        { error: "Cannot remove the designated Group Admin." },
        { status: 400 }
      );
    }

    if (group.members.length <= 1) {
      return NextResponse.json({ error: "Group must have at least one member" }, { status: 400 });
    }

    // Prevent removing a member involved in expenses or settlements (would break zero-sum ledger)
    const [paidCount, multiPaidCount, splitCount, stPayerCount, stPayeeCount] = await Promise.all([
      prisma.expense.count({ where: { groupId: group.id, payerId: memberId } }),
      prisma.expensePayer.count({ where: { memberId, expense: { groupId: group.id } } }),
      prisma.expenseSplit.count({ where: { memberId, expense: { groupId: group.id } } }),
      prisma.settlement.count({ where: { groupId: group.id, payerId: memberId } }),
      prisma.settlement.count({ where: { groupId: group.id, payeeId: memberId } }),
    ]);

    if (paidCount + multiPaidCount + splitCount + stPayerCount + stPayeeCount > 0) {
      return NextResponse.json(
        {
          error: `Cannot remove ${existingMember.name} because they are part of existing expenses or settlements. Edit or remove those entries first.`,
        },
        { status: 400 }
      );
    }

    await prisma.member.delete({
      where: { id: memberId },
    });

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("Error deleting member:", error);
    return NextResponse.json({ error: "Failed to delete member" }, { status: 500 });
  }
}
