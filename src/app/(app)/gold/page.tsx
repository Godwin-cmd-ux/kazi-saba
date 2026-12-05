import type { Metadata } from "next";
import { GoldOverviewView, type GoldOverviewData } from "@/components/gold/overview";
import { requireUser } from "@/lib/auth/session";
import { prisma } from "@/lib/db";
import { getDictionary } from "@/lib/locale";
import { assertPageAccess, canDo } from "@/lib/hr/access";
import { superAdminOnly } from "@/lib/finance/visibility";
import { totalCustody } from "@/lib/gold/ledger";
import { recentDayBuckets, seriesStart, sumByDay } from "@/lib/charts";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getDictionary();
  return { title: t.gold.overview.title };
}

export default async function GoldOverviewPage() {
  const [{ t, locale }, user] = await Promise.all([getDictionary(), requireUser()]);
  assertPageAccess(user, ["gold.purchases.view"]);

  const localeKey = locale === "sw" ? "sw-TZ" : "en-GB";
  const roleKeys = user.roles.map((role) => role.key);
  const trendBuckets = recentDayBuckets(7, localeKey);
  const trendStart = seriesStart(trendBuckets);

  const [pendingKyc, purchasesToApprove, salesToApprove, inTransit, management] =
    await Promise.all([
      prisma.sellerKyc.count({ where: { status: "PENDING" } }),
      prisma.goldPurchase.count({ where: { status: "SUBMITTED" } }),
      prisma.goldSale.count({ where: { status: "SUBMITTED" } }),
      prisma.goldTransfer.count({ where: { status: "IN_TRANSIT" } }),
      superAdminOnly(roleKeys, async () => {
        const [custody, lots, purchaseTrendRows] = await Promise.all([
          totalCustody(prisma),
          prisma.goldLot.count(),
          prisma.goldPurchase.findMany({
            where: {
              purchaseDate: { gte: trendStart },
              status: { in: ["APPROVED", "RECEIVED"] },
            },
            select: { purchaseDate: true, fineWeight: true },
          }),
        ]);
        const purchaseByDay = sumByDay(
          purchaseTrendRows,
          (row) => row.purchaseDate,
          (row) => Number(row.fineWeight),
          trendBuckets,
        );

        return {
          custody,
          lots,
          purchaseTrend: trendBuckets.map((bucket, index) => ({
            label: bucket.label,
            value: purchaseByDay[index],
          })),
        };
      }),
    ]);

  const data: GoldOverviewData = {
    pendingKyc,
    purchasesToApprove,
    salesToApprove,
    inTransit,
    management,
  };

  return (
    <GoldOverviewView
      t={t}
      localeKey={localeKey}
      data={data}
      showManagement={management !== null}
      can={{
        newKyc: canDo(user, "gold.kyc.create"),
        newPurchase: canDo(user, "gold.purchases.create"),
        newTransfer: canDo(user, "gold.transfers.create"),
        newSale: canDo(user, "gold.sales.create"),
      }}
    />
  );
}
