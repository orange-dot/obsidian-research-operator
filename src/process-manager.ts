import { createWriteStream, WriteStream } from "node:fs";
import { spawn, ChildProcess } from "node:child_process";

export interface SpawnManagedProcessOptions {
	command: string;
	cwd: string;
	shell: string;
	env: NodeJS.ProcessEnv;
	logPath: string;
	onExit: (result: { code: number | null; signal: NodeJS.Signals | null }) => void;
}

export interface ManagedProcessHandle {
	child: ChildProcess;
	logStream: WriteStream;
}

export function spawnManagedProcess(options: SpawnManagedProcessOptions): ManagedProcessHandle {
	const logStream = createWriteStream(options.logPath, { flags: "a" });
	const child = spawn(options.shell, ["-lc", options.command], {
		cwd: options.cwd,
		env: options.env,
		stdio: ["ignore", "pipe", "pipe"],
	});

	child.stdout.on("data", (chunk) => {
		logStream.write(chunk);
	});
	child.stderr.on("data", (chunk) => {
		logStream.write(chunk);
	});
	child.on("close", (code, signal) => {
		logStream.end();
		options.onExit({ code, signal });
	});

	return { child, logStream };
}

export async function stopManagedProcess(pid: number, gracePeriodMs: number): Promise<void> {
	try {
		process.kill(pid, "SIGTERM");
	} catch {
		return;
	}

	await new Promise((resolve) => setTimeout(resolve, gracePeriodMs));
	if (isPidAlive(pid)) {
		try {
			process.kill(pid, "SIGKILL");
		} catch {
			// Ignore already-finished processes.
		}
	}
}

export function isPidAlive(pid: number): boolean {
	try {
		process.kill(pid, 0);
		return true;
	} catch {
		return false;
	}
}
