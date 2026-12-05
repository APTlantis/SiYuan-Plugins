export type ShellKind = "powershell" | "cmd";

export interface ClientMessage {
    type: "create" | "data" | "resize" | "close";
    request_id?: string;
    session_id?: string;
    payload?: string;
    shell?: ShellKind;
    cols?: number;
    rows?: number;
}

export interface ServerMessage {
    type: "created" | "data" | "closed" | "exit" | "error";
    request_id?: string;
    session_id?: string;
    payload?: string;
    encoding?: "base64";
    shell?: ShellKind;
    exit_code?: number;
}
