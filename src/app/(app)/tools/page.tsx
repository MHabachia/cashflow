import { requireUser } from "@/lib/session";
import { db } from "@/lib/db";
import { bankAccounts } from "@/lib/db/schema";
import { and, eq } from "drizzle-orm";
import { ToolsHubView } from "@/components/tools/tools-hub-view";

export default async function ToolsPage() {
  const user = await requireUser();

  const paypalAccount = db
    .select({ id: bankAccounts.id })
    .from(bankAccounts)
    .where(and(eq(bankAccounts.userId, user.id), eq(bankAccounts.accountType, "paypal")))
    .limit(1)
    .get();

  return (
    <ToolsHubView
      hasPaypalAccount={Boolean(paypalAccount)}
      isAdmin={(user as { role?: string }).role === "admin"}
    />
  );
}
