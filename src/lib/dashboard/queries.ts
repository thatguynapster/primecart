import { aggregate, isoDate, oid } from "@/lib/db/aggregate";
import { PAGE_SIZE, pageInfo, type PageInfo } from "@/lib/dashboard/pagination";
import { HAS_HOLD } from "@/lib/orders/expiry-filter";
import { LEGACY_D16_FEE_CAP_PESEWAS, STOREFRONT_FEE_RATE } from "@/lib/paystack";

/**
 * Dashboard reporting.
 *
 * Aggregation pipelines rather than `findMany`, per the handover — these roll
 * up money and counts, and doing that in JavaScript means loading whole
 * collections to add up a few numbers.
 *
 * `merchantId` is the first condition of every `$match`. It arrives from the
 * Clerk session via `requireMerchant`, never from the client.
 *
 * `aggregate`, `oid` and `isoDate` live in src/lib/db/aggregate.ts — the
 * storefront's own best-seller/category rollups (src/lib/storefront/) need
 * the same raw-pipeline plumbing, so it is shared rather than duplicated.
 */

/**
 * An order's sales value: what was paid minus the delivery fee, which mostly
 * goes to a rider and isn't the shop's revenue. Orders from before delivery
 * fees have no such field. The 3% on delivery still counts as a cost, since
 * the merchant pays it (platformFee is on the full total).
 */
const SALES = {
	$subtract: ["$total", { $ifNull: ["$deliveryFee", 0] }]
};

function daysAgo(days: number): Date {
	return new Date(Date.now() - days * 86_400_000);
}

// ---------------------------------------------------------------------------
// Overview
// ---------------------------------------------------------------------------

/**
 * Orders still in hand, of any age: not yet delivered, cancelled or expired.
 * Leaves out a storefront order whose shopper is still on Paystack (unpaid,
 * with a hold): it becomes an order when paid, or expires within minutes.
 * Keeps a late payment on an expired order, which needs the merchant.
 */
const OPEN_ORDER = {
	$or: [
		{
			status: { $in: ["PENDING", "CONFIRMED", "PROCESSING", "SHIPPED"] },
			$nor: [
				{
					status: "PENDING",
					paymentStatus: "UNPAID",
					reservedUntil: { $gt: isoDate(HAS_HOLD) }
				}
			]
		},
		{ status: "EXPIRED", paymentStatus: "PAID" }
	]
};

export type OverviewKpis = {
	revenue: number;
	/** Paid in the last 30 days. */
	orders: number;
	/** In hand now, of any age (OPEN_ORDER). */
	openOrders: number;
	/** Of those, new ones the merchant hasn't confirmed. */
	newOrders: number;
	averageOrder: number;
	stockValue: number;
	lowStockCount: number;
};

export async function getOverviewKpis(
	merchantId: string
): Promise<OverviewKpis> {
	const [sales, open, stock, low] = await Promise.all([
		// Paid orders only — an unpaid reservation is not revenue.
		aggregate<{ revenue: number; orders: number }>("Order", [
			{
				$match: {
					merchantId: oid(merchantId),
					paymentStatus: "PAID",
					createdAt: { $gte: isoDate(daysAgo(30)) }
				}
			},
			{
				$group: {
					_id: null,
					revenue: { $sum: SALES },
					orders: { $sum: 1 }
				}
			}
		]),

		aggregate<{ open: number; fresh: number }>("Order", [
			{ $match: { merchantId: oid(merchantId), ...OPEN_ORDER } },
			{
				$group: {
					_id: null,
					open: { $sum: 1 },
					fresh: { $sum: { $cond: [{ $eq: ["$status", "PENDING"] }, 1, 0] } }
				}
			}
		]),

		aggregate<{ value: number }>("Product", [
			{ $match: { merchantId: oid(merchantId), isActive: true } },
			{ $unwind: "$variants" },
			{ $match: { "variants.isActive": true } },
			{
				$group: {
					_id: null,
					value: {
						$sum: {
							$multiply: ["$variants.price", "$variants.stock"]
						}
					}
				}
			}
		]),

		aggregate<{ count: number }>("Product", [
			{ $match: { merchantId: oid(merchantId), isActive: true } },
			{ $unwind: "$variants" },
			{
				$match: {
					"variants.isActive": true,
					$expr: {
						$lte: ["$variants.stock", "$variants.lowStockThreshold"]
					}
				}
			},
			{ $count: "count" }
		])
	]);

	const revenue = sales[0]?.revenue ?? 0;
	const orders = sales[0]?.orders ?? 0;

	return {
		revenue,
		orders,
		openOrders: open[0]?.open ?? 0,
		newOrders: open[0]?.fresh ?? 0,
		averageOrder: orders > 0 ? revenue / orders : 0,
		stockValue: stock[0]?.value ?? 0,
		lowStockCount: low[0]?.count ?? 0
	};
}

