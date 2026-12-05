import type {ChildProcessByStdio} from "node:child_process";
import type {Readable} from "node:stream";
import {randomBytes} from "node:crypto";
import {join} from "node:path";

const {spawn} = require("node:child_process") as typeof import("node:child_process");

interface ReadyMessage {
    port: number;
}

export class BackendProcess {
    private child: ChildProcessByStdio<null, Readable, Readable> | null = null;
    private token = "";

    async start(pluginName: string): Promise<string> {
        if (this.child) throw new Error("Terminal backend is already running");

        const workspaceDir = window.siyuan?.config?.system?.workspaceDir;
        if (!workspaceDir) throw new Error("SiYuan workspace path is unavailable");

        const executable = join(workspaceDir, "data", "plugins", pluginName, "backend", "windows-terminal.exe");
        this.token = randomBytes(32).toString("hex");
        const child = spawn(executable, [
            "--listen", "127.0.0.1:0",
            "--token", this.token,
            "--cwd", workspaceDir,
            "--parent-pid", String(process.pid),
        ], {windowsHide: true, stdio: ["ignore", "pipe", "pipe"]});
        this.child = child;

        child.stderr.on("data", (chunk: Buffer) => console.warn(`[windows-terminal backend] ${chunk.toString().trimEnd()}`));

        const ready = await new Promise<ReadyMessage>((resolve, reject) => {
            let stdout = "";
            const timer = setTimeout(() => reject(new Error("Terminal backend did not start within 8 seconds")), 8000);
            const fail = (error: Error) => {
                clearTimeout(timer);
                reject(error);
            };
            child.once("error", fail);
            child.once("exit", (code) => fail(new Error(`Terminal backend exited during startup (${code ?? "unknown"})`)));
            child.stdout.on("data", (chunk: Buffer) => {
                stdout += chunk.toString("utf8");
                const newline = stdout.indexOf("\n");
                if (newline < 0) return;
                clearTimeout(timer);
                try {
                    resolve(JSON.parse(stdout.slice(0, newline)) as ReadyMessage);
                } catch (error) {
                    reject(new Error(`Invalid backend startup response: ${String(error)}`));
                }
            });
        }).catch((error) => {
            this.stop();
            throw error;
        });

        return `ws://127.0.0.1:${ready.port}/term-stream?token=${encodeURIComponent(this.token)}`;
    }

    stop(): void {
        const child = this.child;
        this.child = null;
        this.token = "";
        if (child && child.exitCode === null) child.kill();
    }
}

declare global {
    interface Window {
        siyuan?: {
            config?: {system?: {workspaceDir?: string}};
        };
    }
}
