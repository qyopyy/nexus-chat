export function cleanReply(input: { title: string; body: string }) {
  const title = input.title.trim();
  const body = input.body.trim();
  if (title.length < 1 || title.length > 40) return null;
  if (body.length < 1 || body.length > 500) return null;
  return { title, body };
}