export type DayBar = { label: string; value: number };

/** Paid revenue per calendar day, keyed `YYYY-MM-DD`, over the trailing window. */
async function dailyPaidTotals(
	merchantId: string,
	days: number
): Promise<Map<string, number>> {
	const rows = await aggregate<{ _id: string; total: number }>("Order", [
		{
			$match: {
				merchantId: oid(merchantId),
				paymentStatus: "PAID",
				createdAt: { $gte: isoDate(daysAgo(days - 1)) }
			}
		},
		{
			$group: {
				_id: {
					$dateToString: { format: "%Y-%m-%d", date: "$createdAt" }
				},
				total: { $sum: SALES }
			}
		}
	]);

	return new Map(rows.map((row) => [row._id, row.total]));
}

/** Paid revenue per day for the last 14 days, gaps filled with zero. */
export async function getSalesSeries(merchantId: string): Promise<DayBar[]> {
	const byDay = await dailyPaidTotals(merchantId, 14);
	const out: DayBar[] = [];

	// Built forwards from 13 days ago so the chart always has 14 columns, even
	// for a shop with no sales yet.
	for (let i = 13; i >= 0; i -= 1) {
		const date = new Date(Date.now() - i * 86_400_000);
		const key = date.toISOString().slice(0, 10);
		out.push({
			label: date.toLocaleDateString("en-GH", { weekday: "narrow" }),
			value: byDay.get(key) ?? 0
		});
	}

	return out;
}

export type BestSeller = { name: string; sold: number };

export async function getBestSellers(
	merchantId: string,
	limit = 4
): Promise<BestSeller[]> {
	return aggregate<BestSeller>("Order", [
		{ $match: { merchantId: oid(merchantId), paymentStatus: "PAID" } },
		{ $unwind: "$lineItems" },
		{
			$group: {
				_id: "$lineItems.productName",
				sold: { $sum: "$lineItems.quantity" }
			}
		},
		{ $sort: { sold: -1 } },
		{ $limit: limit },
		{ $project: { _id: 0, name: "$_id", sold: 1 } }
	]);
}

export type FeedOrder = {
	id: string;
	customer: string;
	item: string;
	total: number;
	createdAt: string;
};

/** Most recent storefront orders, for the live feed. */
export async function getLiveFeed(
	merchantId: string,
	limit = 5
): Promise<FeedOrder[]> {
	const rows = await aggregate<{
		_id: { $oid: string };
		customerName?: string;
		lineItems: { productName: string }[];
		total: number;
		createdAt: { $date: string };
	}>("Order", [
		{ $match: { merchantId: oid(merchantId), source: "STOREFRONT" } },
		{ $sort: { createdAt: -1 } },
		{ $limit: limit },
		{
			$project: {
				total: 1,
				createdAt: 1,
				lineItems: 1,
				customerName: "$shippingAddress.name"
			}
		}
	]);

	return rows.map((row) => ({
		id: row._id.$oid,
		customer: row.customerName ?? "Guest",
		item: row.lineItems?.[0]?.productName ?? "Order",
		total: row.total,
		createdAt: row.createdAt.$date
	}));
}

