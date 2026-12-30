#!/usr/bin/env node
import crypto from "node:crypto";
import readline from "node:readline";

function promptHidden(question) {
  return new Promise((resolve) => {
    const stdin = process.stdin;
    const stdout = process.stdout;

    if (!stdin.isTTY) {
      const rl = readline.createInterface({ input: stdin, output: stdout });
      rl.question(question, (answer) => {
        rl.close();
        resolve(answer);
      });
      return;
    }

    stdout.write(question);
    stdin.setRawMode(true);
    stdin.resume();
    stdin.setEncoding("utf8");

    let value = "";
    const onData = (ch) => {
      if (ch === "\r" || ch === "\n" || ch === "\u0004") {
        stdin.setRawMode(false);
        stdin.pause();
        stdin.removeListener("data", onData);
        stdout.write("\n");
        resolve(value);
      } else if (ch === "\u0003") {
        stdin.setRawMode(false);
        stdout.write("\n");
        process.exit(1);
      } else if (ch === "\u007f" || ch === "\b") {
        if (value.length > 0) {
          value = value.slice(0, -1);
          stdout.write("\b \b");
        }
      } else {
        value += ch;
        stdout.write("*");
      }
    };

    stdin.on("data", onData);
  });
}

async function main() {
  const password = await promptHidden("Enter admin password (min 12 chars): ");
  if (!password || password.length < 12) {
    console.error("Password must be at least 12 characters.");
    process.exit(1);
  }

  const saltHex = crypto.randomBytes(16).toString("hex");
  const hashHex = crypto.scryptSync(password, saltHex, 64).toString("hex");
  const sessionSecret = crypto.randomBytes(32).toString("base64url");

  console.log("\nAdd these to web/.env.local (local) and Vercel Environment Variables:\n");
  console.log(`ADMIN_PASSWORD_HASH=${saltHex}:${hashHex}`);
  console.log(`ADMIN_SESSION_SECRET=${sessionSecret}`);
}

main();
