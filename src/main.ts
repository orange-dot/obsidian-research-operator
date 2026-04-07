import { App, Notice, Plugin, WorkspaceLeaf } from "obsidian";

import { asString, slugify } from "./helpers";
import {
	createExperimentNote,
	createOrUpdateDashboard,
	createProjectReadme,
	ensureProjectLayout,
	readNote,
	resolveExperimentContext,
} from "./note-store";
import { ArtifactModal, BindProjectModal, ExperimentModal, LogModal } from "./modals";
import { RESEARCH_OPERATOR_VIEW_TYPE, ResearchOperatorView } from "./operator-view";
import { RunStateManager } from "./run-state";
import { DEFAULT_SETTINGS, ResearchOperatorSettingTab } from "./settings";
import {
	ExperimentNoteData,
	OperatorViewModel,
	ProjectBinding,
	ResearchOperatorController,
	ResearchOperatorSettings,
} from "./types";

export default class ResearchOperatorPlugin extends Plugin implements ResearchOperatorController {
	settings!: ResearchOperatorSettings;
	private runState!: RunStateManager;

	async onload() {
		await this.loadSettings();
		this.runState = new RunStateManager({
			app: this.app,
			getSettings: () => this.settings,
			saveSettings: () => this.saveSettings(),
			openOperatorPanel: async () => {
				await this.openOperatorPanel();
			},
			notice: (message) => this.notice(message),
		});

		this.registerView(RESEARCH_OPERATOR_VIEW_TYPE, (leaf) => new ResearchOperatorView(leaf, this));

		this.addCommand({
			id: "bind-project",
			name: "Bind project",
			callback: async () => {
				await this.bindProject();
			},
		});

		this.addCommand({
			id: "create-experiment",
			name: "Create experiment from template",
			callback: async () => {
				await this.createExperimentFromTemplate();
			},
		});

		this.addCommand({
			id: "run-current-experiment",
			name: "Run current experiment",
			callback: async () => {
				await this.runCurrentExperiment();
			},
		});

		this.addCommand({
			id: "stop-active-run",
			name: "Stop active run",
			callback: async () => {
				await this.runState.stopActiveRun();
			},
		});

		this.addCommand({
			id: "refresh-run-status",
			name: "Refresh run status",
			callback: async () => {
				await this.runState.refreshRunStatus();
			},
		});

		this.addCommand({
			id: "open-latest-run-log",
			name: "Open latest run log",
			callback: async () => {
				await this.openLatestRunLog();
			},
		});

		this.addCommand({
			id: "attach-artifact",
			name: "Attach artifact to current run",
			callback: async () => {
				await this.attachArtifactToCurrentRun();
			},
		});

		this.addCommand({
			id: "compare-latest-run-to-baseline",
			name: "Compare latest run to baseline",
			callback: async () => {
				await this.runState.compareLatestRunToBaseline();
			},
		});

		this.addCommand({
			id: "create-decision-note",
			name: "Create decision note",
			callback: async () => {
				await this.runState.createDecisionForCurrentRun();
			},
		});

		this.addCommand({
			id: "promote-current-run",
			name: "Promote current run to baseline",
			callback: async () => {
				await this.runState.promoteCurrentRunToBaseline();
			},
		});

		this.addCommand({
			id: "open-operator-panel",
			name: "Open operator panel",
			callback: async () => {
				await this.openOperatorPanel();
			},
		});

		this.addCommand({
			id: "create-project-dashboard",
			name: "Create project dashboard note",
			callback: async () => {
				await this.createProjectDashboard();
			},
		});

		this.addSettingTab(new ResearchOperatorSettingTab(this.app, this));
		await this.runState.reconcileLastActiveRun();
	}

	onunload() {
		this.app.workspace.detachLeavesOfType(RESEARCH_OPERATOR_VIEW_TYPE);
	}

	async loadSettings() {
		this.settings = Object.assign({}, DEFAULT_SETTINGS, await this.loadData() as Partial<ResearchOperatorSettings>);
	}

	async saveSettings() {
		await this.saveData(this.settings);
	}

	public subscribeViewModel(listener: () => void): () => void {
		return this.runState.subscribeViewModel(listener);
	}

	public async getViewModel(): Promise<OperatorViewModel> {
		return await this.runState.getViewModel();
	}

	public async runBindProjectCommand(): Promise<void> {
		await this.bindProject();
	}

	public async runCreateExperimentCommand(): Promise<void> {
		await this.createExperimentFromTemplate();
	}

	public async runStopActiveRunCommand(): Promise<void> {
		await this.runState.stopActiveRun();
	}

	public async runRefreshStatusCommand(): Promise<void> {
		await this.runState.refreshRunStatus();
	}