// ---------------------------------------------------------------------------
// Orders
// ---------------------------------------------------------------------------

export type SavedView =
	| "all"
	| "unpaid"
	| "fulfil"
	| "storefront"
	| "whatsapp"
	| "needs_review";

/** Filter semantics come straight from the handoff. */
function viewFilter(view: SavedView): Record<string, unknown> {
	switch (view) {
		case "unpaid":
			// Open orders still waiting on money. Expired/cancelled ones are
			// unpaid too, but there is nothing left to collect on them.
			return {
				paymentStatus: "UNPAID",
				status: { $nin: ["CANCELLED", "EXPIRED"] }
			};
		case "fulfil":
			return { status: { $in: ["CONFIRMED", "PROCESSING"] } };
		case "storefront":
			return { source: "STOREFRONT" };
		case "whatsapp":
			// Typed in as a WhatsApp sale, or placed on the shop from a link
			// shared there.
			return {
				$or: [
					{ source: "WHATSAPP" },
					{ "trafficSource.source": { $in: ["whatsapp", "whatsapp_status"] } }
				]
			};
		// Task 10.8: a late Paystack payment that arrived after its order's
		// reservation had already expired. Recorded as paid, but never advanced,
		// since the stock it needs is not guaranteed to still exist — see the
		// Paystack webhook's settleFromExpired for how an order lands here.
		case "needs_review":
			return { status: "EXPIRED", paymentStatus: "PAID" };
		default:
			return {};
	}
}

export type OrderRow = {
	id: string;
	orderNumber: string;
	customer: string;
	channel: string;
	/** The platform a storefront buyer came from, when known. */
	trafficSource: string | null;
	status: string;
	paymentStatus: string;
	/** D-18c: false = checkout-off order whose stock isn't taken yet. */
	stockReserved: boolean | null;
	total: number;
	createdAt: string;
};

export async function listOrders(
	merchantId: string,
	view: SavedView,
	requestedPage: unknown
): Promise<{ rows: OrderRow[]; info: PageInfo }> {
	const match = {
		merchantId: oid(merchantId),
		...viewFilter(view)
	};

	// Counted first: which rows to read depends on how many pages there are.
	const counted = await aggregate<{ count: number }>("Order", [
		{ $match: match },
		{ $count: "count" }
	]);
	const info = pageInfo(requestedPage, counted[0]?.count ?? 0);

	const rows = await aggregate<{
		_id: { $oid: string };
		orderNumber: string;
		customerName?: string;
		source: string;
		trafficSource?: { source: string } | null;
		status: string;
		paymentStatus: string;
		stockReserved?: boolean | null;
		total: number;
		createdAt: { $date: string };
	}>("Order", [
		{ $match: match },
		// _id settles ties, so no order repeats or goes missing between pages.
		{ $sort: { createdAt: -1, _id: -1 } },
		{ $skip: info.skip },
		{ $limit: PAGE_SIZE },
		// shippingAddress is only set when an order has a delivery address —
		// a manual sale without one (e.g. a walk-in pickup) still has a
		// Customer record from findOrCreateCustomer, so that is the fallback
		// rather than "Guest". Storefront orders always have both, so this
		// only changes behaviour for manual/WhatsApp orders.
		{
			$lookup: {
				from: "Customer",
				localField: "customerId",
				foreignField: "_id",
				as: "matchedCustomer"
			}
		},
		{
			$project: {
				orderNumber: 1,
				source: 1,
				trafficSource: 1,
				status: 1,
				paymentStatus: 1,
				stockReserved: 1,
				total: 1,
				createdAt: 1,
				customerName: {
					$ifNull: [
						"$shippingAddress.name",
						{ $first: "$matchedCustomer.name" }
					]
				}
			}
		}
	]);

	return {
		rows: rows.map((row) => ({
			id: row._id.$oid,
			orderNumber: row.orderNumber,
			customer: row.customerName ?? "Guest",
			channel: row.source,
			trafficSource: row.trafficSource?.source ?? null,
			status: row.status,
			paymentStatus: row.paymentStatus,
			stockReserved: row.stockReserved ?? null,
			total: row.total,
			createdAt: row.createdAt.$date
		})),
		info
	};
}

