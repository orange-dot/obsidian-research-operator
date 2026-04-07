import { App, TAbstractFile, TFile } from "obsidian";

import {
	asBoolean,
	asNumber,
	asString,
	asStringArray,
	composeMarkdown,
	decisionNotePath,
	dashboardNotePath,
	experimentNotePath,
	experimentsFolder,
	projectReadmePath,
	runsFolder,
	runNotePath,
	splitFrontmatter,
	artifactsFolder,
	decisionsFolder,
} from "./helpers";
import {
	DecisionNoteData,
	ExperimentNoteData,
	ProjectBinding,
	ProjectNoteData,
	ResolvedExperimentContext,
	ResolvedRunContext,
	RunNoteData,
	RunStatus,
} from "./types";
import {
	dashboardMarkdown,
	decisionMarkdown,
	experimentMarkdown,
	projectReadmeMarkdown,
	runMarkdown,
} from "./templates";

export async function ensureProjectLayout(app: App, project: ProjectBinding): Promise<void> {
	await ensureFolder(app, project.vaultFolder);
	await ensureFolder(app, experimentsFolder(project));
	await ensureFolder(app, runsFolder(project));
	await ensureFolder(app, decisionsFolder(project));
	await ensureFolder(app, artifactsFolder(project));
}

export async function ensureFolder(app: App, folderPath: string): Promise<void> {
	const parts = folderPath.split("/").filter(Boolean);
	let current = "";
	for (const part of parts) {
		current = current ? `${current}/${part}` : part;
		if (!app.vault.getAbstractFileByPath(current)) {
			await app.vault.createFolder(current);
		}
	}
}

export async function createProjectReadme(app: App, project: ProjectBinding): Promise<TFile> {
	await ensureProjectLayout(app, project);
	const path = projectReadmePath(project);
	const existing = app.vault.getAbstractFileByPath(path);
	const data: ProjectNoteData = {
		project_id: project.projectId,
		name: project.name,
		project_root: project.projectRoot,
		default_command_template: project.defaultCommandTemplate,
		baseline_run_id: "",
		status: "ready",
	};
	if (existing instanceof TFile) {
		await app.vault.modify(existing, projectReadmeMarkdown(project, data));
		return existing;
	}
	return await app.vault.create(path, projectReadmeMarkdown(project, data));
}

export async function createOrUpdateDashboard(app: App, project: ProjectBinding): Promise<TFile> {
	await ensureProjectLayout(app, project);
	const path = dashboardNotePath(project);
	const existing = app.vault.getAbstractFileByPath(path);
	const markdown = dashboardMarkdown(project);
	if (existing instanceof TFile) {
		await app.vault.modify(existing, markdown);
		return existing;
	}
	return await app.vault.create(path, markdown);
}

export async function createExperimentNote(app: App, project: ProjectBinding, data: ExperimentNoteData): Promise<TFile> {
	await ensureProjectLayout(app, project);
	const path = experimentNotePath(project, data.experiment_id);
	return await app.vault.create(path, experimentMarkdown(data));
}

export async function createRunNote(app: App, project: ProjectBinding, data: RunNoteData, experimentTitle: string): Promise<TFile> {
	await ensureProjectLayout(app, project);
	const path = runNotePath(project, data.run_id);
	return await app.vault.create(path, runMarkdown(data, experimentTitle));
}

export async function createDecisionNote(
	app: App,
	project: ProjectBinding,
	data: DecisionNoteData,
	summary: string,
): Promise<TFile> {
	await ensureProjectLayout(app, project);
	const path = decisionNotePath(project, data.run_id);
	const existing = app.vault.getAbstractFileByPath(path);
	const markdown = decisionMarkdown(data, summary);
	if (existing instanceof TFile) {
		await app.vault.modify(existing, markdown);
		return existing;
	}
	return await app.vault.create(path, markdown);
}

export async function readNote(app: App, file: TFile) {
	return splitFrontmatter(await app.vault.cachedRead(file));
}

export async function updateFrontmatter(app: App, file: TFile, patch: Record<string, unknown>): Promise<void> {
	const current = await readNote(app, file);
	const next = { ...current.frontmatter, ...patch };
	await app.vault.modify(file, composeMarkdown(next, current.body));
}

export async function replaceManagedSection(app: App, file: TFile, heading: string, content: string): Promise<void> {
	const current = await app.vault.cachedRead(file);
	const escapedHeading = escapeRegExp(heading);
	const pattern = new RegExp(`(^## ${escapedHeading}\\n)([\\s\\S]*?)(?=^## |$)`, "m");
	const replacement = `## ${heading}\n${content.trim()}\n\n`;
	if (pattern.test(current)) {
		await app.vault.modify(file, current.replace(pattern, replacement));
		return;
	}
	const next = current.replace(/\s+$/, "") + `\n\n${replacement}`;
	await app.vault.modify(file, next);
}

export async function resolveExperimentContext(app: App, activeFile: TFile | null, projects: ProjectBinding[]): Promise<ResolvedExperimentContext | null> {
	if (!(activeFile instanceof TFile)) {
		return null;
	}
	const parsed = await readNote(app, activeFile);
	const projectId = asString(parsed.frontmatter.project_id);
	const experimentId = asString(parsed.frontmatter.experiment_id);
	if (!projectId || !experimentId) {
		return null;
	}
	const project = projects.find((candidate) => candidate.projectId === projectId);
	if (!project) {
		return null;
	}
	return {
		filePath: activeFile.path,
		project,
		experimentId,
		title: asString(parsed.frontmatter.title) ?? activeFile.basename,
		commandTemplate: asString(parsed.frontmatter.command_template) ?? project.defaultCommandTemplate,
		baselineRunId: asString(parsed.frontmatter.baseline_run_id) ?? "",
		hypothesis: asString(parsed.frontmatter.hypothesis) ?? "",
		successSignal: asString(parsed.frontmatter.success_signal) ?? "",
	};
}

