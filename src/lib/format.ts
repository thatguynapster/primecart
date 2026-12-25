/** Ghana cedi, as a merchant would read it on a receipt. */
export function formatGhs(amount: number): string {
	return new Intl.NumberFormat("en-GH", {
		style: "currency",
		currency: "GHS",
		minimumFractionDigits: 2
	}).format(amount);
}

/**
 * Whole days from now until `date`, floored at zero.
 *
 * Reading the clock lives here rather than in a component body: React's purity
 * rule rejects `Date.now()` during render, and a per-request value belongs in a
 * helper rather than inline in JSX regardless.
 */
export function daysUntil(date: Date): number {
	const msPerDay = 86_400_000;
	return Math.max(0, Math.ceil((date.getTime() - Date.now()) / msPerDay));
}

/**
 * "Wed 18 Nov, 14:05" in Accra time. For deadlines shown to people (a
 * payment hold, a trial end), where the clock time matters, not just the day.
 */
export function formatDeadline(date: Date): string {
	return new Intl.DateTimeFormat("en-GH", {
		weekday: "short",
		day: "numeric",
		month: "short",
		hour: "2-digit",
		minute: "2-digit",
		hour12: false,
		timeZone: "Africa/Accra"
	}).format(date);
}

/** "16 Feb 2027" in Accra time. */
export function formatLongDate(date: Date): string {
	return new Intl.DateTimeFormat("en-GB", {
		day: "numeric",
		month: "short",
		year: "numeric",
		timeZone: "Africa/Accra"
	}).format(date);
}

/** "16 Feb" in Accra time, for dates close enough not to need a year. */
export function formatShortDate(date: Date): string {
	return new Intl.DateTimeFormat("en-GB", {
		day: "numeric",
		month: "short",
		timeZone: "Africa/Accra"
	}).format(date);
}

/** "3 hours", "40 minutes" until `date`; "" once it has passed. */
export function timeLeftUntil(date: Date): string {
	const minutes = Math.floor((date.getTime() - Date.now()) / 60_000);
	if (minutes <= 0) return "";
	if (minutes < 60) return `${minutes} ${minutes === 1 ? "minute" : "minutes"}`;
	const hours = Math.floor(minutes / 60);
	return `${hours} ${hours === 1 ? "hour" : "hours"}`;
}

/** Whether `date` has already passed. Same purity reasoning as `daysUntil`. */
export function isPast(date: Date): boolean {
	return date.getTime() < Date.now();
}

/**
 * "5 minutes ago", "Yesterday", "Last week" — how a merchant actually reads
 * a timestamp at a glance, rather than parsing "16 Aug". Falls back to a
 * plain date past a year, where "14 months ago" stops being more readable
 * than the date itself.
 *
 * Reads the clock at call time — same reasoning as `daysUntil` above, so this
 * is called from a Server Component's render, not `new Date()` inline in JSX.
 */
export function formatRelativeDate(date: Date | string): string {
	const target = typeof date === "string" ? new Date(date) : date;
	const seconds = Math.max(
		0,
		Math.floor((Date.now() - target.getTime()) / 1000)
	);

	if (seconds < 45) return "Just now";

	const minutes = Math.floor(seconds / 60);
	if (minutes < 60) return `${minutes} minute${minutes === 1 ? "" : "s"} ago`;

	const hours = Math.floor(minutes / 60);
	if (hours < 24) return `${hours} hour${hours === 1 ? "" : "s"} ago`;

	const days = Math.floor(hours / 24);
	if (days === 1) return "Yesterday";
	if (days < 7) return `${days} days ago`;
	if (days < 14) return "Last week";
	if (days < 30) return `${Math.floor(days / 7)} weeks ago`;

	const months = Math.floor(days / 30);
	if (months < 12)
		return months === 1 ? "Last month" : `${months} months ago`;

	// const years = Math.floor(days / 365);
	// if (years === 1) return "Last year";
	// if (years < 5) return `${years} years ago`;

	return target.toLocaleDateString("en-GH", {
		day: "numeric",
		month: "short",
		year: "numeric"
	});
}