/**
 * Orders awaiting action — the rail's badge.
 *
 * Counts orders mid-fulfilment (CONFIRMED/PROCESSING) plus the needs-review
 * state from task 10.8 — a paid order stuck at EXPIRED is exactly the kind of
 * thing this badge exists to surface, even though it isn't "to fulfil" in the
 * ordinary sense.
 *
 * D-18: plus new checkout-off storefront orders (PENDING, unpaid, stock not
 * taken). The merchant has to message the buyer to confirm and arrange
 * payment, and nothing else will prompt them to.
 */
export async function countOrdersNeedingAction(
	merchantId: string
): Promise<number> {
	const rows = await aggregate<{ count: number }>("Order", [
		{
			$match: {
				merchantId: oid(merchantId),
				$or: [
					{ status: { $in: ["CONFIRMED", "PROCESSING"] } },
					{ status: "EXPIRED", paymentStatus: "PAID" },
					{ status: "PENDING", paymentStatus: "UNPAID", stockReserved: false }
				]
			}
		},
		{ $count: "count" }
	]);

	return rows[0]?.count ?? 0;
}

// ---------------------------------------------------------------------------
// Customers
// ---------------------------------------------------------------------------

export type CustomerRow = {
	id: string;
	name: string;
	contact: string;
	orders: number;
	spent: number;
	lastOrder: string | null;
};

export async function listCustomers(
	merchantId: string,
	requestedPage: unknown
): Promise<{ rows: CustomerRow[]; info: PageInfo }> {
	const counted = await aggregate<{ count: number }>("Customer", [
		{ $match: { merchantId: oid(merchantId) } },
		{ $count: "count" }
	]);
	const info = pageInfo(requestedPage, counted[0]?.count ?? 0);

	const rows = await aggregate<{
		_id: { $oid: string };
		name: string;
		email?: string | null;
		phone?: string | null;
		orders: number;
		spent: number;
		lastOrder?: { $date: string } | null;
	}>("Customer", [
		{ $match: { merchantId: oid(merchantId) } },
		{
			// `orders` and `lastOrder` count every order this customer has placed,
			// paid or not — matching getCustomerOrders() on the detail page, which
			// has no reason to hide an unpaid or still-pending order from a
			// merchant looking at someone's history. Only `spent` is paid-only,
			// since an unpaid order isn't revenue. Previously the whole pipeline
			// was paid-only, so a customer with only unpaid orders showed 0 orders
			// and no last-order date here while the detail page showed both.
			$lookup: {
				from: "Order",
				let: { customerId: "$_id" },
				pipeline: [
					{
						$match: {
							$expr: { $eq: ["$customerId", "$$customerId"] }
						}
					},
					{
						$group: {
							_id: null,
							orders: { $sum: 1 },
							spent: {
								$sum: {
									$cond: [
										{ $eq: ["$paymentStatus", "PAID"] },
										SALES,
										0
									]
								}
							},
							lastOrder: { $max: "$createdAt" }
						}
					}
				],
				as: "stats"
			}
		},
		{
			$project: {
				name: 1,
				email: 1,
				phone: 1,
				orders: { $ifNull: [{ $first: "$stats.orders" }, 0] },
				spent: { $ifNull: [{ $first: "$stats.spent" }, 0] },
				lastOrder: { $first: "$stats.lastOrder" }
			}
		},
		// _id settles ties: many customers have spent the same, often nothing.
		{ $sort: { spent: -1, _id: -1 } },
		{ $skip: info.skip },
		{ $limit: PAGE_SIZE }
	]);

	const customers = rows.map((row) => ({
		id: row._id.$oid,
		name: row.name,
		contact: row.email ?? row.phone ?? "—",
		orders: row.orders,
		spent: row.spent,
		lastOrder: row.lastOrder?.$date ?? null
	}));

	return { rows: customers, info };
}

