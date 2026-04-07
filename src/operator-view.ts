import { ItemView, WorkspaceLeaf } from "obsidian";

import type { ResearchOperatorController } from "./types";

export const RESEARCH_OPERATOR_VIEW_TYPE = "research-operator-view";

export class ResearchOperatorView extends ItemView {
	navigation = false;
	private readonly controller: ResearchOperatorController;
	private unsubscribe: (() => void) | null = null;

	constructor(leaf: WorkspaceLeaf, controller: ResearchOperatorController) {
		super(leaf);
		this.controller = controller;
	}

	getViewType(): string {
		return RESEARCH_OPERATOR_VIEW_TYPE;
	}

	getDisplayText(): string {
		return "Research Operator";
	}

	async onOpen(): Promise<void> {
		this.contentEl.addClass("research-operator-view");
		this.unsubscribe = this.controller.subscribeViewModel(() => {
			void this.render();
		});
		await this.render();
	}

	async onClose(): Promise<void> {
		this.unsubscribe?.();
		this.unsubscribe = null;
		this.contentEl.empty();
	}

	private async render(): Promise<void> {
		const { contentEl } = this;
		contentEl.empty();

		const model = await this.controller.getViewModel();

		const intro = contentEl.createDiv({ cls: "research-operator-card" });
		intro.createEl("h2", { text: "Research Operator" });
		if (!model.activeProject) {
			intro.createEl("p", { text: "Bind a workspace to track local research jobs, runs, and decisions." });
		} else {
			intro.createEl("p", { text: model.activeProject.name });
			intro.createEl("div", { text: model.activeProject.projectRoot, cls: "research-operator-meta" });
			}
			const introActions = intro.createDiv({ cls: "research-operator-actions" });
			introActions.createEl("button", { text: "Bind workspace", cls: "mod-cta" }).onClickEvent(async () => {
				await this.controller.runBindProjectCommand();
			});
			introActions.createEl("button", { text: "Create experiment" }).onClickEvent(async () => {
				await this.controller.runCreateExperimentCommand();
			});

		const active = contentEl.createDiv({ cls: "research-operator-card" });
		active.createEl("h3", { text: "Active run" });
		if (!model.activeRun) {
			active.createEl("p", { text: "No active run tracked right now." });
		} else {
			active.createEl("div", { text: model.activeRun.runId, cls: "research-operator-status" });
				active.createEl("div", { text: `${model.activeRun.projectId} / ${model.activeRun.experimentId}`, cls: "research-operator-meta" });
				const actions = active.createDiv({ cls: "research-operator-actions" });
				actions.createEl("button", { text: "Stop run", cls: "mod-warning" }).onClickEvent(async () => {
					await this.controller.runStopActiveRunCommand();
				});
				actions.createEl("button", { text: "Refresh status" }).onClickEvent(async () => {
					await this.controller.runRefreshStatusCommand();
				});
			}

		const logCard = contentEl.createDiv({ cls: "research-operator-card" });
		logCard.createEl("h3", { text: "Latest log tail" });
		logCard.createEl("div", {
			text: model.logTail || "No log available yet.",
			cls: "research-operator-log",
		});

		const compareCard = contentEl.createDiv({ cls: "research-operator-card" });
		compareCard.createEl("h3", { text: "Latest baseline comparison" });
		compareCard.createEl("div", {
			text: model.latestCompareSummary || "No comparison summary yet.",
			cls: "research-operator-log",
		});

		const runsCard = contentEl.createDiv({ cls: "research-operator-card" });
		runsCard.createEl("h3", { text: "Recent runs" });
		if (model.recentRuns.length === 0) {
			runsCard.createEl("p", { text: "No runs found." });
		} else {
			const list = runsCard.createEl("ul");
			for (const run of model.recentRuns) {
				list.createEl("li", { text: `${run.run_id} | ${run.status} | ${run.experiment_id}` });
			}
		}
	}
}
