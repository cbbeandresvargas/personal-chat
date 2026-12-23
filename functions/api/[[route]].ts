import { Hono } from "hono";
import { basicAuth } from "hono/basic-auth";
import { handle } from "hono/cloudflare-pages";
import { csrf } from "hono/csrf";
import { HTTPException } from "hono/http-exception";

type Env = { DB: D1Database; AI: Ai; APP_PASSWORD?: string };
type ChatMessage = { role: "system" | "user" | "assistant"; content: string };

const MODEL = "@cf/google/gemma-4-26b-a4b-it";
const HISTORY = 15;
const SYSTEM_PROMPT =
  "Eres mi asistente personal. Responde siempre en español, de forma breve, directa " +
  "y sin relleno ni redundancias.";
const EXTRACT_PROMPT =
  "Extrae del mensaje el dato más importante y duradero sobre el usuario, como una sola " +
  "frase corta en español y en tercera persona. Responde solo con la frase. " +
  "Si no hay ningún dato sobre el usuario, responde exactamente: NADA";

async function ask(ai: Ai, messages: ChatMessage[], maxTokens: number) {
  const result = (await ai.run(MODEL as keyof AiModels, {
    messages,
    max_tokens: maxTokens,
    chat_template_kwargs: { enable_thinking: false },
  })) as { choices?: { message?: { content?: string } }[] };
  const text = result.choices?.[0]?.message?.content?.trim();
  if (!text) throw new HTTPException(502, { message: "El modelo no devolvió respuesta" });
  return text;
}

async function readContent(req: { json: () => Promise<unknown> }) {
  const body = (await req.json().catch(() => null)) as { content?: unknown } | null;
  const content = typeof body?.content === "string" ? body.content.trim() : "";
  if (!content) throw new HTTPException(400, { message: "Falta el contenido" });
  return content;
}

const app = new Hono<{ Bindings: Env }>().basePath("/api");

app.onError((err, c) => {
  if (err instanceof HTTPException) {
    // Las respuestas de basicAuth/csrf ya vienen armadas.
    return err.res ?? c.json({ error: err.message }, err.status);
  }
  console.error(err);
  return c.json({ error: "Error interno" }, 500);
});

// Protección opcional: solo se activa si existe el secreto APP_PASSWORD.
app.use("*", (c, next) =>
  c.env.APP_PASSWORD
    ? basicAuth({ username: "yo", password: c.env.APP_PASSWORD })(c, next)
    : next(),
);
app.use("*", csrf());

// --- Conversaciones ---

app.get("/conversations", async (c) => {
  const { results } = await c.env.DB.prepare("SELECT * FROM conversations ORDER BY id DESC").all();
  return c.json(results);
});

app.post("/conversations", async (c) => {
  const row = await c.env.DB.prepare("INSERT INTO conversations DEFAULT VALUES RETURNING *").first();
  return c.json(row, 201);
});

app.delete("/conversations/:id", async (c) => {
  // Los mensajes se borran en cascada.
  await c.env.DB.prepare("DELETE FROM conversations WHERE id = ?").bind(c.req.param("id")).run();
  return c.body(null, 204);
});

app.get("/conversations/:id/messages", async (c) => {
  const { results } = await c.env.DB.prepare(
    "SELECT * FROM messages WHERE conversation_id = ? ORDER BY id",
  )
    .bind(c.req.param("id"))
    .all();
  return c.json(results);
});

app.post("/conversations/:id/messages", async (c) => {
  const id = Number(c.req.param("id"));
  const content = await readContent(c.req);
  const db = c.env.DB;

  const exists = await db.prepare("SELECT 1 FROM conversations WHERE id = ?").bind(id).first();
  if (!exists) return c.json({ error: "Chat no encontrado" }, 404);

  const [memories, history] = await Promise.all([
    db.prepare("SELECT content FROM memories ORDER BY id").all<{ content: string }>(),
    db
      .prepare("SELECT role, content FROM messages WHERE conversation_id = ? ORDER BY id DESC LIMIT ?")
      .bind(id, HISTORY - 1) // el mensaje nuevo completa los 15
      .all<ChatMessage>(),
  ]);

  const facts = memories.results.map((m) => `- ${m.content}`).join("\n");
  const system = facts ? `${SYSTEM_PROMPT}\n\nLo que sabes sobre mí:\n${facts}` : SYSTEM_PROMPT;

  // Se llama al modelo antes de guardar: si falla, no quedan mensajes huérfanos.
  const reply = await ask(
    c.env.AI,
    [{ role: "system", content: system }, ...history.results.reverse(), { role: "user", content }],
    1024,
  );

  const insert = db.prepare(
    "INSERT INTO messages (conversation_id, role, content) VALUES (?, ?, ?) RETURNING *",
  );
  const [user, assistant] = await db.batch([
    insert.bind(id, "user", content),
    insert.bind(id, "assistant", reply),
    // El primer mensaje da nombre al chat.
    db
      .prepare("UPDATE conversations SET title = ? WHERE id = ? AND title = 'Nuevo chat'")
      .bind(content.slice(0, 40), id),
  ]);
  return c.json([user.results[0], assistant.results[0]], 201);
});

// --- Memoria global ---

const saveMemory = (db: D1Database, content: string) =>
  db.prepare("INSERT INTO memories (content) VALUES (?) RETURNING *").bind(content).first();

app.get("/memories", async (c) => {
  const { results } = await c.env.DB.prepare("SELECT * FROM memories ORDER BY id DESC").all();
  return c.json(results);
});

app.post("/memories", async (c) => {
  return c.json(await saveMemory(c.env.DB, await readContent(c.req)), 201);
});

app.post("/memories/extract", async (c) => {
  const content = await readContent(c.req);
  const fact = await ask(
    c.env.AI,
    [
      { role: "system", content: EXTRACT_PROMPT },
      { role: "user", content },
    ],
    100,
  );
  if (/^\W*nada\W*$/i.test(fact)) return c.json(null);
  return c.json(await saveMemory(c.env.DB, fact), 201);
});

app.delete("/memories/:id", async (c) => {
  await c.env.DB.prepare("DELETE FROM memories WHERE id = ?").bind(c.req.param("id")).run();
  return c.body(null, 204);
});

export const onRequest = handle(app);
