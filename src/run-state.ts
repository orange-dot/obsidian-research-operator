import { readFile, mkdir } from "node:fs/promises";
import { join } from "node:path";
import { spawn } from "node:child_process";

import { App } from "obsidian";

import { compareMetrics, renderCompareMarkdown } from "./compare";
import {
	asString,
	buildRunId,
	experimentNotePath,
	getVaultBasePath,
	nowIso,
	projectReadmePath,
	runArtifactDir,
	runNotePath,
} from "./helpers";
import {
	createDecisionNote,
	createRunNote,
	ensureFolder,
	findFile,
	latestRecentRuns,
	latestRunForExperiment,
	readNote,
	replaceManagedSection,
	resolveExperimentContext,
	resolveRunContext,
	updateExperimentBaseline,
	updateFrontmatter,
	updateProjectBaseline,
} from "./note-store";
import { isPidAlive, spawnManagedProcess, stopManagedProcess } from "./process-manager";
import {
	ActiveRunRecord,
	GitSnapshot,
	OperatorViewModel,
	ProjectBinding,
	ResearchOperatorSettings,
	ResolvedExperimentContext,
	RunPaths,
	RunStatus,
} from "./types";

interface RunStateManagerOptions {
	app: App;
	getSettings: () => ResearchOperatorSettings;
	saveSettings: () => Promise<void>;
	openOperatorPanel: () => Promise<void>;
	notice: (message: string) => void;
}

export class RunStateManager {
	private activeRun: ActiveRunRecord | null = null;
	private latestCompareSummary = "";
	private readonly viewListeners = new Set<() => void>();

	constructor(private readonly options: RunStateManagerOptions) {}

	subscribeViewModel(listener: () => void): () => void {
		this.viewListeners.add(listener);
		return () => {
			this.viewListeners.delete(listener);
		};
	}

	async getViewModel(): Promise<OperatorViewModel> {
		const projects = this.settings.projects;
		const activeProject = this.activeRun
			? projects.find((project) => project.projectId === this.activeRun?.projectId) ?? null
			: projects[0] ?? null;
		return {
			projects,
			activeProject,
			activeRun: this.activeRun,
			recentRuns: await latestRecentRuns(this.options.app, projects, 8),
			logTail: this.activeRun ? await this.readLogTail(this.activeRun.logPath) : "",
			latestCompareSummary: this.latestCompareSummary,
		};
	}

	notifyViewModelChanged() {
		for (const listener of this.viewListeners) {
			listener();
		}
	}

	async startRunForExperiment(experiment: ResolvedExperimentContext): Promise<void> {
		const basePath = getVaultBasePath(this.options.app);
		if (!basePath) {
			this.options.notice("Research Operator requires a local filesystem vault.");
			return;
		}

		const runPaths = await this.prepareRunPaths(experiment.project, experiment.experimentId, basePath);
		const git = await this.captureGitSnapshot(experiment.project.projectRoot);
		const startedAt = nowIso();
		const baselineRunId = experiment.baselineRunId || await this.readProjectBaseline(experiment.project);
		const data = {
			project_id: experiment.project.projectId,
			experiment_id: experiment.experimentId,
			run_id: runPaths.runId,
			status: "running" as const,
			started_at: startedAt,
			finished_at: "",
			pid: null,
			exit_code: null,
			log_path: runPaths.logPath,
			run_dir: runPaths.runDir,
			baseline_run_id: baselineRunId,
			git_branch: git.branch,
			git_commit: git.commit,
			git_dirty: git.dirty,
			artifacts: [],
		};

		const runNote = await createRunNote(this.options.app, experiment.project, data, experiment.title);
		const command = this.resolveCommandTemplate(experiment, join(basePath, runPaths.runDir), runPaths.runId);
		const env = {
			...process.env,
			RO_PROJECT_ID: experiment.project.projectId,
			RO_EXPERIMENT_ID: experiment.experimentId,
			RO_RUN_ID: runPaths.runId,
			RO_RUN_DIR: join(basePath, runPaths.runDir),
			RO_PROJECT_ROOT: experiment.project.projectRoot,
		};

		const handle = spawnManagedProcess({
			command,
			cwd: experiment.project.projectRoot,
			shell: this.settings.executionShell,
			env,
			logPath: join(basePath, runPaths.logPath),
			onExit: ({ code, signal }) => {
				void this.finalizeRun(experiment.project, runNote.path, runPaths.runId, code, signal);
			},
		});

		this.activeRun = {
			runId: runPaths.runId,
			projectId: experiment.project.projectId,
			experimentId: experiment.experimentId,
			runNotePath: runNote.path,
			logPath: runPaths.logPath,
			startedAt,
			pid: handle.child.pid ?? -1,
			status: "running",
		};
		this.settings.lastActiveRunId = runPaths.runId;
		await this.options.saveSettings();
		await updateFrontmatter(this.options.app, runNote, { pid: handle.child.pid ?? null });
		if (this.settings.openRunNoteOnStart) {
			await this.options.app.workspace.getLeaf(true).openFile(runNote);
		}
		await this.options.openOperatorPanel();
		this.notifyViewModelChanged();
		this.options.notice(`Started run ${runPaths.runId}`);
	}

