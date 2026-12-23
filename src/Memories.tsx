import { createSignal, For, onMount, Show } from "solid-js";
import { api, type Memory } from "./api";

export default function Memories(props: { onClose: () => void; onError: (e: unknown) => void }) {
  const [memories, setMemories] = createSignal<Memory[]>([]);
  const [text, setText] = createSignal("");
  let dialog!: HTMLDialogElement;

  const load = async () => setMemories(await api<Memory[]>("/memories"));
  const run = (action: () => Promise<unknown>) => action().catch(props.onError);

  onMount(() => {
    dialog.showModal();
    run(load);
  });

  const add = (e: Event) => {
    e.preventDefault();
    const content = text().trim();
    if (!content) return;
    run(async () => {
      await api("/memories", "POST", { content });
      setText("");
      await load();
    });
  };

  const remove = (id: number) =>
    run(async () => {
      await api(`/memories/${id}`, "DELETE");
      await load();
    });

  return (
    <dialog
      ref={dialog}
      onClose={props.onClose}
      class="m-auto w-[min(32rem,92vw)] rounded-lg border border-[#222] bg-[#0a0a0a] p-4 text-white backdrop:bg-black/80"
    >
      <div class="mb-3 flex items-center justify-between">
        <h2 class="font-medium">Memoria global</h2>
        <button class="text-[#a3a3a3] hover:text-white" onClick={() => dialog.close()}>
          Cerrar
        </button>
      </div>
      <form onSubmit={add} class="mb-3 flex gap-2">
        <input
          class="input"
          placeholder="Ej: Vivo en La Paz"
          value={text()}
          onInput={(e) => setText(e.currentTarget.value)}
        />
        <button class="btn">Agregar</button>
      </form>
      <ul class="max-h-[50vh] overflow-y-auto">
        <For each={memories()}>
          {(m) => (
            <li class="flex items-start justify-between gap-3 border-t border-[#222] py-2">
              <span class="break-words min-w-0">{m.content}</span>
              <button class="text-[#a3a3a3] hover:text-white" onClick={() => remove(m.id)}>
                Borrar
              </button>
            </li>
          )}
        </For>
      </ul>
      <Show when={!memories().length}>
        <p class="text-[#a3a3a3]">Sin memorias todavía.</p>
      </Show>
    </dialog>
  );
}