// ---------------------------------------------------------------------------
// Analytics
// ---------------------------------------------------------------------------

// DEV-6 (Phase 15), §A.5. `platformFee`/`lineItems.costPrice` are both
// optional — null means "unknown cost" or "pre-D-16 order", never 0 (see
// docs/PROFIT_AND_CUSTOMIZATION.md §0). Revenue, cost and coverage describe
// only the subset of paid line items with a known cost; fees are subtracted
// across every paid order regardless of coverage, which understates net
// profit slightly rather than overstating it — the safer direction.
export type ProfitSummary = {
	revenue: number; // all paid line revenue
	costedRevenue: number; // revenue from lines with a known cost
	cost: number; // cost of those lines only
	grossProfit: number; // costedRevenue − cost
	platformFees: number; // PrimeCart's cut across all paid orders
	netProfit: number; // grossProfit − platformFees
	coverage: number; // costedRevenue / revenue, 0..1
};

type ProfitFacetResult = {
	fees?: { fees: number }[];
	lines?: { revenue: number; costedRevenue: number; cost: number }[];
};

export async function getProfitSummary(
	merchantId: string,
	sinceDate: Date
): Promise<ProfitSummary> {
	// In GHS, matching Order.total/platformFee. Only used for the legacy
	// fallback below — new orders always carry a platformFee snapshot (D-18b
	// removed the cap for them).
	const feeCapGhs = LEGACY_D16_FEE_CAP_PESEWAS / 100;

	const [result] = await aggregate<ProfitFacetResult>("Order", [
		{
			$match: {
				merchantId: oid(merchantId),
				paymentStatus: "PAID",
				createdAt: { $gte: isoDate(sinceDate) }
			}
		},
		// Order-level fee first, before $unwind multiplies orders into lines.
		// Falls back to 3% under D-16's GHS 100 cap for storefront orders placed
		// before `platformFee` existed (pre-2026-10-06) — the terms those orders
		// were actually charged under. Possibly off by the cap for pre-D-16,
		// uncapped ones. Acceptable (see §A.5).
		{
			$set: {
				fee: {
					$ifNull: [
						"$platformFee",
						{
							$cond: [
								{ $eq: ["$source", "STOREFRONT"] },
								{
									$min: [
										{ $multiply: ["$total", STOREFRONT_FEE_RATE] },
										feeCapGhs
									]
								},
								0
							]
						}
					]
				}
			}
		},
		{
			$facet: {
				fees: [{ $group: { _id: null, fees: { $sum: "$fee" } } }],
				lines: [
					{ $unwind: "$lineItems" },
					{
						$group: {
							_id: null,
							revenue: { $sum: "$lineItems.subtotal" },
							costedRevenue: {
								$sum: {
									$cond: [
										{
											$ne: [
												{ $ifNull: ["$lineItems.costPrice", null] },
												null
											]
										},
										"$lineItems.subtotal",
										0
									]
								}
							},
							cost: {
								$sum: {
									$multiply: [
										{ $ifNull: ["$lineItems.costPrice", 0] },
										"$lineItems.quantity"
									]
								}
							}
						}
					}
				]
			}
		}
	]);

	const platformFees = result?.fees?.[0]?.fees ?? 0;
	const lines = result?.lines?.[0];
	const revenue = lines?.revenue ?? 0;
	const costedRevenue = lines?.costedRevenue ?? 0;
	const cost = lines?.cost ?? 0;
	const grossProfit = costedRevenue - cost;

	return {
		revenue,
		costedRevenue,
		cost,
		grossProfit,
		platformFees,
		netProfit: grossProfit - platformFees,
		coverage: revenue > 0 ? costedRevenue / revenue : 0
	};
}

