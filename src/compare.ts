import { readFile } from "node:fs/promises";

import { CompareEntry, CompareResult } from "./types";

export async function compareMetrics(
	currentRunId: string,
	baselineRunId: string,
	currentMetricsPath: string,
	baselineMetricsPath: string,
): Promise<CompareResult> {
	const currentMetrics = await readMetricsFile(currentMetricsPath);
	const baselineMetrics = await readMetricsFile(baselineMetricsPath);
	if (!currentMetrics || !baselineMetrics) {
		return {
			hasMetrics: false,
			baselineRunId,
			currentMetricsPath,
			baselineMetricsPath,
			entries: [],
		};
	}

	const currentFlat = flattenMetrics(currentMetrics);
	const baselineFlat = flattenMetrics(baselineMetrics);
	const keys = new Set([...Object.keys(currentFlat), ...Object.keys(baselineFlat)]);
	const entries: CompareEntry[] = [...keys]
		.sort((a, b) => a.localeCompare(b))
		.map((key) => ({
			key,
			baseline: baselineFlat[key],
			current: currentFlat[key],
		}));

	return {
		hasMetrics: true,
		baselineRunId,
		currentMetricsPath,
		baselineMetricsPath,
		entries,
	};
}

export function renderCompareMarkdown(currentRunId: string, result: CompareResult): string {
	if (!result.hasMetrics) {
		return [
			`Comparison target: ${result.baselineRunId}`,
			"",
			"Structured metrics were not available for both runs.",
			`- Current metrics: ${result.currentMetricsPath}`,
			`- Baseline metrics: ${result.baselineMetricsPath}`,
		].join("\n");
	}

	const rows = result.entries.length === 0
		? ["- No shared metric keys were found."]
		: result.entries.map((entry) =>
			`- \`${entry.key}\`: baseline=${renderValue(entry.baseline)} -> current=${renderValue(entry.current)}`,
		);

	return [
		`Current run: ${currentRunId}`,
		`Baseline run: ${result.baselineRunId}`,
		"",
		...rows,
	].join("\n");
}

function renderValue(value: unknown): string {
	if (value === undefined) {
		return "missing";
	}
	if (typeof value === "string") {
		return JSON.stringify(value);
	}
	if (typeof value === "number" || typeof value === "boolean") {
		return String(value);
	}
	return JSON.stringify(value);
}

async function readMetricsFile(path: string): Promise<Record<string, unknown> | null> {
	try {
		const raw = await readFile(path, "utf8");
		const parsed = JSON.parse(raw);
		if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
			return null;
		}
		return parsed as Record<string, unknown>;
	} catch {
		return null;
	}
}

function flattenMetrics(
	input: Record<string, unknown>,
	prefix = "",
): Record<string, unknown> {
	const output: Record<string, unknown> = {};
	for (const [key, value] of Object.entries(input)) {
		const nextKey = prefix ? `${prefix}.${key}` : key;
		if (value && typeof value === "object" && !Array.isArray(value)) {
			Object.assign(output, flattenMetrics(value as Record<string, unknown>, nextKey));
			continue;
		}
		output[nextKey] = value;
	}
	return output;
}
