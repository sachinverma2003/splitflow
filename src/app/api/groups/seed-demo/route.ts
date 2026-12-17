import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { generateSlug } from "@/lib/slug";
import { calculateSplits } from "@/lib/settlement-engine";

export async function POST() {
  try {
    const slug = generateSlug("munnar-varkala-kerala-trip");

    const group = await prisma.group.create({
      data: {
        name: "Munnar & Varkala Kerala Trip (8 Days) 🌴",
        slug,
        currency: "INR",
        members: {
          create: [
            { name: "Sachin (You)", upiId: "sachin@okhdfcbank", phone: "+91 98765 43210", isVirtual: false },
            { name: "Rahul", upiId: "rahul@oksbi", phone: "+91 98111 22233", isVirtual: true },
            { name: "Amit", upiId: "amit@icici", phone: "+91 98444 55566", isVirtual: true },
            { name: "Priya", upiId: "priya@paytm", phone: "+91 98999 88877", isVirtual: true },
            { name: "Sneha", upiId: "sneha@okaxis", phone: "+91 98222 33344", isVirtual: true },
            { name: "Rohan", upiId: "rohan@ybl", phone: "+91 98333 44455", isVirtual: true },
            { name: "Ananya", upiId: "ananya@okicici", phone: "+91 98555 66677", isVirtual: true },
            { name: "Karthik", upiId: "karthik@paytm", phone: "+91 98666 77788", isVirtual: true },
          ],
        },
      },
      include: { members: true },
    });

    const byName = (prefix: string) => group.members.find((m) => m.name.startsWith(prefix))!;
    const sachin = byName("Sachin");
    const rahul = byName("Rahul");
    const amit = byName("Amit");
    const priya = byName("Priya");
    const sneha = byName("Sneha");
    const rohan = byName("Rohan");
    const ananya = byName("Ananya");
    const karthik = byName("Karthik");
    const allIds = group.members.map((m) => ({ memberId: m.id }));

    const dayOffset = (daysAgo: number) => {
      const d = new Date();
      d.setDate(d.getDate() - daysAgo);
      d.setHours(14, 0, 0, 0);
      return d;
    };

    // Day 1: Tempo Traveller Advance (Multi-payer: Sachin ₹8,000 + Rahul ₹7,000 = ₹15,000, EQUAL all 8)
    await prisma.expense.create({
      data: {
        groupId: group.id,
        payerId: sachin.id,
        title: "12-Seater Tempo Traveller Booking",
        category: "Travel",
        amount: 15000,
        splitType: "EQUAL",
        notes: "Ernakulam -> Munnar -> Alleppey -> Varkala 8-day package",
        date: dayOffset(7),
        payers: {
          create: [
            { memberId: sachin.id, amountPaid: 8000 },
            { memberId: rahul.id, amountPaid: 7000 },
          ],
        },
        splits: {
          create: calculateSplits(15000, "EQUAL", allIds, sachin.id),
        },
      },
    });

    // Day 2: Munnar Mist Valley Homestay (PERCENTAGE split - couples/bigger rooms vs standard)
    await prisma.expense.create({
      data: {
        groupId: group.id,
        payerId: priya.id,
        title: "Munnar Tea Estate Villa (3 Nights)",
        category: "Stay",
        amount: 24000,
        splitType: "PERCENTAGE",
        notes: "3 valley-view rooms + extra beds",
        date: dayOffset(6),
        splits: {
          create: calculateSplits(
            24000,
            "PERCENTAGE",
            [
              { memberId: sachin.id, shareValue: 15 },
              { memberId: rahul.id, shareValue: 15 },
              { memberId: amit.id, shareValue: 12.5 },
              { memberId: priya.id, shareValue: 12.5 },
              { memberId: sneha.id, shareValue: 12.5 },
              { memberId: rohan.id, shareValue: 12.5 },
              { memberId: ananya.id, shareValue: 10 },
              { memberId: karthik.id, shareValue: 10 },
            ],
            priya.id
          ),
        },
      },
    });

    // Day 3: Kolukkumalai Jeep Safari (EQUAL for 6 people — Ananya & Karthik skipped)
    await prisma.expense.create({
      data: {
        groupId: group.id,
        payerId: amit.id,
        title: "Kolukkumalai Sunrise 4x4 Jeep",
        category: "Activities",
        amount: 5500,
        splitType: "EQUAL",
        notes: "2 jeeps at 4:30 AM + entry permits",
        date: dayOffset(5),
        splits: {
          create: calculateSplits(
            5500,
            "EQUAL",
            [sachin, rahul, amit, priya, sneha, rohan].map((m) => ({ memberId: m.id })),
            amit.id
          ),
        },
      },
    });

    // Day 4: Munnar Spice Garden & Chocolates Shopping (EXACT split)
    await prisma.expense.create({
      data: {
        groupId: group.id,
        payerId: sneha.id,
        title: "Spices, Homemade Chocolates & Tea",
        category: "Shopping",
        amount: 3450,
        splitType: "EXACT",
        notes: "Individual bags paid together at counter",
        date: dayOffset(4),
        splits: {
          create: calculateSplits(
            3450,
            "EXACT",
            [
              { memberId: sachin.id, shareValue: 650 },
              { memberId: rahul.id, shareValue: 400 },
              { memberId: amit.id, shareValue: 0 },
              { memberId: priya.id, shareValue: 850 },
              { memberId: sneha.id, shareValue: 750 },
              { memberId: rohan.id, shareValue: 300 },
              { memberId: ananya.id, shareValue: 500 },
              { memberId: karthik.id, shareValue: 0 },
            ],
            sneha.id
          ),
        },
      },
    });

    // Day 5: Alleppey Shikara Boat & Toddy Lunch (EQUAL all 8)
    await prisma.expense.create({
      data: {
        groupId: group.id,
        payerId: karthik.id,
        title: "Backwater Shikara & Karimeen Lunch",
        category: "Food",
        amount: 6840,
        splitType: "EQUAL",
        notes: "4-hour backwater cruise + seafood thali",
        date: dayOffset(3),
        splits: {
          create: calculateSplits(6840, "EQUAL", allIds, karthik.id),
        },
      },
    });

    // Day 6: Varkala Cliff Resort (Multi-payer: Rohan ₹11,000 + Ananya ₹9,000 = ₹20,000, EQUAL all 8)
    await prisma.expense.create({
      data: {
        groupId: group.id,
        payerId: rohan.id,
        title: "Varkala North Cliff Boutique Stay (3 Nights)",
        category: "Stay",
        amount: 20000,
        splitType: "EQUAL",
        notes: "Ocean-facing cottages near Helipad",
        date: dayOffset(2),
        payers: {
          create: [
            { memberId: rohan.id, amountPaid: 11000 },
            { memberId: ananya.id, amountPaid: 9000 },
          ],
        },
        splits: {
          create: calculateSplits(20000, "EQUAL", allIds, rohan.id),
        },
      },
    });

    // Day 7: Cliffside Cafe & Cocktails (SHARES split with 0 shares for non-drinkers Priya & Ananya!)
    await prisma.expense.create({
      data: {
        groupId: group.id,
        payerId: rahul.id,
        title: "Café del Mar Sunset Drinks & Starters",
        category: "Drinks",
        amount: 7200,
        splitType: "SHARES",
        notes: "2 shares cocktails, 1 share mocktails/snacks, 0 for skippers",
        date: dayOffset(1),
        splits: {
          create: calculateSplits(
            7200,
            "SHARES",
            [
              { memberId: sachin.id, shareValue: 2 },
              { memberId: rahul.id, shareValue: 2 },
              { memberId: amit.id, shareValue: 2 },
              { memberId: priya.id, shareValue: 0 },
              { memberId: sneha.id, shareValue: 1 },
              { memberId: rohan.id, shareValue: 2 },
              { memberId: ananya.id, shareValue: 0 },
              { memberId: karthik.id, shareValue: 1 },
            ],
            rahul.id
          ),
        },
      },
    });

    // Day 8: Kayaking at Munroe Island & Diesel Top-up (EQUAL all 8)
    await prisma.expense.create({
      data: {
        groupId: group.id,
        payerId: ananya.id,
        title: "Mangrove Kayaking + Highway Tolls & Diesel",
        category: "Activities",
        amount: 4999,
        splitType: "EQUAL",
        notes: "Morning kayaking session + final trip diesel",
        date: dayOffset(0),
        splits: {
          create: calculateSplits(4999, "EQUAL", allIds, ananya.id),
        },
      },
    });

    // Record 1 partial settlement mid-trip (Karthik paid Priya ₹2,000 upfront)
    await prisma.settlement.create({
      data: {
        groupId: group.id,
        payerId: karthik.id,
        payeeId: priya.id,
        amount: 2000,
        notes: "GPay partial advance for Munnar villa",
      },
    });

    return NextResponse.json({ success: true, slug: group.slug });
  } catch (error) {
    console.error("Error creating demo group:", error);
    return NextResponse.json({ error: "Failed to create demo group" }, { status: 500 });
  }
}