export type AnalyticsKpis = {
	revenue: number;
	orders: number;
	repeatRate: number;
	refunds: number;
	profit: ProfitSummary;
};

export async function getAnalyticsKpis(
	merchantId: string
): Promise<AnalyticsKpis> {
	const since = isoDate(daysAgo(365));

	// Bundled into this Promise.all, not awaited separately, so the analytics
	// page stays one round-trip (§A.5).
	const [totals, repeat, refunds, profit] = await Promise.all([
		aggregate<{ revenue: number; orders: number }>("Order", [
			{
				$match: {
					merchantId: oid(merchantId),
					paymentStatus: "PAID",
					createdAt: { $gte: since }
				}
			},
			{
				$group: {
					_id: null,
					revenue: { $sum: SALES },
					orders: { $sum: 1 }
				}
			}
		]),

		// Customers with more than one paid order, over customers with any.
		aggregate<{ repeat: number; total: number }>("Order", [
			{
				$match: {
					merchantId: oid(merchantId),
					paymentStatus: "PAID",
					customerId: { $ne: null }
				}
			},
			{ $group: { _id: "$customerId", orders: { $sum: 1 } } },
			{
				$group: {
					_id: null,
					total: { $sum: 1 },
					repeat: { $sum: { $cond: [{ $gt: ["$orders", 1] }, 1, 0] } }
				}
			}
		]),

		aggregate<{ count: number }>("Order", [
			{
				$match: {
					merchantId: oid(merchantId),
					paymentStatus: "REFUNDED"
				}
			},
			{ $count: "count" }
		]),

		getProfitSummary(merchantId, daysAgo(365))
	]);

	const repeatRow = repeat[0];

	return {
		revenue: totals[0]?.revenue ?? 0,
		orders: totals[0]?.orders ?? 0,
		repeatRate:
			repeatRow && repeatRow.total > 0
				? repeatRow.repeat / repeatRow.total
				: 0,
		refunds: refunds[0]?.count ?? 0,
		profit
	};
}

