# Obsidian Research Operator

Local-first experiment orchestration for Obsidian. Research Operator binds a
workspace to a vault folder, creates note-backed experiment records, runs local
commands, tracks logs and artifacts, and helps you compare runs against a
baseline without leaving Obsidian.

## Requirements

- Obsidian `1.5.0+` on desktop
- A local filesystem vault
- A local workspace or project folder to bind
- A shell available on the host machine (`/bin/bash` by default)
- Optional `git` if you want branch / commit / dirty-state snapshots
- Optional local tools such as `codex`, Python CLIs, or custom scripts if your
  experiment commands use them

## What it does

- Binds an external workspace to a vault-native research area
- Creates project, experiment, run, decision, and dashboard notes
- Starts and stops local experiment commands from Obsidian
- Tracks logs, metrics, and artifact directories per run
- Captures lightweight git state for each run when available
- Compares the latest run against the current baseline
- Exposes an operator side panel for status, logs, and recent runs

## Commands

- `Bind project`
- `Create experiment from template`
- `Run current experiment`
- `Stop active run`
- `Refresh run status`
- `Open latest run log`
- `Attach artifact to current run`
- `Compare latest run to baseline`
- `Create decision note`
- `Promote current run to baseline`
- `Open operator panel`
- `Create project dashboard note`

## Quick start

1. Place this repo in your vault under `.obsidian/plugins/research-operator`
   or copy the built `main.js`, `manifest.json`, and `styles.css` there.
2. Enable the plugin in **Settings -> Community plugins**.
3. Open **Research Operator** settings and confirm the default shell and log
   preferences.
4. Run `Bind project` and point the plugin at a local workspace.
5. Run `Create experiment from template`, then execute the experiment from the
   note or command palette.

## Settings

- Default command template
- Execution shell
- Stop grace period
- Log tail line count
- Whether to open run / decision notes automatically
- Notices on success and warning paths

## Architecture

The plugin stores its state in markdown notes and frontmatter inside the vault.
Project bindings point at local workspace roots, runs are executed through a
managed shell process, and the operator view renders recent state from note
storage plus the active process record. Git metadata and metric comparisons are
captured opportunistically rather than as a hard dependency.

## Status

This repo is extracted from a working local plugin and packaged as a standalone
public project. It is desktop-only and designed for local-first workflows. It is
not yet prepared for Community Plugins submission.

## Screenshots

- TODO: operator panel overview
- TODO: experiment note + run note flow
- TODO: baseline comparison example
