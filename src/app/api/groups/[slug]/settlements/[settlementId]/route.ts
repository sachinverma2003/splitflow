import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { checkAdminStatus } from "@/lib/admin-auth";

export async function DELETE(
  req: Request,
  context: { params: Promise<{ slug: string; settlementId: string }> }
) {
  try {
    const { slug, settlementId } = await context.params;

    const group = await prisma.group.findUnique({
      where: { slug },
    });

    if (!group) {
      return NextResponse.json({ error: "Group not found" }, { status: 404 });
    }

    const adminStatus = await checkAdminStatus(req, slug);
    if (adminStatus.hasAdmin && !adminStatus.isAdminLoggedIn) {
      return NextResponse.json(
        { error: "Admin access required. Only the group admin can undo or revert settlements." },
        { status: 403 }
      );
    }

    const existingSettlement = await prisma.settlement.findFirst({
      where: { id: settlementId, groupId: group.id },
    });

    if (!existingSettlement) {
      return NextResponse.json({ error: "Settlement not found in this group" }, { status: 404 });
    }

    await prisma.settlement.delete({
      where: { id: settlementId },
    });

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("Error deleting settlement:", error);
    return NextResponse.json({ error: "Failed to delete settlement" }, { status: 500 });
  }
}