export async function getMonthlyRevenue(merchantId: string): Promise<DayBar[]> {
	const rows = await aggregate<{ _id: string; total: number }>("Order", [
		{
			$match: {
				merchantId: oid(merchantId),
				paymentStatus: "PAID",
				createdAt: { $gte: isoDate(daysAgo(365)) }
			}
		},
		{
			$group: {
				_id: { $dateToString: { format: "%Y-%m", date: "$createdAt" } },
				total: { $sum: SALES }
			}
		}
	]);

	const byMonth = new Map(rows.map((row) => [row._id, row.total]));
	const out: DayBar[] = [];
	const now = new Date();

	for (let i = 11; i >= 0; i -= 1) {
		const date = new Date(now.getFullYear(), now.getMonth() - i, 1);
		const key = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}`;
		out.push({
			label: date.toLocaleDateString("en-GH", { month: "short" }),
			value: byMonth.get(key) ?? 0
		});
	}

	return out;
}

export type SalesGranularity = "daily" | "weekly" | "monthly";

/**
 * Total sales at a chosen granularity (handoff §7 Reporting: "daily / weekly
 * / monthly view"). Daily and weekly both bucket the same trailing window of
 * calendar days — weekly just sums seven of those buckets at a time — so
 * "this week" always means the 7 days ending today, not a calendar week that
 * might be mostly in the future. Monthly reuses `getMonthlyRevenue`'s true
 * calendar-month buckets, which is what a merchant comparing month to month
 * actually wants.
 */
export async function getSalesReport(
	merchantId: string,
	granularity: SalesGranularity
): Promise<DayBar[]> {
	if (granularity === "monthly") return getMonthlyRevenue(merchantId);

	const bucketDays = granularity === "weekly" ? 7 : 1;
	const bucketCount = granularity === "weekly" ? 12 : 14;
	const totalDays = bucketDays * bucketCount;

	const byDay = await dailyPaidTotals(merchantId, totalDays);

	// Daily buckets, oldest first, then chunked into `bucketDays`-wide groups —
	// a single walk covers both granularities.
	const days: number[] = [];
	const dayLabels: string[] = [];
	for (let i = totalDays - 1; i >= 0; i -= 1) {
		const date = new Date(Date.now() - i * 86_400_000);
		const key = date.toISOString().slice(0, 10);
		days.push(byDay.get(key) ?? 0);
		// Day-of-month only — mobile-first means up to 14 (daily) or 12 (weekly)
		// columns have to fit a narrow chart; the full date is available on hover
		// via the bar's own title in sales-report.tsx.
		dayLabels.push(date.toLocaleDateString("en-GH", { day: "numeric" }));
	}

	const out: DayBar[] = [];
	for (let i = 0; i < days.length; i += bucketDays) {
		const chunk = days.slice(i, i + bucketDays);
		out.push({
			label: dayLabels[i], // the bucket's first (oldest) day
			value: chunk.reduce((sum, value) => sum + value, 0)
		});
	}

	return out;
}

export type ChannelSplit = { name: string; orders: number; share: number };

export async function getChannelSplit(
	merchantId: string
): Promise<ChannelSplit[]> {
	const rows = await aggregate<{ _id: string; orders: number }>("Order", [
		{ $match: { merchantId: oid(merchantId) } },
		{ $group: { _id: "$source", orders: { $sum: 1 } } }
	]);

	const bySource = new Map(rows.map((row) => [row._id, row.orders]));
	const total = rows.reduce((sum, row) => sum + row.orders, 0);

	return [
		{ key: "STOREFRONT", name: "Storefront" },
		{ key: "MANUAL", name: "Manual" },
		{ key: "WHATSAPP", name: "WhatsApp" }
	].map(({ key, name }) => {
		const orders = bySource.get(key) ?? 0;
		return { name, orders, share: total > 0 ? orders / total : 0 };
	});
}

export type TrafficSplit = {
	/** Most orders first. `share` is of the orders whose source is known. */
	sources: { source: string; orders: number; share: number }[];
	unknown: number;
};

/**
 * Which platforms the shop's own orders came from, over 12 months. Cancelled
 * and expired orders are left out: they brought no sale.
 */
export async function getTrafficSplit(merchantId: string): Promise<TrafficSplit> {
	const rows = await aggregate<{ _id: string | null; orders: number }>("Order", [
		{
			$match: {
				merchantId: oid(merchantId),
				source: "STOREFRONT",
				status: { $nin: ["CANCELLED", "EXPIRED"] },
				createdAt: { $gte: isoDate(daysAgo(365)) }
			}
		},
		{
			$group: {
				_id: { $ifNull: ["$trafficSource.source", null] },
				orders: { $sum: 1 }
			}
		},
		{ $sort: { orders: -1, _id: 1 } }
	]);

	const known = rows.filter((row) => row._id !== null);
	const total = known.reduce((sum, row) => sum + row.orders, 0);
	return {
		sources: known.map((row) => ({
			source: row._id!,
			orders: row.orders,
			share: row.orders / total
		})),
		unknown: rows.find((row) => row._id === null)?.orders ?? 0
	};
}

export type CategoryStock = { name: string; units: number; value: number };

export async function getStockValueByCategory(
	merchantId: string
): Promise<CategoryStock[]> {
	const rows = await aggregate<{
		_id: string | null;
		units: number;
		value: number;
	}>("Product", [
		{ $match: { merchantId: oid(merchantId), isActive: true } },
		{ $unwind: "$variants" },
		{ $match: { "variants.isActive": true } },
		{
			$group: {
				_id: "$category",
				units: { $sum: "$variants.stock" },
				value: {
					$sum: { $multiply: ["$variants.price", "$variants.stock"] }
				}
			}
		},
		{ $sort: { value: -1 } }
	]);

	return rows.map((row) => ({
		name: row._id ?? "Uncategorised",
		units: row.units,
		value: row.value
	}));
}
