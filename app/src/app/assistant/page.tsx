
"use client";

import { useState, type FormEvent } from "react";
import {
  Sparkles,
  Send,
  Plus,
  Bot,
  User,
  ArrowUpRight,
  Check,
  X,
  ClipboardList,
} from "lucide-react";
import AppLayout from "../../components/AppLayout";
import { supabase } from "../../lib/supabase";

type TaskAction = {
  type: "create_task";
  property_id: string;
  unit_id: string | null;
  title: string;
  description: string | null;
  category: "cleaning" | "maintenance" | "preparation" | "supplies" | "other";
  priority: "low" | "normal" | "high" | "critical";
  due_at: string | null;
};

type Message = {
  id: number;
  role: "user" | "assistant";
  content: string;
  action?: TaskAction | null;
  actionStatus?: "confirmed" | "cancelled" | "error";
  operationalAlerts?: OperationalAlert[];
};

type OperationalAlert = {
  property: string;
  unit: string;
  arrivalDate: string;
  status: "needs_attention" | "no_open_tasks";
  tasks: {
    title: string;
    status: string;
  }[];
};

type AssistantApiResponse = {
  reply: string;
  action: TaskAction | null;
  operationalAlerts: OperationalAlert[];
  error?: string;
};

const suggestions = [
  "Quelles sont mes arrivées aujourd'hui ?",
  "Résume les tâches en attente",
  "Quel est mon chiffre d'affaires ?",
  "Aide-moi à organiser ma journée",
];

const categoryLabels: Record<TaskAction["category"], string> = {
  cleaning: "Ménage",
  maintenance: "Maintenance",
  preparation: "Préparation",
  supplies: "Approvisionnement",
  other: "Autre",
};

const priorityLabels: Record<TaskAction["priority"], string> = {
  low: "Faible",
  normal: "Normale",
  high: "Élevée",
  critical: "Critique",
};

