import { rename } from "node:fs/promises";
import { spawn } from "node:child_process";

const apiDir = "src/app/api";
const parkedDir = "src/app/_api_pages_parked";

function run(command, args, env) {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, { stdio: "inherit", env, shell: false });
    child.on("exit", (code) => {
      if (code === 0) resolve();
      else reject(new Error(`${command} ${args.join(" ")} exited with ${code}`));
    });
  });
}

await rename(apiDir, parkedDir);
try {
  await run("npx", ["next", "build"], {
    ...process.env,
    GITHUB_PAGES: "1",
    NEXT_PUBLIC_BASE_PATH: "/Guess-Who",
    NEXT_PUBLIC_API_BASE: "https://docccc.apps.grok.bot",
  });
} finally {
  await rename(parkedDir, apiDir);
}
