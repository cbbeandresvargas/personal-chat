import { createEffect, createSignal, For, onMount, Show } from "solid-js";
import { api, type Conversation, type Message } from "./api";
import Memories from "./Memories";

const isMobile = () => window.matchMedia("(max-width: 640px)").matches;

export default function App() {
  const [chats, setChats] = createSignal<Conversation[]>([]);
  const [chatId, setChatId] = createSignal<number | null>(null);
  const [messages, setMessages] = createSignal<Message[]>([]);
  const [input, setInput] = createSignal("");
  const [pending, setPending] = createSignal<string | null>(null);
  const [notice, setNotice] = createSignal("");
  const [sidebar, setSidebar] = createSignal(!isMobile());
  const [showMemories, setShowMemories] = createSignal(false);
  let bottom!: HTMLDivElement;

  const fail = (e: unknown) => setNotice(e instanceof Error ? e.message : String(e));
  const loadChats = async () => setChats(await api<Conversation[]>("/conversations"));

  onMount(() => loadChats().catch(fail));

  createEffect(() => {
    messages();
    pending();
    bottom.scrollIntoView();
  });

  async function open(id: number | null) {
    setChatId(id);
    setMessages([]);
    setNotice("");
    if (isMobile()) setSidebar(false);
    if (id === null) return;
    const rows = await api<Message[]>(`/conversations/${id}/messages`);
    // Ignora la respuesta si ya se abrió otro chat.
    if (chatId() === id) setMessages(rows);
  }

  async function remove(id: number) {
    if (!confirm("¿Eliminar este chat?")) return;
    await api(`/conversations/${id}`, "DELETE");
    if (chatId() === id) await open(null);
    await loadChats();
  }

  async function send() {
    const content = input().trim();
    if (!content || pending() !== null) return;
    setInput("");
    setNotice("");
    setPending(content);
    let id = chatId();
    try {
      // El chat se crea en D1 al enviar el primer mensaje, así no quedan chats vacíos.
      if (id === null) {
        id = (await api<Conversation>("/conversations", "POST")).id;
        setChatId(id);
      }
      const saved = await api<Message[]>(`/conversations/${id}/messages`, "POST", { content });
      if (chatId() === id) setMessages((list) => [...list, ...saved]);
    } catch (e) {
      setInput(content);
      fail(e);
    } finally {
      setPending(null);
      loadChats().catch(fail);
    }
  }

  async function remember(content: string) {
    setNotice("Extrayendo…");
    const memory = await api<{ content: string } | null>("/memories/extract", "POST", { content });
    setNotice(memory ? `Recordado: ${memory.content}` : "No encontré un dato para recordar.");
  }

  return (
    <div class="flex h-dvh">
      <Show when={sidebar()}>
        <aside class="flex w-64 shrink-0 flex-col gap-2 border-r border-[#222] bg-[#0a0a0a] p-2">
          <button class="btn" onClick={() => open(null).catch(fail)}>
            Nuevo chat
          </button>
          <nav class="flex-1 overflow-y-auto">
            <For each={chats()}>
              {(chat) => (
                <div class="flex items-center rounded-md hover:bg-[#161616]" classList={{ "bg-[#161616]": chat.id === chatId() }}>
                  <button class="min-w-0 flex-1 truncate px-3 py-2 text-left" onClick={() => open(chat.id).catch(fail)}>
                    {chat.title}
                  </button>
                  <button class="px-3 py-2 text-[#a3a3a3] hover:text-white" aria-label="Eliminar chat" onClick={() => remove(chat.id).catch(fail)}>
                    ×
                  </button>
                </div>
              )}
            </For>
          </nav>
          <button class="btn-ghost" onClick={() => setShowMemories(true)}>
            Memoria global
          </button>
        </aside>
      </Show>

      <main class="flex min-w-0 flex-1 flex-col">
        <header class="border-b border-[#222] p-2">
          <button class="rounded-md px-3 py-1 text-[#a3a3a3] hover:text-white" aria-label="Mostrar u ocultar chats" onClick={() => setSidebar((v) => !v)}>
            ☰
          </button>
        </header>

        <div class="flex-1 overflow-y-auto">
          <div class="mx-auto flex max-w-2xl flex-col gap-4 p-4">
            <Show when={!messages().length && pending() === null}>
              <p class="mt-20 text-center text-[#a3a3a3]">Escribe para empezar.</p>
            </Show>
            <For each={messages()}>
              {(m) => (
                <Show
                  when={m.role === "user"}
                  fallback={<p class="whitespace-pre-wrap break-words text-[#d4d4d4]">{m.content}</p>}
                >
                  <div class="flex max-w-[85%] flex-col items-end gap-1 self-end">
                    <p class="whitespace-pre-wrap break-words rounded-lg bg-white px-3 py-2 text-black">{m.content}</p>
                    <button class="text-xs text-[#a3a3a3] hover:text-white" onClick={() => remember(m.content).catch(fail)}>
                      Recordar
                    </button>
                  </div>
                </Show>
              )}
            </For>
            <Show when={pending()}>
              <p class="max-w-[85%] self-end whitespace-pre-wrap break-words rounded-lg bg-white px-3 py-2 text-black">{pending()}</p>
              <p class="text-[#a3a3a3]">Pensando…</p>
            </Show>
            <div ref={bottom} />
          </div>
        </div>

        <form
          class="mx-auto w-full max-w-2xl p-4"
          onSubmit={(e) => {
            e.preventDefault();
            send();
          }}
        >
          <p class="mb-2 min-h-5 text-xs text-[#a3a3a3]" role="status">
            {notice()}
          </p>
          <div class="flex items-end gap-2">
            <textarea
              class="input resize-none"
              rows="2"
              placeholder="Mensaje"
              value={input()}
              onInput={(e) => setInput(e.currentTarget.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.shiftKey && !e.isComposing) {
                  e.preventDefault();
                  send();
                }
              }}
            />
            <button class="btn" disabled={!input().trim() || pending() !== null}>
              Enviar
            </button>
          </div>
        </form>
      </main>

      <Show when={showMemories()}>
        <Memories onClose={() => setShowMemories(false)} onError={(e) => { setShowMemories(false); fail(e); }} />
      </Show>
    </div>
  );
}
