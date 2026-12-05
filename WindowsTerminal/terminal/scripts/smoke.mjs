import {spawn} from "node:child_process";
import {randomBytes} from "node:crypto";
import {resolve} from "node:path";

const token = randomBytes(32).toString("hex");
const marker = `SIYUAN_TERMINAL_${Date.now()}`;
const child = spawn(resolve("backend", "windows-terminal.exe"), [
  "--listen", "127.0.0.1:0",
  "--token", token,
  "--cwd", process.cwd(),
  "--parent-pid", String(process.pid),
], {windowsHide: true, stdio: ["ignore", "pipe", "pipe"]});

let socket;
let sessionId = "";
let output = "";
let startup = "";
const timeout = setTimeout(() => finish(new Error(`smoke test timed out; output=${JSON.stringify(output)}`)), 12000);

child.stderr.on("data", (data) => process.stderr.write(data));
child.stdout.on("data", (data) => {
  startup += data.toString("utf8");
  const newline = startup.indexOf("\n");
  if (newline < 0 || socket) return;
  const {port} = JSON.parse(startup.slice(0, newline));
  socket = new WebSocket(`ws://127.0.0.1:${port}/term-stream?token=${token}`);
  socket.addEventListener("open", () => socket.send(JSON.stringify({type: "create", request_id: "smoke", shell: "cmd", cols: 80, rows: 24})));
  socket.addEventListener("message", ({data}) => {
    const message = JSON.parse(String(data));
    if (message.type === "error") return finish(new Error(message.payload));
    if (message.type === "created") {
      sessionId = message.session_id;
      socket.send(JSON.stringify({type: "resize", session_id: sessionId, cols: 100, rows: 30}));
      socket.send(JSON.stringify({type: "data", session_id: sessionId, payload: `echo ${marker}\r`}));
    }
    if (message.type === "data") {
      output += message.encoding === "base64" ? Buffer.from(message.payload, "base64").toString("utf8") : message.payload;
      if (output.split(marker).length >= 3) {
        socket.send(JSON.stringify({type: "close", session_id: sessionId}));
        finish();
      }
    }
  });
  socket.addEventListener("error", () => finish(new Error("WebSocket connection failed")));
});
child.once("error", finish);
child.once("exit", (code) => {
  if (!socket) finish(new Error(`backend exited before startup (${code})`));
});

function finish(error) {
  clearTimeout(timeout);
  try { socket?.close(); } catch {}
  if (child.exitCode === null) child.kill();
  if (error) {
    console.error(error);
    process.exitCode = 1;
  } else {
    console.log("ConPTY smoke test passed");
  }
}