export async function resolveRunContext(app: App, activeFile: TFile | null, projects: ProjectBinding[]): Promise<ResolvedRunContext | null> {
	if (!(activeFile instanceof TFile)) {
		return null;
	}
	const parsed = await readNote(app, activeFile);
	const projectId = asString(parsed.frontmatter.project_id);
	const experimentId = asString(parsed.frontmatter.experiment_id);
	const runId = asString(parsed.frontmatter.run_id);
	if (!projectId || !experimentId || !runId) {
		return null;
	}
	const project = projects.find((candidate) => candidate.projectId === projectId);
	if (!project) {
		return null;
	}
	return {
		filePath: activeFile.path,
		project,
		experimentTitle: activeFile.basename,
		run: {
			project_id: projectId,
			experiment_id: experimentId,
			run_id: runId,
			status: (asString(parsed.frontmatter.status) as RunStatus) ?? "draft",
			started_at: asString(parsed.frontmatter.started_at) ?? "",
			finished_at: asString(parsed.frontmatter.finished_at) ?? "",
			pid: asNumber(parsed.frontmatter.pid),
			exit_code: asNumber(parsed.frontmatter.exit_code),
			log_path: asString(parsed.frontmatter.log_path) ?? "",
			run_dir: asString(parsed.frontmatter.run_dir) ?? "",
			baseline_run_id: asString(parsed.frontmatter.baseline_run_id) ?? "",
			git_branch: asString(parsed.frontmatter.git_branch) ?? "",
			git_commit: asString(parsed.frontmatter.git_commit) ?? "",
			git_dirty: asBoolean(parsed.frontmatter.git_dirty),
			artifacts: asStringArray(parsed.frontmatter.artifacts),
		},
	};
}

export async function latestRunForExperiment(app: App, project: ProjectBinding, experimentId: string): Promise<TFile | null> {
	const files = app.vault.getMarkdownFiles().filter((file) => file.path.startsWith(`${runsFolder(project)}/`));
	const matching: Array<{ file: TFile; startedAt: string }> = [];
	for (const file of files) {
		const parsed = await readNote(app, file);
		if (asString(parsed.frontmatter.experiment_id) !== experimentId) {
			continue;
		}
		matching.push({
			file,
			startedAt: asString(parsed.frontmatter.started_at) ?? "",
		});
	}
	matching.sort((a, b) => b.startedAt.localeCompare(a.startedAt));
	return matching[0]?.file ?? null;
}

export async function latestRecentRuns(app: App, projects: ProjectBinding[], limit: number): Promise<RunNoteData[]> {
	const allRuns: RunNoteData[] = [];
	for (const project of projects) {
		const files = app.vault.getMarkdownFiles().filter((file) => file.path.startsWith(`${runsFolder(project)}/`));
		for (const file of files) {
			const parsed = await readNote(app, file);
			const runId = asString(parsed.frontmatter.run_id);
			if (!runId) {
				continue;
			}
			allRuns.push({
				project_id: project.projectId,
				experiment_id: asString(parsed.frontmatter.experiment_id) ?? "",
				run_id: runId,
				status: (asString(parsed.frontmatter.status) as RunStatus) ?? "draft",
				started_at: asString(parsed.frontmatter.started_at) ?? "",
				finished_at: asString(parsed.frontmatter.finished_at) ?? "",
				pid: asNumber(parsed.frontmatter.pid),
				exit_code: asNumber(parsed.frontmatter.exit_code),
				log_path: asString(parsed.frontmatter.log_path) ?? "",
				run_dir: asString(parsed.frontmatter.run_dir) ?? "",
				baseline_run_id: asString(parsed.frontmatter.baseline_run_id) ?? "",
				git_branch: asString(parsed.frontmatter.git_branch) ?? "",
				git_commit: asString(parsed.frontmatter.git_commit) ?? "",
				git_dirty: asBoolean(parsed.frontmatter.git_dirty),
				artifacts: asStringArray(parsed.frontmatter.artifacts),
			});
		}
	}
	allRuns.sort((a, b) => b.started_at.localeCompare(a.started_at));
	return allRuns.slice(0, limit);
}

export async function updateProjectBaseline(app: App, project: ProjectBinding, runId: string): Promise<void> {
	const file = app.vault.getAbstractFileByPath(projectReadmePath(project));
	if (file instanceof TFile) {
		await updateFrontmatter(app, file, { baseline_run_id: runId });
	}
}

export async function updateExperimentBaseline(app: App, experimentFilePath: string, runId: string): Promise<void> {
	const file = app.vault.getAbstractFileByPath(experimentFilePath);
	if (file instanceof TFile) {
		await updateFrontmatter(app, file, { baseline_run_id: runId });
	}
}

export function findFile(app: App, filePath: string): TFile | null {
	const file = app.vault.getAbstractFileByPath(filePath);
	return file instanceof TFile ? file : null;
}

function escapeRegExp(value: string): string {
	return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

export function isMarkdownFile(file: TAbstractFile | null): file is TFile {
	return file instanceof TFile && file.extension === "md";
}