export default function AssistantPage() {
  const [message, setMessage] = useState("");
const [messages, setMessages] = useState<Message[]>([]);
const [processingActionId, setProcessingActionId] = useState<number | null>(null);
  
const handleActionDecision = async (
  messageId: number,
  decision: "confirmed" | "cancelled"
) => {
  if (processingActionId !== null) return;
  if (decision === "cancelled") {
    setMessages((previous) =>
      previous.map((item) =>
        item.id === messageId
          ? { ...item, actionStatus: "cancelled" }
          : item
      )
    );
    return;
  }

  const targetMessage = messages.find((item) => item.id === messageId);

  if (!targetMessage?.action) return;

setProcessingActionId(messageId);

try {
    setMessages((previous) =>
      previous.map((item) =>
        item.id === messageId
          ? { ...item, actionStatus: undefined }
          : item
      )
    );

    const {
      data: { session },
    } = await supabase.auth.getSession();

    if (!session) {
      throw new Error("Session expirée. Veuillez vous reconnecter.");
    }

    const response = await fetch("/api/assistant/actions/confirm", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${session.access_token}`,
      },
      body: JSON.stringify({ action: targetMessage.action }),
    });

    const data = await response.json();

    if (!response.ok) {
      throw new Error(data.error || "Impossible de créer la tâche.");
    }

    setMessages((previous) =>
      previous.map((item) =>
        item.id === messageId
          ? {
              ...item,
              actionStatus: "confirmed",
              content: `${item.content}\n\n${data.message}`,
            }
          : item
      )
    );
    } catch (error) {
  const errorMessage = {
    id: Date.now(),
    role: "assistant" as const,
    content:
  error instanceof Error && error.message === "Load failed"
    ? "Je suis désolée, la connexion a été interrompue. Ta tâche n'a pas pu être créée. Vérifie ta connexion puis réessaie."
    : error instanceof Error
      ? `Je suis désolée, je n'ai pas réussi à créer cette tâche. ${error.message} Tu peux réessayer.`
      : "Je suis désolée, une erreur est survenue lors de la création. Tu peux réessayer.",
  };

  setMessages((previous) => {
    const messageIndex = previous.findIndex(
      (item) => item.id === messageId
    );

    if (messageIndex === -1) {
      return [...previous, errorMessage];
    }

    return [
  ...previous.slice(0, messageIndex),
  {
    ...previous[messageIndex],
    actionStatus: "error" as const,
  },
  errorMessage,
  ...previous.slice(messageIndex + 1),
];
  });
  } finally {
    setProcessingActionId(null);
  }
};

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();

    const content = message.trim();
    if (!content) return;

    setMessage("");

    setMessages((previous) => [
      ...previous,
      {
        id: Date.now(),
        role: "user",
        content,
      },
    ]);

    try {
      const {
        data: { session },
      } = await supabase.auth.getSession();

      if (!session) {
        throw new Error("Session expirée. Veuillez vous reconnecter.");
      }

      const response = await fetch("/api/assistant/chat", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${session.access_token}`,
        },
        body: JSON.stringify({ message: content }),
      });

      const data: AssistantApiResponse = await response.json();

      if (!response.ok) {
        throw new Error(data.error || "Une erreur est survenue.");
      }

      setMessages((previous) => [
        ...previous,
        {
          id: Date.now(),
          role: "assistant",
          content: data.reply,
          action: data.action ?? null,
          operationalAlerts: data.operationalAlerts ?? [],
        },
      ]);
    
} catch (error) {
  setMessages((previous) => [
    ...previous,
    {
      id: Date.now(),
      role: "assistant",
      content:
        error instanceof Error
          ? error.message
          : "Impossible de contacter l'assistant.",
    },
  ]);
}
};
  return (
    <AppLayout>
      <div className="mx-auto flex min-h-[calc(100vh-100px)] max-w-[1600px] flex-col px-4 pb-28 pt-8 sm:px-6 sm:pt-10 lg:px-12 lg:pb-10 xl:px-16">
        <section className="mb-8">
          <div className="flex items-center gap-3">
            <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-[#172d4d] text-white shadow-lg shadow-[#172d4d]/15">
              <Sparkles size={23} strokeWidth={1.7} />
            </div>

            <div>
              <h2 className="text-3xl font-semibold tracking-tight text-[#101e33]">
                Assistant IA
              </h2>
              <p className="mt-1 text-sm text-[#697586]">
                Votre assistant intelligent de gestion.
              </p>
            </div>
          </div>
        </section>

        <section className="flex flex-1 flex-col overflow-hidden rounded-3xl border border-[#e2e7ef] bg-white shadow-sm">
          <div className="flex items-center justify-between border-b border-[#edf0f4] px-5 py-4 sm:px-7">
            <div className="flex items-center gap-3">
              <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#f0f4f9] text-[#29466b]">
                <Bot size={21} />
              </div>

              <div>
                <p className="text-sm font-semibold text-[#172d4d]">
                  Domestate
                </p>
                <p className="mt-0.5 text-xs text-[#8993a2]">
                  Votre espace de conversation
                </p>
              </div>
            </div>

            <button
              onClick={() => setMessages([])}
              className="flex items-center gap-2 rounded-xl border border-[#e2e7ef] px-3 py-2 text-xs font-medium text-[#697586] transition hover:bg-[#f5f7fa]"
            >
              <Plus size={15} />
              Nouvelle conversation
            </button>
          </div>

          <div className="flex flex-1 flex-col justify-center px-5 py-10 sm:px-10">
            {messages.length === 0 ? (
              <div className="mx-auto w-full max-w-2xl text-center">
                <div className="mx-auto mb-6 flex h-16 w-16 items-center justify-center rounded-3xl bg-gradient-to-br from-[#172d4d] to-[#5279a8] text-white shadow-xl shadow-[#172d4d]/15">
                  <Sparkles size={30} strokeWidth={1.5} />
                </div>

                <h3 className="text-2xl font-semibold tracking-tight text-[#172d4d] sm:text-3xl">
                  Comment puis-je vous aider ?
                </h3>

                <p className="mx-auto mt-3 max-w-lg text-sm leading-7 text-[#8993a2]">
                  Retrouvez prochainement un assistant capable de vous
                  accompagner dans la gestion quotidienne de vos établissements.
                </p>

                <div className="mt-10 grid gap-3 text-left sm:grid-cols-2">
                  {suggestions.map((suggestion) => (
                    <button
                      key={suggestion}
                      onClick={() => setMessage(suggestion)}
                      className="group flex items-center justify-between gap-3 rounded-2xl border border-[#e2e7ef] bg-[#fafbfc] p-4 text-sm text-[#39465a] transition-all duration-200 hover:-translate-y-0.5 hover:border-[#aabbd0] hover:bg-white hover:shadow-md"
                    >
                      <span>{suggestion}</span>
                      <ArrowUpRight
                        size={16}
                        className="shrink-0 text-[#9aa6b5] transition group-hover:text-[#29466b]"
                      />
                    </button>
                  ))}
                </div>
              </div>
            ) : (
              <div className="mx-auto flex w-full max-w-3xl flex-col gap-6">
                {messages.map((item) => (
                  <div
                    key={item.id}
                    className={`flex gap-3 ${
                      item.role === "user" ? "flex-row-reverse" : ""
                    }`}
                  >
                    <div
                      className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${
                        item.role === "assistant"
                          ? "bg-[#172d4d] text-white"
                          : "bg-[#edf1f6] text-[#29466b]"
                      }`}
                    >
                      {item.role === "assistant" ? (
                        <Bot size={18} />
                      ) : (
                        <User size={18} />
                      )}
                    </div>

                    <div className="flex max-w-[85%] flex-col gap-3">
                      <div
                        className={`rounded-2xl px-4 py-3 text-sm leading-7 ${
                          item.role === "assistant"
                            ? "border border-[#e2e7ef] bg-[#fafbfc] text-[#39465a]"
                            : "bg-[#172d4d] text-white"
                        }`}
                      >
                        {item.content}
                      </div>

                      {item.action && (
                        <div className="overflow-hidden rounded-2xl border border-[#dce4ee] bg-white shadow-sm">
                          <div className="flex items-center gap-3 border-b border-[#edf0f4] bg-[#f7f9fc] px-4 py-3">
                            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#e8eef6] text-[#29466b]">
                              <ClipboardList size={18} />
                            </div>
                            <div>
                              <p className="text-sm font-semibold text-[#172d4d]">
                                Proposition de tâche
                              </p>
                              <p className="text-xs text-[#8993a2]">
                                Vérifiez les informations avant validation.
                              </p>
                            </div>
                          </div>

                          <div className="space-y-4 p-4">
                            <div>
                              <p className="text-xs font-medium uppercase tracking-wide text-[#8993a2]">
                                Intitulé
                              </p>
                              <p className="mt-1 text-sm font-semibold text-[#172d4d]">
                                {item.action.title}
                              </p>
                            </div>

                            {item.action.description && (
                              <div>
                                <p className="text-xs font-medium uppercase tracking-wide text-[#8993a2]">
                                  Description
                                </p>
                                <p className="mt-1 text-sm leading-6 text-[#536174]">
                                  {item.action.description}
                                </p>
                              </div>
                            )}

                            <div className="grid grid-cols-2 gap-3">
                              <div className="rounded-xl bg-[#f7f9fc] p-3">
                                <p className="text-xs text-[#8993a2]">
                                  Catégorie
                                </p>
                                <p className="mt-1 text-sm font-medium text-[#29466b]">
                                  {categoryLabels[item.action.category]}
                                </p>
                              </div>

                              <div className="rounded-xl bg-[#f7f9fc] p-3">
                                <p className="text-xs text-[#8993a2]">
                                  Priorité
                                </p>
                                <p className="mt-1 text-sm font-medium text-[#29466b]">
                                  {priorityLabels[item.action.priority]}
                                </p>
                              </div>
                            </div>

                            {item.action.due_at && (
                              <div>
                                <p className="text-xs font-medium uppercase tracking-wide text-[#8993a2]">
                                  Échéance
                                </p>
                                <p className="mt-1 text-sm text-[#39465a]">
                                  {new Date(item.action.due_at).toLocaleString(
                                    "fr-FR",
                                    {
                                      dateStyle: "long",
                                      timeStyle: "short",
                                    }
                                  )}
                                </p>
                              </div>
                            )}

                            {item.actionStatus === "confirmed" ? (
  <div className="flex items-center gap-2 rounded-xl bg-[#edf3f9] px-3 py-3 text-sm font-medium text-[#29466b]">
    <Check size={17} />
    Tâche créée avec succès dans Domestate !
  </div>
                            ) : item.actionStatus === "cancelled" ? (
                              <div className="flex items-center gap-2 rounded-xl bg-[#f5f6f8] px-3 py-3 text-sm font-medium text-[#697586]">
                                <X size={17} />
                                Proposition annulée.
                              </div>
                            ) : (
                              <div className="flex flex-col gap-2 pt-1 sm:flex-row">
                                <button
                                  type="button"
                                  disabled={processingActionId !== null}
                                  onClick={() =>
                                    handleActionDecision(item.id, "confirmed")
                                  }
                                  className="flex flex-1 items-center justify-center gap-2 rounded-xl bg-[#172d4d] px-4 py-3 text-sm font-medium text-white transition hover:bg-[#29466b] disabled:cursor-not-allowed disabled:opacity-50"
                                >
                                  <Check size={16} />
                                  {processingActionId === item.id
  ? "Création en cours..."
  : item.actionStatus === "error"
    ? "Réessayer"
    : "Confirmer"}
                                </button>

                                <button
  type="button"
  disabled={processingActionId !== null}
  onClick={() =>
    handleActionDecision(item.id, "cancelled")
  }
  className="flex flex-1 items-center justify-center gap-2 rounded-xl border border-[#dce2ea] px-4 py-3 text-sm font-medium text-[#697586] transition hover:bg-[#f5f7fa] disabled:cursor-not-allowed disabled:opacity-50"
>
  <X size={16} />
  Annuler
</button>
                              </div>
                            )}
                          </div>
                        </div>
                                            )}

                      {item.operationalAlerts?.map((alert, index) => (
                        <div
                          key={`${alert.unit}-${alert.arrivalDate}-${index}`}
                          className="mt-3 overflow-hidden rounded-2xl border border-[#dce4ee] bg-white shadow-sm"
                        >
                          <div className="flex items-center gap-3 border-b border-[#edf0f4] bg-[#f7f9fc] px-4 py-3">
                            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#e8eef6] text-[#29466b]">
                              <ClipboardList size={18} />
                            </div>
                            <div>
                              <p className="text-sm font-semibold text-[#172d4d]">
                                {alert.status === "needs_attention"
                                  ? "Préparation à vérifier"
                                  : "Arrivée à venir"}
                              </p>
                              <p className="text-xs text-[#8993a2]">
                                {alert.property} · {alert.unit}
                              </p>
                            </div>
                          </div>

                          <div className="space-y-3 p-4">
                            <p className="text-sm text-[#536174]">
                              Arrivée prévue le{" "}
                              <span className="font-semibold text-[#172d4d]">
                                {new Date(
                                  `${alert.arrivalDate}T12:00:00`
                                ).toLocaleDateString("fr-FR", {
                                  day: "numeric",
                                  month: "long",
                                  year: "numeric",
                                })}
                              </span>
                            </p>

                            {alert.status === "needs_attention" ? (
                              <div>
                                <p className="mb-2 text-sm font-medium text-[#29466b]">
                                  Tâches encore ouvertes :
                                </p>
                                <div className="space-y-2">
                                  {alert.tasks.map((task, taskIndex) => (
                                    <div
                                      key={`${task.title}-${taskIndex}`}
                                      className="rounded-xl bg-[#f7f9fc] p-3"
                                    >
                                      <p className="text-sm font-medium text-[#172d4d]">
                                        {task.title}
                                      </p>
                                      <p className="mt-1 text-xs text-[#8993a2]">
                                        {task.status === "pending"
                                          ? "En attente"
                                          : "En cours"}
                                      </p>
                                    </div>
                                  ))}
                                </div>
                              </div>
                            ) : (
                              <p className="rounded-xl bg-[#f7f9fc] p-3 text-sm text-[#536174]">
                                Aucune tâche de nettoyage ou de préparation en
                                attente ou en cours.
                              </p>
                            )}
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                ))}
                                    
              </div>
            )}
          </div>

          <div className="border-t border-[#edf0f4] bg-[#fcfcfd] p-4 sm:p-6">
            <form
              onSubmit={handleSubmit}
              className="mx-auto flex max-w-3xl items-center gap-3 rounded-2xl border border-[#dce2ea] bg-white p-2 shadow-sm transition focus-within:border-[#7892b2] focus-within:shadow-md"
            >
              <input
                type="text"
                value={message}
                onChange={(event) => setMessage(event.target.value)}
                placeholder="Écrivez votre message..."
                className="min-w-0 flex-1 bg-transparent px-3 py-3 text-sm text-[#252a32] outline-none placeholder:text-[#a0a9b5]"
              />

              <button
                type="submit"
                disabled={!message.trim()}
                className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[#172d4d] text-white transition hover:bg-[#29466b] disabled:cursor-not-allowed disabled:opacity-40"
                aria-label="Envoyer le message"
              >
                <Send size={18} />
              </button>
            </form>

            <p className="mt-3 text-center text-[11px] text-[#a0a9b5]">
              Assistant opérationnel Domestate.
            </p>
          </div>
        </section>
      </div>
    </AppLayout>
  );
}