	private async openOperatorPanel(): Promise<WorkspaceLeaf> {
		const existing = this.app.workspace.getLeavesOfType(RESEARCH_OPERATOR_VIEW_TYPE)[0];
		const leaf = existing ?? await this.app.workspace.ensureSideLeaf(RESEARCH_OPERATOR_VIEW_TYPE, "right", {
			active: true,
			reveal: true,
		});
		await leaf.setViewState({
			type: RESEARCH_OPERATOR_VIEW_TYPE,
			active: true,
		});
		await this.app.workspace.revealLeaf(leaf);
		return leaf;
	}

	private async bindProject(): Promise<void> {
		const modal = new BindProjectModal(this.app, this.settings.defaultCommandTemplate);
		const result = await modal.openAndGetValue();
		if (!result) {
			return;
		}

		const projectId = slugify(result.projectId || result.name);
		if (this.settings.projects.some((project) => project.projectId === projectId)) {
			this.notice(`Project ${projectId} is already bound.`);
			return;
		}

		const project: ProjectBinding = {
			projectId,
			name: result.name,
			projectRoot: result.projectRoot,
			vaultFolder: result.vaultFolder || `research-operator/${projectId}`,
			defaultCommandTemplate: result.defaultCommandTemplate || this.settings.defaultCommandTemplate,
		};

		await ensureProjectLayout(this.app, project);
		await createProjectReadme(this.app, project);
		await createOrUpdateDashboard(this.app, project);
		this.settings.projects = [...this.settings.projects, project];
		await this.saveSettings();
		await this.openOperatorPanel();
		this.runState.notifyViewModelChanged();
		this.notice(`Bound project ${project.name}`);
	}

	private async createExperimentFromTemplate(): Promise<void> {
		const project = await this.pickProjectIfNeeded();
		if (!project) {
			return;
		}

		const modal = new ExperimentModal(this.app, project.defaultCommandTemplate);
		const result = await modal.openAndGetValue();
		if (!result) {
			return;
		}

		const experimentId = slugify(result.experimentId || result.title);
		const data: ExperimentNoteData = {
			project_id: project.projectId,
			experiment_id: experimentId,
			title: result.title,
			status: "draft",
			hypothesis: result.hypothesis,
			command_template: result.commandTemplate || project.defaultCommandTemplate,
			baseline_run_id: "",
			success_signal: result.successSignal,
			tags: result.tags
				.split(",")
				.map((item) => item.trim())
				.filter(Boolean),
		};
		const file = await createExperimentNote(this.app, project, data);
		await this.app.workspace.getLeaf(true).openFile(file);
		await this.openOperatorPanel();
		this.runState.notifyViewModelChanged();
	}

	private async runCurrentExperiment(): Promise<void> {
		const activeFile = this.app.workspace.getActiveFile();
		const experiment = await resolveExperimentContext(this.app, activeFile, this.settings.projects);
		if (!experiment) {
			this.notice("Open an experiment note first.");
			return;
		}
		await this.runState.startRunForExperiment(experiment);
	}

	private async openLatestRunLog(): Promise<void> {
		const log = await this.runState.getLatestRunLog();
		if (!log) {
			return;
		}
		new LogModal(this.app, log.runId, log.logText).open();
	}

	private async attachArtifactToCurrentRun(): Promise<void> {
		if (!(await this.runState.ensureCurrentRunContextAvailable())) {
			return;
		}
		const artifact = await new ArtifactModal(this.app).openAndGetValue();
		if (!artifact) {
			return;
		}
		await this.runState.attachArtifactToCurrentRun(artifact);
	}

	private async createProjectDashboard(): Promise<void> {
		const project = await this.pickProjectIfNeeded();
		if (!project) {
			return;
		}
		const file = await createOrUpdateDashboard(this.app, project);
		await this.app.workspace.getLeaf(true).openFile(file);
	}

	private async pickProjectIfNeeded(): Promise<ProjectBinding | null> {
		if (this.settings.projects.length === 0) {
			this.notice("Bind a project first.");
			return null;
		}
		if (this.settings.projects.length === 1) {
			return this.settings.projects[0];
		}
		const activeFile = this.app.workspace.getActiveFile();
		if (activeFile) {
			const parsed = await readNote(this.app, activeFile);
			const activeProjectId = asString(parsed.frontmatter.project_id);
			const matched = this.settings.projects.find((project) => project.projectId === activeProjectId);
			if (matched) {
				return matched;
			}
		}
		return this.settings.projects[0];
	}

	private notice(message: string) {
		if (this.settings.showNotices) {
			new Notice(message, 6000);
		}
	}
}
