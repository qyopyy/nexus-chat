export const snapCommands = [
  { name: "weather", hint: "Look up a city", prompt: "" },
  { name: "resize", hint: "Resize a photo", prompt: "" },
  { name: "caption", hint: "Write three captions", prompt: "Write three captions in different tones for the supplied topic or attachment." },
  { name: "summarize", hint: "Find the main points", prompt: "Summarize the supplied text, conversation, or attachment in concise bullet points." },
  { name: "translate", hint: "Translate text", prompt: "Translate the supplied text or visible writing into the requested language. Ask which language if unspecified." },
  { name: "rewrite", hint: "Polish a draft", prompt: "Rewrite the supplied draft for clarity while preserving its meaning." },
];

export function parseSnapCommand(input: string) {
  const match = /^\/(\S*)\s*([\s\S]*)$/.exec(input.trim());
  if (!match) return null;
  const token = match[1].toLowerCase();
  const name = token === "wheather" ? "weather" : token;
  return { token, command: snapCommands.find(c => c.name === name), args: match[2].trim() };
}
