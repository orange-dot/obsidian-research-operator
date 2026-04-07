import { App, Modal, Notice, Setting } from "obsidian";

export interface BindProjectResult {
	projectId: string;
	name: string;
	projectRoot: string;
	vaultFolder: string;
	defaultCommandTemplate: string;
}

export interface ExperimentModalResult {
	experimentId: string;
	title: string;
	hypothesis: string;
	commandTemplate: string;
	successSignal: string;
	tags: string;
}

export class BindProjectModal extends Modal {
	private resolver!: (value: BindProjectResult | null) => void;
	private value: BindProjectResult;

	constructor(app: App, private readonly defaultCommandTemplate: string) {
		super(app);
		this.value = {
			projectId: "",
			name: "",
			projectRoot: "",
			vaultFolder: "",
			defaultCommandTemplate,
		};
	}

	openAndGetValue(): Promise<BindProjectResult | null> {
		return new Promise((resolve) => {
			this.resolver = resolve;
			this.open();
		});
	}

	onOpen() {
		const { contentEl } = this;
		contentEl.empty();
		contentEl.createEl("h2", { text: "Bind research workspace" });

		new Setting(contentEl)
			.setName("Project name")
			.addText((text) => text.onChange((value) => {
				this.value.name = value.trim();
			}));

		new Setting(contentEl)
			.setName("Project ID")
			.setDesc("Optional. Leave blank to derive from name.")
			.addText((text) => text.onChange((value) => {
				this.value.projectId = value.trim();
			}));

		new Setting(contentEl)
			.setName("Project root")
			.setDesc("Local folder whose commands, scripts, or tools this workspace will run.")
			.addText((text) => text.onChange((value) => {
				this.value.projectRoot = value.trim();
			}));

		new Setting(contentEl)
			.setName("Vault folder")
			.setDesc("Optional. Defaults to research-operator/<project_id>.")
			.addText((text) => text.onChange((value) => {
				this.value.vaultFolder = value.trim();
			}));

		new Setting(contentEl)
			.setName("Default command template")
			.addTextArea((text) => text.setValue(this.defaultCommandTemplate).onChange((value) => {
				this.value.defaultCommandTemplate = value.trim();
			}));

		new Setting(contentEl)
			.addButton((button) => button.setButtonText("Cancel").onClick(() => {
				this.close();
				this.resolver(null);
			}))
			.addButton((button) => button.setButtonText("Bind").setCta().onClick(() => {
				if (!this.value.name || !this.value.projectRoot) {
					new Notice("Project name and root are required.");
					return;
				}
				this.close();
				this.resolver(this.value);
			}));
	}
}

export class ExperimentModal extends Modal {
	private resolver!: (value: ExperimentModalResult | null) => void;
	private value: ExperimentModalResult;

	constructor(app: App, private readonly defaultCommandTemplate: string) {
		super(app);
		this.value = {
			experimentId: "",
			title: "",
			hypothesis: "",
			commandTemplate: defaultCommandTemplate,
			successSignal: "",
			tags: "",
		};
	}

	openAndGetValue(): Promise<ExperimentModalResult | null> {
		return new Promise((resolve) => {
			this.resolver = resolve;
			this.open();
		});
	}

	onOpen() {
		const { contentEl } = this;
		contentEl.empty();
		contentEl.createEl("h2", { text: "Create experiment" });

		new Setting(contentEl)
			.setName("Title")
			.addText((text) => text.onChange((value) => {
				this.value.title = value.trim();
			}));

		new Setting(contentEl)
			.setName("Experiment ID")
			.setDesc("Optional. Leave blank to derive from title.")
			.addText((text) => text.onChange((value) => {
				this.value.experimentId = value.trim();
			}));

		new Setting(contentEl)
			.setName("Hypothesis")
			.addTextArea((text) => text.onChange((value) => {
				this.value.hypothesis = value.trim();
			}));

		new Setting(contentEl)
			.setName("Command template")
			.addTextArea((text) => text.setValue(this.defaultCommandTemplate).onChange((value) => {
				this.value.commandTemplate = value.trim();
			}));

		new Setting(contentEl)
			.setName("Success signal")
			.addText((text) => text.onChange((value) => {
				this.value.successSignal = value.trim();
			}));

		new Setting(contentEl)
			.setName("Tags")
			.setDesc("Comma-separated")
			.addText((text) => text.onChange((value) => {
				this.value.tags = value.trim();
			}));

		new Setting(contentEl)
			.addButton((button) => button.setButtonText("Cancel").onClick(() => {
				this.close();
				this.resolver(null);
			}))
			.addButton((button) => button.setButtonText("Create").setCta().onClick(() => {
				if (!this.value.title) {
					new Notice("Experiment title is required.");
					return;
				}
				this.close();
				this.resolver(this.value);
			}));
	}
}

export class ArtifactModal extends Modal {
	private resolver!: (value: string | null) => void;
	private value = "";

	openAndGetValue(): Promise<string | null> {
		return new Promise((resolve) => {
			this.resolver = resolve;
			this.open();
		});
	}

	onOpen() {
		const { contentEl } = this;
		contentEl.empty();
		contentEl.createEl("h2", { text: "Attach artifact" });
		new Setting(contentEl)
			.setName("Artifact path")
			.setDesc("Relative path, absolute path, or short note about the artifact.")
			.addText((text) => text.onChange((value) => {
				this.value = value.trim();
			}));
		new Setting(contentEl)
			.addButton((button) => button.setButtonText("Cancel").onClick(() => {
				this.close();
				this.resolver(null);
			}))
			.addButton((button) => button.setButtonText("Attach").setCta().onClick(() => {
				if (!this.value) {
					new Notice("Artifact path is required.");
					return;
				}
				this.close();
				this.resolver(this.value);
			}));
	}
}

export class LogModal extends Modal {
	constructor(app: App, private readonly runId: string, private readonly logText: string) {
		super(app);
	}

	onOpen() {
		const { contentEl } = this;
		contentEl.empty();
		contentEl.createEl("h2", { text: `Run log: ${this.runId}` });
		contentEl.createEl("pre", { text: this.logText });
	}
}
