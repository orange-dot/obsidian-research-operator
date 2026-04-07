import {
	DecisionNoteData,
	ExperimentNoteData,
	ProjectBinding,
	ProjectNoteData,
	RunNoteData,
} from "./types";
import { composeMarkdown } from "./helpers";

export function projectReadmeMarkdown(project: ProjectBinding, data: ProjectNoteData): string {
	return composeMarkdown(data as unknown as Record<string, unknown>, [
		`# ${project.name}`,
		"",
		"## Operator Summary",
		"- Bound local workspace for repeatable research execution.",
		"- Use this space for extraction, comparison, synthesis, or report-generation runs.",
		"- Baseline runs can be promoted after a result proves stable enough to reuse.",
		"",
		"## Workflow",
		"1. Create an experiment note for a research question or pipeline step.",
		"2. Run the job from Obsidian.",
		"3. Review logs, metrics, markdown outputs, and artifacts.",
		"4. Write a decision note and promote a baseline when appropriate.",
	].join("\n"));
}

export function experimentMarkdown(data: ExperimentNoteData): string {
	return composeMarkdown(data as unknown as Record<string, unknown>, [
		`# ${data.title}`,
		"",
		"## Hypothesis",
		data.hypothesis || "State the research question, expected result, or workflow change you want to test.",
		"",
		"## Plan",
		"- Inputs and source notes:",
		"- Intervention or command intent:",
		"- Expected signal or artifact:",
		"",
		"## Command",
		"```bash",
		data.command_template || "",
		"```",
		"",
		"## Notes",
		"",
	].join("\n"));
}

export function runMarkdown(data: RunNoteData, experimentTitle: string): string {
	return composeMarkdown(data as unknown as Record<string, unknown>, [
		`# Run ${data.run_id}`,
		"",
		`Experiment: ${experimentTitle}`,
		"",
		"## Status",
		`- Status: ${data.status}`,
		`- Started: ${data.started_at || "pending"}`,
		`- Finished: ${data.finished_at || "pending"}`,
		`- Exit code: ${data.exit_code ?? "pending"}`,
		"",
		"## Log",
		`- Log path: ${data.log_path}`,
		"",
		"## Artifacts",
		"- None yet.",
		"",
		"## Baseline Comparison",
		"Not generated yet.",
	].join("\n"));
}

export function decisionMarkdown(data: DecisionNoteData, summary: string): string {
	return composeMarkdown(data as unknown as Record<string, unknown>, [
		`# Decision for ${data.run_id}`,
		"",
		"## Outcome",
		"- Decision:",
		"- Why:",
		"",
		"## Evidence",
		summary || "No comparison summary was available.",
		"",
		"## Next Step",
		"-",
	].join("\n"));
}

export function dashboardMarkdown(project: ProjectBinding): string {
	return [
		`# ${project.name} Dashboard`,
		"",
		"## Recent Runs",
		"```dataview",
		`TABLE run_id, status, started_at, finished_at, experiment_id FROM "${project.vaultFolder}/runs" SORT started_at DESC LIMIT 10`,
		"```",
		"",
		"## Experiments",
		"```dataview",
		`TABLE experiment_id, status, hypothesis, baseline_run_id FROM "${project.vaultFolder}/experiments" SORT experiment_id ASC`,
		"```",
		"",
		"## Decisions",
		"```dataview",
		`TABLE run_id, decision, created_at FROM "${project.vaultFolder}/decisions" SORT created_at DESC LIMIT 10`,
		"```",
	].join("\n");
}