	async stopActiveRun(): Promise<void> {
		if (!this.activeRun) {
			this.options.notice("No active run.");
			return;
		}
		await stopManagedProcess(this.activeRun.pid, this.settings.stopGracePeriodMs);
		this.options.notice(`Stop signal sent to ${this.activeRun.runId}`);
	}

	async refreshRunStatus(): Promise<void> {
		const runContext = await this.resolveCurrentRunContext();
		if (!runContext) {
			this.options.notice("Open a run note or experiment note with an existing run.");
			return;
		}

		if (runContext.run.pid && isPidAlive(runContext.run.pid)) {
			this.options.notice(`Run ${runContext.run.run_id} is still running.`);
			if (!this.activeRun || this.activeRun.runId !== runContext.run.run_id) {
				this.activeRun = {
					runId: runContext.run.run_id,
					projectId: runContext.project.projectId,
					experimentId: runContext.run.experiment_id,
					runNotePath: runContext.filePath,
					logPath: runContext.run.log_path,
					startedAt: runContext.run.started_at,
					pid: runContext.run.pid,
					status: "running",
				};
			}
			this.notifyViewModelChanged();
			return;
		}

		const status: RunStatus = runContext.run.status === "running" ? "interrupted" : runContext.run.status;
		const file = findFile(this.options.app, runContext.filePath);
		if (!file) {
			return;
		}
		await updateFrontmatter(this.options.app, file, {
			status,
			finished_at: runContext.run.finished_at || nowIso(),
			pid: null,
		});
		if (this.activeRun?.runId === runContext.run.run_id) {
			this.activeRun = null;
			this.settings.lastActiveRunId = "";
			await this.options.saveSettings();
		}
		this.notifyViewModelChanged();
		this.options.notice(`Run ${runContext.run.run_id} marked as ${status}`);
	}

	async getLatestRunLog(): Promise<{ runId: string; logText: string } | null> {
		const runContext = await this.resolveCurrentRunContext();
		if (!runContext) {
			this.options.notice("Open a run note or experiment note first.");
			return null;
		}
		const basePath = getVaultBasePath(this.options.app);
		if (!basePath) {
			return null;
		}
		const raw = await safeRead(join(basePath, runContext.run.log_path));
		return {
			runId: runContext.run.run_id,
			logText: raw || "No log output yet.",
		};
	}

	async attachArtifactToCurrentRun(artifact: string): Promise<void> {
		const runContext = await this.resolveCurrentRunContext();
		if (!runContext) {
			this.options.notice("Open a run note or experiment note first.");
			return;
		}

		const file = findFile(this.options.app, runContext.filePath);
		if (!file) {
			return;
		}
		const artifacts = [...runContext.run.artifacts, artifact];
		await updateFrontmatter(this.options.app, file, { artifacts });
		await replaceManagedSection(this.options.app, file, "Artifacts", artifacts.map((item) => `- ${item}`).join("\n"));
		this.notifyViewModelChanged();
		this.options.notice(`Attached artifact to ${runContext.run.run_id}`);
	}

	async ensureCurrentRunContextAvailable(): Promise<boolean> {
		const runContext = await this.resolveCurrentRunContext();
		if (!runContext) {
			this.options.notice("Open a run note or experiment note first.");
			return false;
		}
		return true;
	}

