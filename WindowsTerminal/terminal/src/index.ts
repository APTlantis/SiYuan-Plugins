import {Plugin, showMessage} from "siyuan";
import {FitAddon} from "@xterm/addon-fit";
import {Terminal} from "@xterm/xterm";
import "@xterm/xterm/css/xterm.css";
import "./style.css";
import {BackendProcess} from "./backend";
import type {ClientMessage, ServerMessage, ShellKind} from "./types";

const DOCK_TYPE = "windows-terminal-dock";

interface TerminalTab {
    id: string;
    shell: ShellKind;
    terminal: Terminal;
    fit: FitAddon;
    wrapper: HTMLDivElement;
    button: HTMLButtonElement;
    exited: boolean;
}

export default class WindowsTerminalPlugin extends Plugin {
    private backend = new BackendProcess();
    private socket: WebSocket | null = null;
    private tabs = new Map<string, TerminalTab>();
    private pending = new Map<string, ShellKind>();
    private activeId: string | null = null;
    private tabStrip: HTMLDivElement | null = null;
    private viewport: HTMLDivElement | null = null;
    private status: HTMLDivElement | null = null;
    private resizeObserver: ResizeObserver | null = null;
    private disposed = false;

    onload(): void {
        this.addIcons(`<symbol id="iconWindowsTerminal" viewBox="0 0 32 32"><path d="M3 5h26v22H3V5zm3 4v3l5 4-5 4v3l8-7-8-7zm9 11v3h10v-3H15z"/></symbol>`);
        this.addDock({
            config: {position: "RightBottom", size: {width: 520, height: 320}, icon: "iconWindowsTerminal", title: "Windows Terminal"},
            data: {},
            type: DOCK_TYPE,
            init: (dock) => void this.mount(dock.element as HTMLElement),
            resize: () => this.fitActive(),
            destroy: () => {
                this.disposed = true;
                this.shutdown();
            },
        });
    }

    onunload(): void {
        this.disposed = true;
        this.shutdown();
    }

    private async mount(parent: HTMLElement): Promise<void> {
        this.disposed = false;
        parent.replaceChildren();
        parent.classList.add("windows-terminal");

        const toolbar = document.createElement("div");
        toolbar.className = "windows-terminal__toolbar";
        this.tabStrip = document.createElement("div");
        this.tabStrip.className = "windows-terminal__tabs";
        toolbar.append(this.tabStrip, this.makeNewButton("powershell", "+ PowerShell"), this.makeNewButton("cmd", "+ CMD"));

        this.viewport = document.createElement("div");
        this.viewport.className = "windows-terminal__viewport";
        this.status = document.createElement("div");
        this.status.className = "windows-terminal__status";
        this.status.textContent = "Starting native terminal backend…";
        this.viewport.append(this.status);
        parent.append(toolbar, this.viewport);

        this.resizeObserver = new ResizeObserver(() => this.fitActive());
        this.resizeObserver.observe(this.viewport);

        try {
            const url = await this.backend.start(this.name);
            if (this.disposed || !this.viewport) return;
            this.connect(url);
        } catch (error) {
            this.setStatus(`Unable to start terminal: ${error instanceof Error ? error.message : String(error)}`, true);
        }
    }

    private connect(url: string): void {
        const socket = new WebSocket(url);
        this.socket = socket;
        socket.addEventListener("open", () => {
            this.setStatus("", false);
            this.createSession("powershell");
        });
        socket.addEventListener("message", (event) => this.handleMessage(String(event.data)));
        socket.addEventListener("close", () => {
            if (!this.disposed) this.setStatus("Terminal backend disconnected. Disable and re-enable the plugin to restart it.", true);
        });
        socket.addEventListener("error", () => this.setStatus("Could not connect to the terminal backend.", true));
    }

    private makeNewButton(shell: ShellKind, label: string): HTMLButtonElement {
        const button = document.createElement("button");
        button.className = "b3-button b3-button--text windows-terminal__new";
        button.type = "button";
        button.textContent = label;
        button.addEventListener("click", () => this.createSession(shell));
        return button;
    }

    private createSession(shell: ShellKind): void {
        if (this.socket?.readyState !== WebSocket.OPEN) return;
        const requestId = crypto.randomUUID();
        this.pending.set(requestId, shell);
        this.send({type: "create", request_id: requestId, shell, cols: 80, rows: 24});
    }

