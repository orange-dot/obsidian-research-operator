import { App, PluginSettingTab, Setting } from "obsidian";

import ResearchOperatorPlugin from "./main";
import { ProjectBinding, ResearchOperatorSettings } from "./types";

export const DEFAULT_SETTINGS: ResearchOperatorSettings = {
	projects: [],
	defaultCommandTemplate: "echo 'override command_template in the experiment note'",
	stopGracePeriodMs: 5000,
	executionShell: "/bin/bash",
	openRunNoteOnStart: true,
	openDecisionNoteOnCreate: true,
	logTailLines: 30,
	showNotices: true,
	lastActiveRunId: "",
};

export class ResearchOperatorSettingTab extends PluginSettingTab {
	plugin: ResearchOperatorPlugin;

	constructor(app: App, plugin: ResearchOperatorPlugin) {
		super(app, plugin);
		this.plugin = plugin;
	}

	display(): void {
		const { containerEl } = this;
		containerEl.empty();

		new Setting(containerEl)
			.setName("Default command template")
			.setDesc("Fallback command when a research note does not override command_template.")
			.addTextArea((text) =>
				text
					.setValue(this.plugin.settings.defaultCommandTemplate)
					.onChange(async (value) => {
						this.plugin.settings.defaultCommandTemplate = value.trim();
						await this.plugin.saveSettings();
					}),
			);

		new Setting(containerEl)
			.setName("Execution shell")
			.setDesc("Shell used to run experiment commands.")
			.addText((text) =>
				text
					.setPlaceholder("/bin/bash")
					.setValue(this.plugin.settings.executionShell)
					.onChange(async (value) => {
						this.plugin.settings.executionShell = value.trim() || DEFAULT_SETTINGS.executionShell;
						await this.plugin.saveSettings();
					}),
			);

		new Setting(containerEl)
			.setName("Stop grace period (ms)")
			.setDesc("Wait time between SIGTERM and SIGKILL.")
			.addText((text) =>
				text
					.setValue(String(this.plugin.settings.stopGracePeriodMs))
					.onChange(async (value) => {
						const parsed = Number.parseInt(value, 10);
						this.plugin.settings.stopGracePeriodMs =
							Number.isFinite(parsed) && parsed > 0 ? parsed : DEFAULT_SETTINGS.stopGracePeriodMs;
						await this.plugin.saveSettings();
					}),
			);

		new Setting(containerEl)
			.setName("Log tail lines")
			.setDesc("How many lines to show in the operator panel log preview.")
			.addText((text) =>
				text
					.setValue(String(this.plugin.settings.logTailLines))
					.onChange(async (value) => {
						const parsed = Number.parseInt(value, 10);
						this.plugin.settings.logTailLines =
							Number.isFinite(parsed) && parsed > 0 ? parsed : DEFAULT_SETTINGS.logTailLines;
						await this.plugin.saveSettings();
					}),
			);

		new Setting(containerEl)
			.setName("Open run note on start")
			.addToggle((toggle) =>
				toggle.setValue(this.plugin.settings.openRunNoteOnStart).onChange(async (value) => {
					this.plugin.settings.openRunNoteOnStart = value;
					await this.plugin.saveSettings();
				}),
			);

		new Setting(containerEl)
			.setName("Open decision note on create")
			.addToggle((toggle) =>
				toggle.setValue(this.plugin.settings.openDecisionNoteOnCreate).onChange(async (value) => {
					this.plugin.settings.openDecisionNoteOnCreate = value;
					await this.plugin.saveSettings();
				}),
			);

		new Setting(containerEl)
			.setName("Show notices")
			.addToggle((toggle) =>
				toggle.setValue(this.plugin.settings.showNotices).onChange(async (value) => {
					this.plugin.settings.showNotices = value;
					await this.plugin.saveSettings();
				}),
			);

		containerEl.createEl("h3", { text: "Bound projects" });
		if (this.plugin.settings.projects.length === 0) {
			containerEl.createEl("p", { text: "No bound projects yet. Use the command palette to bind one." });
			return;
		}

		for (const project of this.plugin.settings.projects) {
			this.renderProject(containerEl, project);
		}
	}

	private renderProject(containerEl: HTMLElement, project: ProjectBinding) {
		new Setting(containerEl)
			.setName(project.name)
			.setDesc(`${project.projectId} | ${project.projectRoot}`)
			.addButton((button) =>
				button.setButtonText("Remove").onClick(async () => {
					this.plugin.settings.projects = this.plugin.settings.projects.filter(
						(candidate) => candidate.projectId !== project.projectId,
					);
					await this.plugin.saveSettings();
					this.display();
				}),
			);
	}
}