	async compareLatestRunToBaseline(): Promise<void> {
		const runContext = await this.resolveCurrentRunContext();
		if (!runContext) {
			this.options.notice("Open a run note or experiment note first.");
			return;
		}

		const basePath = getVaultBasePath(this.options.app);
		if (!basePath) {
			return;
		}
		const baselineRunId = runContext.run.baseline_run_id || await this.readProjectBaseline(runContext.project);
		if (!baselineRunId) {
			this.options.notice("No baseline run is configured.");
			return;
		}
		const baselineFile = findFile(this.options.app, runNotePath(runContext.project, baselineRunId));
		if (!baselineFile) {
			this.options.notice(`Baseline run note not found: ${baselineRunId}`);
			return;
		}
		const baselineParsed = await readNote(this.options.app, baselineFile);
		const baselineRunDir = asString(baselineParsed.frontmatter.run_dir);
		if (!baselineRunDir) {
			this.options.notice("Baseline run is missing run_dir.");
			return;
		}
		const result = await compareMetrics(
			runContext.run.run_id,
			baselineRunId,
			join(basePath, `${runContext.run.run_dir}/metrics.json`),
			join(basePath, `${baselineRunDir}/metrics.json`),
		);
		const markdown = renderCompareMarkdown(runContext.run.run_id, result);
		const file = findFile(this.options.app, runContext.filePath);
		if (!file) {
			return;
		}
		await replaceManagedSection(this.options.app, file, "Baseline Comparison", markdown);
		this.latestCompareSummary = markdown;
		this.notifyViewModelChanged();
		this.options.notice(`Compared ${runContext.run.run_id} to baseline ${baselineRunId}`);
	}

	async createDecisionForCurrentRun(): Promise<void> {
		const runContext = await this.resolveCurrentRunContext();
		if (!runContext) {
			this.options.notice("Open a run note or experiment note first.");
			return;
		}

		const summary = this.latestCompareSummary || "No comparison summary generated yet.";
		const note = await createDecisionNote(this.options.app, runContext.project, {
			project_id: runContext.project.projectId,
			experiment_id: runContext.run.experiment_id,
			run_id: runContext.run.run_id,
			decision: "",
			created_at: nowIso(),
		}, summary);
		if (this.settings.openDecisionNoteOnCreate) {
			await this.options.app.workspace.getLeaf(true).openFile(note);
		}
		this.options.notice(`Created decision note for ${runContext.run.run_id}`);
	}

	async promoteCurrentRunToBaseline(): Promise<void> {
		const runContext = await this.resolveCurrentRunContext();
		if (!runContext) {
			this.options.notice("Open a run note first.");
			return;
		}
		const runFile = findFile(this.options.app, runContext.filePath);
		if (!runFile) {
			return;
		}
		await updateProjectBaseline(this.options.app, runContext.project, runContext.run.run_id);
		await updateExperimentBaseline(this.options.app, experimentNotePath(runContext.project, runContext.run.experiment_id), runContext.run.run_id);
		await updateFrontmatter(this.options.app, runFile, {
			status: "promoted",
			baseline_run_id: runContext.run.run_id,
		});
		this.options.notice(`Promoted ${runContext.run.run_id} to baseline`);
	}

	async reconcileLastActiveRun(): Promise<void> {
		if (!this.settings.lastActiveRunId) {
			return;
		}
		for (const project of this.settings.projects) {
			const file = findFile(this.options.app, runNotePath(project, this.settings.lastActiveRunId));
			if (!file) {
				continue;
			}
			const parsed = await readNote(this.options.app, file);
			const pid = parsed.frontmatter.pid;
			const pidValue = typeof pid === "number" ? pid : null;
			if (!pidValue || !isPidAlive(pidValue)) {
				continue;
			}
			const experimentId = asString(parsed.frontmatter.experiment_id) ?? "";
			const startedAt = asString(parsed.frontmatter.started_at) ?? "";
			const logPath = asString(parsed.frontmatter.log_path) ?? "";
			this.activeRun = {
				runId: this.settings.lastActiveRunId,
				projectId: project.projectId,
				experimentId,
				runNotePath: file.path,
				logPath,
				startedAt,
				pid: pidValue,
				status: "running",
			};
			return;
		}
	}

	private get settings(): ResearchOperatorSettings {
		return this.options.getSettings();
	}

	private async prepareRunPaths(project: ProjectBinding, experimentId: string, vaultBasePath: string): Promise<RunPaths> {
		const runId = buildRunId(experimentId);
		const runDir = runArtifactDir(project, runId);
		const logPath = `${runDir}/run.log`;
		const metricsPath = `${runDir}/metrics.json`;
		await ensureFolder(this.options.app, runDir);
		await mkdir(join(vaultBasePath, runDir), { recursive: true });
		return { runId, runDir, logPath, metricsPath };
	}