    private handleMessage(raw: string): void {
        let message: ServerMessage;
        try {
            message = JSON.parse(raw) as ServerMessage;
        } catch {
            return;
        }
        if (message.type === "created" && message.session_id && message.request_id) {
            const shell = this.pending.get(message.request_id) ?? message.shell ?? "powershell";
            this.pending.delete(message.request_id);
            this.addTerminalTab(message.session_id, shell);
            return;
        }
        if (message.type === "data" && message.session_id) {
            const terminal = this.tabs.get(message.session_id)?.terminal;
            if (terminal) terminal.write(message.encoding === "base64" ? decodeBase64(message.payload ?? "") : (message.payload ?? ""));
            return;
        }
        if (message.type === "closed" && message.session_id) {
            this.removeTab(message.session_id);
            return;
        }
        if (message.type === "exit" && message.session_id) {
            const tab = this.tabs.get(message.session_id);
            if (tab) {
                tab.exited = true;
                tab.button.classList.add("windows-terminal__tab--exited");
                tab.terminal.write(`\r\n\x1b[90m[process exited: ${message.exit_code ?? "unknown"}]\x1b[0m\r\n`);
            }
            return;
        }
        if (message.type === "error") {
            if (message.request_id) this.pending.delete(message.request_id);
            showMessage(`Windows Terminal: ${message.payload ?? "Backend error"}`, 5000, "error");
        }
    }

    private addTerminalTab(id: string, shell: ShellKind): void {
        if (!this.viewport || !this.tabStrip) return;
        const wrapper = document.createElement("div");
        wrapper.className = "windows-terminal__session";
        wrapper.hidden = true;
        this.viewport.append(wrapper);

        const fit = new FitAddon();
        const terminal = new Terminal({
            cursorBlink: true,
            convertEol: false,
            fontFamily: '"Cascadia Mono", "Cascadia Code", Consolas, monospace',
            fontSize: 13,
            scrollback: 5000,
            theme: {background: "#101317", foreground: "#d8dee9", cursor: "#78a9ff", selectionBackground: "#3b496480"},
        });
        terminal.loadAddon(fit);
        terminal.open(wrapper);
        terminal.onData((payload) => {
            if (!this.tabs.get(id)?.exited) this.send({type: "data", session_id: id, payload});
        });

        const button = document.createElement("button");
        button.className = "windows-terminal__tab";
        button.type = "button";
        const title = document.createElement("span");
        title.textContent = `${shell === "cmd" ? "CMD" : "PowerShell"} ${id.slice(0, 4)}`;
        const close = document.createElement("span");
        close.className = "windows-terminal__close";
        close.textContent = "×";
        close.title = "Close terminal";
        close.addEventListener("click", (event) => {
            event.stopPropagation();
            if (this.tabs.get(id)?.exited) this.removeTab(id);
            else this.send({type: "close", session_id: id});
        });
        button.append(title, close);
        button.addEventListener("click", () => this.switchTab(id));
        this.tabStrip.append(button);

        this.tabs.set(id, {id, shell, terminal, fit, wrapper, button, exited: false});
        this.switchTab(id);
    }

    private switchTab(id: string): void {
        if (!this.tabs.has(id)) return;
        this.activeId = id;
        for (const [tabId, tab] of this.tabs) {
            const active = tabId === id;
            tab.wrapper.hidden = !active;
            tab.button.classList.toggle("windows-terminal__tab--active", active);
        }
        requestAnimationFrame(() => this.fitActive());
    }

    private removeTab(id: string): void {
        const tab = this.tabs.get(id);
        if (!tab) return;
        tab.terminal.dispose();
        tab.wrapper.remove();
        tab.button.remove();
        this.tabs.delete(id);
        if (this.activeId === id) {
            const next = Array.from(this.tabs.keys()).at(-1) ?? null;
            this.activeId = next;
            if (next) this.switchTab(next);
            else this.setStatus("No terminal sessions. Choose + PowerShell or + CMD.", false);
        }
    }

    private fitActive(): void {
        const tab = this.activeId ? this.tabs.get(this.activeId) : undefined;
        if (!tab || tab.wrapper.hidden || !tab.wrapper.isConnected) return;
        try {
            tab.fit.fit();
            this.send({type: "resize", session_id: tab.id, cols: tab.terminal.cols, rows: tab.terminal.rows});
            tab.terminal.focus();
        } catch {
            // The dock may be between layout states; the observer will retry.
        }
    }

    private send(message: ClientMessage): void {
        if (this.socket?.readyState === WebSocket.OPEN) this.socket.send(JSON.stringify(message));
    }

    private setStatus(text: string, error: boolean): void {
        if (!this.status) return;
        this.status.textContent = text;
        this.status.hidden = text.length === 0;
        this.status.classList.toggle("windows-terminal__status--error", error);
    }

    private destroyView(): void {
        this.resizeObserver?.disconnect();
        this.resizeObserver = null;
        for (const tab of this.tabs.values()) tab.terminal.dispose();
        this.tabs.clear();
        this.pending.clear();
        this.activeId = null;
        this.tabStrip = null;
        this.viewport = null;
        this.status = null;
    }

    private shutdown(): void {
        this.destroyView();
        this.socket?.close(1000, "Plugin stopped");
        this.socket = null;
        this.backend.stop();
    }
}

function decodeBase64(value: string): Uint8Array {
    const binary = atob(value);
    const bytes = new Uint8Array(binary.length);
    for (let index = 0; index < binary.length; index++) bytes[index] = binary.charCodeAt(index);
    return bytes;
}
