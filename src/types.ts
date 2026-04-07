export type RunStatus = "draft" | "ready" | "running" | "completed" | "failed" | "aborted" | "interrupted" | "promoted";
export type DecisionValue = "keep exploring" | "reject" | "investigate" | "promote";

export interface ProjectBinding {
	projectId: string;
	name: string;
	projectRoot: string;
	vaultFolder: string;
	defaultCommandTemplate: string;
}

export interface ResearchOperatorSettings {
	projects: ProjectBinding[];
	defaultCommandTemplate: string;
	stopGracePeriodMs: number;
	executionShell: string;
	openRunNoteOnStart: boolean;
	openDecisionNoteOnCreate: boolean;
	logTailLines: number;
	showNotices: boolean;
	lastActiveRunId: string;
}

export interface ParsedNoteDocument {
	frontmatter: Record<string, unknown>;
	body: string;
	hasFrontmatter: boolean;
}

export interface ProjectNoteData {
	project_id: string;
	name: string;
	project_root: string;
	default_command_template: string;
	baseline_run_id: string;
	status: string;
}

export interface ExperimentNoteData {
	project_id: string;
	experiment_id: string;
	title: string;
	status: string;
	hypothesis: string;
	command_template: string;
	baseline_run_id: string;
	success_signal: string;
	tags: string[];
}

export interface RunNoteData {
	project_id: string;
	experiment_id: string;
	run_id: string;
	status: RunStatus;
	started_at: string;
	finished_at: string;
	pid: number | null;
	exit_code: number | null;
	log_path: string;
	run_dir: string;
	baseline_run_id: string;
	git_branch: string;
	git_commit: string;
	git_dirty: boolean;
	artifacts: string[];
}

export interface DecisionNoteData {
	project_id: string;
	experiment_id: string;
	run_id: string;
	decision: DecisionValue | "";
	created_at: string;
}

export interface ResolvedExperimentContext {
	filePath: string;
	project: ProjectBinding;
	experimentId: string;
	title: string;
	commandTemplate: string;
	baselineRunId: string;
	hypothesis: string;
	successSignal: string;
}

export interface ResolvedRunContext {
	filePath: string;
	project: ProjectBinding;
	run: RunNoteData;
	experimentTitle: string;
}

export interface RunPaths {
	runId: string;
	runDir: string;
	logPath: string;
	metricsPath: string;
}

export interface GitSnapshot {
	branch: string;
	commit: string;
	dirty: boolean;
}

export interface ActiveRunRecord {
	runId: string;
	projectId: string;
	experimentId: string;
	runNotePath: string;
	logPath: string;
	startedAt: string;
	pid: number;
	status: RunStatus;
}

export interface CompareEntry {
	key: string;
	baseline: unknown;
	current: unknown;
}

export interface CompareResult {
	hasMetrics: boolean;
	baselineRunId: string;
	baselineMetricsPath: string;
	currentMetricsPath: string;
	entries: CompareEntry[];
}

export interface OperatorViewModel {
	projects: ProjectBinding[];
	activeProject: ProjectBinding | null;
	activeRun: ActiveRunRecord | null;
	recentRuns: RunNoteData[];
	logTail: string;
	latestCompareSummary: string;
}

export interface ResearchOperatorController {
	subscribeViewModel(listener: () => void): () => void;
	getViewModel(): Promise<OperatorViewModel>;
	runBindProjectCommand(): Promise<void>;
	runCreateExperimentCommand(): Promise<void>;
	runStopActiveRunCommand(): Promise<void>;
	runRefreshStatusCommand(): Promise<void>;
}