	private resolveCommandTemplate(experiment: ResolvedExperimentContext, runDirAbsolute: string, runId: string): string {
		const template = experiment.commandTemplate || experiment.project.defaultCommandTemplate || this.settings.defaultCommandTemplate;
		return replaceTemplateToken(
			replaceTemplateToken(
				replaceTemplateToken(
					replaceTemplateToken(
						replaceTemplateToken(template, "{project_root}", experiment.project.projectRoot),
						"{run_dir}",
						runDirAbsolute,
					),
					"{run_id}",
					runId,
				),
				"{experiment_id}",
				experiment.experimentId,
			),
			"{project_id}",
			experiment.project.projectId,
		);
	}

	private async finalizeRun(
		project: ProjectBinding,
		runNotePathValue: string,
		runId: string,
		code: number | null,
		signal: NodeJS.Signals | null,
	): Promise<void> {
		const file = findFile(this.options.app, runNotePathValue);
		if (!file) {
			return;
		}

		const status: RunStatus = signal
			? "aborted"
			: code === 0
				? "completed"
				: "failed";
		await updateFrontmatter(this.options.app, file, {
			status,
			finished_at: nowIso(),
			exit_code: code,
			pid: null,
		});
		await replaceManagedSection(this.options.app, file, "Status", [
			`- Status: ${status}`,
			`- Finished: ${nowIso()}`,
			`- Exit code: ${code ?? "signal"}`,
		].join("\n"));

		if (this.activeRun?.runId === runId) {
			this.activeRun = null;
			this.settings.lastActiveRunId = "";
			await this.options.saveSettings();
		}
		this.notifyViewModelChanged();
		this.options.notice(`Run ${runId} finished with status ${status}`);
	}

	private async captureGitSnapshot(projectRoot: string): Promise<GitSnapshot> {
		const branch = await this.runGit(projectRoot, ["rev-parse", "--abbrev-ref", "HEAD"]);
		const commit = await this.runGit(projectRoot, ["rev-parse", "HEAD"]);
		const dirty = (await this.runGit(projectRoot, ["status", "--porcelain"])).trim().length > 0;
		return {
			branch: branch.trim(),
			commit: commit.trim(),
			dirty,
		};
	}

	private async runGit(cwd: string, args: string[]): Promise<string> {
		return await new Promise((resolve) => {
			const child = spawn("git", args, { cwd, stdio: ["ignore", "pipe", "ignore"] });
			let stdout = "";
			child.stdout.on("data", (chunk) => {
				stdout += chunk.toString();
			});
			child.on("close", (code) => {
				resolve(code === 0 ? stdout : "");
			});
			child.on("error", () => resolve(""));
		});
	}

	private async resolveCurrentRunContext() {
		const activeFile = this.options.app.workspace.getActiveFile();
		const directRun = await resolveRunContext(this.options.app, activeFile, this.settings.projects);
		if (directRun) {
			return directRun;
		}

		const experiment = await resolveExperimentContext(this.options.app, activeFile, this.settings.projects);
		if (!experiment) {
			return null;
		}
		const latest = await latestRunForExperiment(this.options.app, experiment.project, experiment.experimentId);
		if (!latest) {
			return null;
		}
		return await resolveRunContext(this.options.app, latest, this.settings.projects);
	}

	private async readProjectBaseline(project: ProjectBinding): Promise<string> {
		const file = findFile(this.options.app, projectReadmePath(project));
		if (!file) {
			return "";
		}
		const parsed = await readNote(this.options.app, file);
		return asString(parsed.frontmatter.baseline_run_id) ?? "";
	}

	private async readLogTail(logPath: string): Promise<string> {
		const basePath = getVaultBasePath(this.options.app);
		if (!basePath || !logPath) {
			return "";
		}
		const raw = await safeRead(join(basePath, logPath));
		if (!raw) {
			return "";
		}
		return raw.split(/\r?\n/).slice(-this.settings.logTailLines).join("\n").trim();
	}
}

async function safeRead(path: string): Promise<string> {
	try {
		return await readFile(path, "utf8");
	} catch {
		return "";
	}
}

function replaceTemplateToken(input: string, token: string, value: string): string {
	return input.split(token).join(value);
}
