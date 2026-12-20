import { OpenRouterProvider } from "./openrouter.ts";

const provider = new OpenRouterProvider();

for await (const event of provider.stream(
  [{ role: "user", content: "Say hello in exactly five words." }],
  [],
)) {
  if (event.type === "text") {
    process.stdout.write(event.text);
  } else if (event.type === "usage") {
    process.stdout.write(`\n[usage] ${JSON.stringify(event.usage)}`);
  }
}

process.stdout.write("\n");
