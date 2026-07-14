import { stdin, stdout, stderr, exit } from "node:process";
import { encrypt } from "../src/lib/encryption";

function promptHidden(prompt: string): Promise<string> {
  return new Promise((resolve, reject) => {
    if (!stdin.isTTY) {
      let piped = "";
      stdin.setEncoding("utf8");
      stdin.on("data", (chunk) => {
        piped += chunk;
      });
      stdin.on("end", () => resolve(piped.trim()));
      stdin.on("error", reject);
      return;
    }

    stdout.write(prompt);
    stdin.setRawMode(true);
    stdin.resume();
    stdin.setEncoding("utf8");

    let buf = "";
    stdin.on("data", (ch: string) => {
      switch (ch) {
        case "\r":
        case "\n":
        case "\u0004":
          stdin.setRawMode(false);
          stdin.pause();
          stdout.write("\n");
          resolve(buf);
          return;
        case "\u0003":
          stdout.write("\n");
          exit(130);
          return;
        case "\u007f":
          buf = buf.slice(0, -1);
          return;
        default:
          buf += ch;
      }
    });
  });
}

async function main(): Promise<void> {
  if (!process.env.ENCRYPTION_KEY) {
    stderr.write("ENCRYPTION_KEY not set. Source your .env first.\n");
    exit(1);
  }

  const privateKey = await promptHidden("Private key (hidden): ");
  if (!privateKey) {
    stderr.write("No input received.\n");
    exit(1);
  }

  stdout.write(`${encrypt(privateKey)}\n`);
}

main().catch((error) => {
  stderr.write(`${error instanceof Error ? error.message : String(error)}\n`);
  exit(1);
});
