import { NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth";
import { fetchCreditLedgerForUser } from "@/lib/credits/service";

export async function GET() {
  const user = await getSessionUser();
  if (!user) {
    return NextResponse.json(
      { error: "Authentication required.", code: "UNAUTHORIZED" },
      { status: 401, headers: { "Cache-Control": "no-store" } }
    );
  }

  const ledger = await fetchCreditLedgerForUser(user);
  return NextResponse.json(ledger, {
    status: 200,
    headers: { "Cache-Control": "no-store" },
  });
}

function rejectMutation() {
  return NextResponse.json(
    {
      error: "Credit balances and ledger entries cannot be modified from client requests.",
      code: "FORBIDDEN_MUTATION",
    },
    { status: 403 }
  );
}

export async function POST() {
  return rejectMutation();
}

export async function PATCH() {
  return rejectMutation();
}

export async function PUT() {
  return rejectMutation();
}

export async function DELETE() {
  return rejectMutation();
}
