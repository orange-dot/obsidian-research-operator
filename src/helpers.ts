import { App, FileSystemAdapter, normalizePath, parseYaml, stringifyYaml } from "obsidian";

import { ParsedNoteDocument, ProjectBinding } from "./types";

export function splitFrontmatter(text: string): ParsedNoteDocument {
	if (!text.startsWith("---\n")) {
		return { frontmatter: {}, body: text, hasFrontmatter: false };
	}

	const endMarker = "\n---\n";
	const endIndex = text.indexOf(endMarker, 4);
	if (endIndex === -1) {
		return { frontmatter: {}, body: text, hasFrontmatter: false };
	}

	const rawFrontmatter = text.slice(4, endIndex);
	const body = text.slice(endIndex + endMarker.length);

	try {
		const parsed = parseYaml(rawFrontmatter);
		return {
			frontmatter: isPlainObject(parsed) ? parsed : {},
			body,
			hasFrontmatter: true,
		};
	} catch {
		return { frontmatter: {}, body: text, hasFrontmatter: false };
	}
}

export function composeMarkdown(frontmatter: Record<string, unknown>, body: string): string {
	const normalizedBody = body.replace(/^\n+/, "").replace(/\s+$/, "") + "\n";
	if (Object.keys(frontmatter).length === 0) {
		return normalizedBody;
	}

	const yaml = stringifyYaml(frontmatter).trim();
	return `---\n${yaml}\n---\n\n${normalizedBody}`;
}

export function isPlainObject(value: unknown): value is Record<string, unknown> {
	return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

export function asString(value: unknown): string | null {
	return typeof value === "string" && value.trim().length > 0 ? value.trim() : null;
}

export function asStringArray(value: unknown): string[] {
	if (!Array.isArray(value)) {
		return [];
	}
	return value.filter((item): item is string => typeof item === "string" && item.trim().length > 0);
}

export function asNumber(value: unknown): number | null {
	return typeof value === "number" && Number.isFinite(value) ? value : null;
}

export function asBoolean(value: unknown): boolean {
	return value === true;
}

export function slugify(value: string): string {
	return value
		.toLowerCase()
		.trim()
		.replace(/[^a-z0-9]+/g, "-")
		.replace(/^-+|-+$/g, "")
		.slice(0, 64) || "item";
}

export function nowIso(): string {
	return new Date().toISOString();
}

export function dateStampCompact(date = new Date()): string {
	return date.toISOString().replace(/[-:TZ.]/g, "").slice(0, 14);
}

export function randomSuffix(): string {
	return Math.random().toString(36).slice(2, 8);
}

export function buildRunId(experimentId: string): string {
	return `${experimentId}-${dateStampCompact()}-${randomSuffix()}`;
}

export function normalizeVaultPath(path: string): string {
	return normalizePath(path);
}

export function getVaultBasePath(app: App): string | null {
	if (app.vault.adapter instanceof FileSystemAdapter) {
		return app.vault.adapter.getBasePath();
	}
	return null;
}

export function projectVaultRoot(project: ProjectBinding): string {
	return normalizeVaultPath(project.vaultFolder);
}

export function projectReadmePath(project: ProjectBinding): string {
	return normalizeVaultPath(`${projectVaultRoot(project)}/README.md`);
}

export function experimentsFolder(project: ProjectBinding): string {
	return normalizeVaultPath(`${projectVaultRoot(project)}/experiments`);
}

export function runsFolder(project: ProjectBinding): string {
	return normalizeVaultPath(`${projectVaultRoot(project)}/runs`);
}

export function decisionsFolder(project: ProjectBinding): string {
	return normalizeVaultPath(`${projectVaultRoot(project)}/decisions`);
}

export function artifactsFolder(project: ProjectBinding): string {
	return normalizeVaultPath(`${projectVaultRoot(project)}/artifacts`);
}

export function experimentNotePath(project: ProjectBinding, experimentId: string): string {
	return normalizeVaultPath(`${experimentsFolder(project)}/${experimentId}.md`);
}

export function runNotePath(project: ProjectBinding, runId: string): string {
	return normalizeVaultPath(`${runsFolder(project)}/${runId}.md`);
}

export function decisionNotePath(project: ProjectBinding, runId: string): string {
	return normalizeVaultPath(`${decisionsFolder(project)}/${runId}.md`);
}

export function dashboardNotePath(project: ProjectBinding): string {
	return normalizeVaultPath(`${projectVaultRoot(project)}/dashboard.md`);
}

export function runArtifactDir(project: ProjectBinding, runId: string): string {
	return normalizeVaultPath(`${artifactsFolder(project)}/${runId}`);
}
