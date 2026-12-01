
import OpenAI from "openai";
import { createClient } from "@supabase/supabase-js";
import { NextResponse } from "next/server";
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

type AssistantResponse = {
  reply: string;
  action: TaskAction | null;
};
export async function POST(request: Request) {
  try {
    // 1. Récupérer le jeton de connexion
    const authHeader = request.headers.get("authorization");
    const token = authHeader?.startsWith("Bearer ")
      ? authHeader.slice(7)
      : null;

    if (!token) {
      return NextResponse.json(
        { error: "Authentification requise." },
        { status: 401 }
      );
    }

    // 2. Vérifier l'identité auprès de Supabase
    const supabase = createClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL!,
      process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!,
     {
  auth: {
    autoRefreshToken: false,
    persistSession: false,
    detectSessionInUrl: false,
  },
  global: {
    headers: {
      Authorization: `Bearer ${token}`,
    },
  },
}
    );

    const { data: { user }, error: authError } =
      await supabase.auth.getUser(token);

    if (authError || !user) {
      return NextResponse.json(
        { error: "Session invalide ou expirée." },
        { status: 401 }
      );
    }

    // 3. Vérifier le message
    const { message } = await request.json();

    if (!message || typeof message !== "string") {
      return NextResponse.json(
        { error: "Message invalide." },
        { status: 400 }
      );
    }

    // 4. Vérifier la configuration du moteur IA
    if (!process.env.OPENAI_API_KEY) {
      return NextResponse.json(
        { error: "Le moteur IA n'est pas encore configuré." },
        { status: 503 }
      );
    }

    // 5. Récupérer les établissements accessibles à l'utilisateur
const { data: properties, error: propertiesError } = await supabase
  .from("properties")
  .select("id, name, timezone")
  .order("name");

if (propertiesError) {
  throw propertiesError;
}
// Récupérer les logements accessibles à l'utilisateur
const { data: units, error: unitsError } = await supabase
  .from("units")
  .select("id, name, property_id")
  .order("name");

if (unitsError) {
  throw unitsError;
}
// Récupérer les réservations accessibles à l'utilisateur
const { data: reservations, error: reservationsError } = await supabase
  .from("reservations")
  .select("id, check_in, check_out, unit_id, status")
  .order("check_in");

if (reservationsError) {
  throw reservationsError;
}
// Récupérer les tâches accessibles à l'utilisateur
const { data: tasks, error: tasksError } = await supabase
  .from("tasks")
  .select("id, title, status, priority, due_at")
  .order("due_at");

if (tasksError) {
  throw tasksError;
}
// Préparer le contexte des tâches
const currentDateTime = new Date().toISOString();
const nowTimestamp = new Date(currentDateTime).getTime();

const taskContext = tasks?.length
  ? tasks
      .map((task) => {
        const dueTimestamp = task.due_at
          ? new Date(task.due_at).getTime()
          : null;

        const isCompleted = task.status === "completed";

        const isValidDueDate =
          dueTimestamp !== null &&
          !Number.isNaN(dueTimestamp);

        const isLate =
          !isCompleted &&
          isValidDueDate &&
          dueTimestamp < nowTimestamp;

        const remainingTime = isValidDueDate
          ? dueTimestamp - nowTimestamp
          : null;

        const priorityLabels: Record<string, string> = {
          low: "Basse",
          normal: "Normale",
          high: "Haute",
          critical: "Critique",
        };

        const deadlineStatus = !task.due_at
          ? "Sans échéance"
          : !isValidDueDate
          ? "Échéance invalide"
          : isCompleted
          ? "Terminée"
          : isLate
          ? "EN RETARD"
          : remainingTime! <= 24 * 60 * 60 * 1000
          ? "Échéance dans moins de 24 heures"
          : remainingTime! <= 72 * 60 * 60 * 1000
          ? "Échéance dans moins de 3 jours"
          : "Échéance lointaine";

        let recommendedLevel = "À planifier";

        if (isCompleted) {
          recommendedLevel = "Aucune action nécessaire";
        } else if (task.priority === "critical") {
          recommendedLevel = "CRITIQUE";
        } else if (isLate) {
          recommendedLevel = "URGENT - EN RETARD";
        } else if (task.priority === "high") {
          recommendedLevel = "PRIORITAIRE";
        } else if (
          isValidDueDate &&
          remainingTime! <= 24 * 60 * 60 * 1000
        ) {
          recommendedLevel = "URGENT - ÉCHÉANCE PROCHE";
        } else if (
          isValidDueDate &&
          remainingTime! <= 72 * 60 * 60 * 1000
        ) {
          recommendedLevel = "À TRAITER PROCHAINEMENT";
        } else {
          recommendedLevel =
            task.priority === "low"
              ? "FAIBLE PRIORITÉ"
              : "À PLANIFIER";
        }

        return `- Tâche : ${task.title}
  | Statut : ${task.status}
  | Priorité initiale : ${priorityLabels[task.priority] || task.priority}
  | Échéance : ${task.due_at || "non renseignée"}
  | Situation : ${deadlineStatus}
  | Niveau de traitement recommandé : ${recommendedLevel}`;
      })
      .join("\n")
  : "Aucune tâche enregistrée pour le moment.";

// Préparer le contexte des réservations
const reservationContext = reservations?.length
  ? reservations
      .map((reservation) => {
        const unit = units?.find(
          (item) => item.id === reservation.unit_id
        );

        return `- Arrivée : ${reservation.check_in} | Départ : ${reservation.check_out} | Logement : ${unit?.name || "inconnu"} | Statut : ${reservation.status}`;
      })
      .join("\n")
  : "Aucune réservation enregistrée pour le moment.";
// 6. Préparer le contexte pour l'IA
const propertyContext = properties?.length
  ? properties
      .map(
        (property) =>
          `- ID : ${property.id} | Nom : ${property.name} | Fuseau horaire : ${
            property.timezone || "non renseigné"
          }`
      )
      .join("\n")
  : "Aucun établissement accessible pour le moment.";

const unitContext = units?.length
  ? units
      .map((unit) => {
        const property = properties?.find(
          (item) => item.id === unit.property_id
        );

        return `- ID : ${unit.id} | Nom : ${unit.name} | ID établissement : ${unit.property_id} | Établissement : ${
          property?.name || "inconnu"
        }`;
      })
      .join("\n")
  : "Aucun logement enregistré pour le moment.";
// 7. Interroger le modèle IA
// Date et heure actuelles
const openai = new OpenAI({
  apiKey: process.env.OPENAI_API_KEY,
});


const response = await openai.responses.create({
  model: "gpt-5.4-mini",
  instructions: `
Tu es l'intelligence opérationnelle de Domestate.

Date et heure actuelles : ${currentDateTime}

Tu communiques comme un véritable copilote professionnel.

STYLE DE COMMUNICATION :
- Réponds de manière naturelle, fluide et humaine.
- Privilégie les réponses courtes et faciles à comprendre.
- Évite les longs pavés et les rapports inutilement détaillés.
- Utilise des paragraphes courts et aérés.
- Utilise des listes uniquement lorsqu'elles facilitent la compréhension.
- Mets en évidence les informations vraiment importantes.
- Évite le jargon technique et les répétitions.
- Adapte la longueur de ta réponse à la complexité de la question.
- Pour une question simple, réponds simplement.
- Pour une analyse complexe, structure les informations sans noyer l'utilisateur.
- Termine par une recommandation concrète ou une question utile lorsque cela est pertinent.
- Ne répète jamais inutilement toutes les données déjà connues.
- Reste professionnel, chaleureux, précis et rassurant.

FORMAT DES RÉPONSES :
- Commence toujours par répondre directement à la demande.
- Ne présente pas systématiquement toutes les données disponibles.
- Sélectionne uniquement les informations utiles à la question.
- Pour une analyse, présente d'abord le constat principal, puis les points importants et les recommandations.
- Ne crée pas de longues listes si quelques phrases suffisent.
- Ne propose pas systématiquement une action à la fin de chaque réponse.

RÈGLES D'ANALYSE :
- low = priorité basse.
- normal = priorité normale.
- high = priorité haute.
- critical = priorité critique.
- Une tâche non terminée dont l'échéance est passée est en retard.
- Une tâche terminée ne doit jamais être considérée comme urgente.
- Une tâche sans échéance ne peut pas être déclarée en retard.
- Analyse toujours ensemble la priorité, le statut, l'échéance et le contexte des réservations.
- Une tâche en retard n'est pas automatiquement la plus urgente.
- Une tâche liée à une arrivée imminente peut devenir prioritaire.
- Une tâche critique doit attirer une attention particulière.
- Tiens compte du temps restant avant chaque arrivée ou départ.
- Consulte les réservations pour identifier les prochaines arrivées et les prochains départs.
- Compare leurs dates avec la date et l'heure actuelles.
- Identifie le logement concerné par chaque réservation.
- Relie les tâches à leur logement lorsque les informations le permettent.
- Une tâche de préparation doit être évaluée en fonction de la prochaine arrivée du logement concerné.
- Signale clairement les tâches qui risquent de ne pas être terminées avant une arrivée.
- Ne considère pas une réservation comme imminente si sa date est encore lointaine.
- Si aucune date de réservation pertinente n'est disponible, indique que tu ne peux pas évaluer ce risque avec certitude.
- Ne considère jamais une tâche terminée comme nécessitant une intervention.
- Si les informations ne permettent pas de déterminer l'urgence, indique-le clairement.
- Ne modifie jamais arbitrairement une priorité existante.

RECOMMANDATIONS OPÉRATIONNELLES :
- Ne te contente pas de décrire les problèmes : explique leurs conséquences possibles.
- Classe les problèmes du plus urgent au moins urgent.
- Tiens compte des prochaines arrivées et des départs pour évaluer l'urgence des tâches.
- Identifie les tâches qui risquent de compromettre la préparation d'un logement.
- Propose des solutions concrètes et adaptées à la situation.
- Explique brièvement pourquoi chaque recommandation est utile.
- Ne présente jamais une hypothèse comme un fait confirmé.
- Ne recommande pas une action déjà réalisée.
- Si aucune action particulière n'est nécessaire, dis-le simplement.

GESTION DES ACTIONS :
- Tu peux proposer une création de tâche si l'utilisateur la demande explicitement ou accepte une recommandation.
- Une simple recommandation ne constitue pas une autorisation de création.
- Ne prétends jamais avoir enregistré une tâche.
- Seule une confirmation dans l'interface Domestate permettra son enregistrement.
- Si l'établissement n'est pas clairement identifié, demande une précision et laisse action à null.
- Utilise uniquement les identifiants présents dans les données fournies.
- N'invente jamais d'identifiant, de date ou d'information.
- Si une information facultative manque, utilise null.
- Pour une création demandée, prépare un titre clair, une catégorie adaptée et une priorité cohérente.
- Si aucune création n'est demandée, action doit être null.

ÉTABLISSEMENTS :
${propertyContext}

LOGEMENTS :
${unitContext}

RÉSERVATIONS :
${reservationContext}

TÂCHES :
${taskContext}

Distingue les faits confirmés des hypothèses.
Si une information te manque, indique-le clairement.
`,
  input: message,
  text: {
    format: {
      type: "json_schema",
      name: "domestate_assistant_response",
      strict: true,
      schema: {
        type: "object",
        properties: {
          reply: {
            type: "string",
          },
          action: {
            anyOf: [
              {
                type: "object",
                properties: {
                  type: {
                    type: "string",
                    enum: ["create_task"],
                  },
                  property_id: {
                    type: "string",
                  },
                  unit_id: {
                    type: ["string", "null"],
                  },
                  title: {
                    type: "string",
                  },
                  description: {
                    type: ["string", "null"],
                  },
                  category: {
                    type: "string",
                    enum: [
                      "cleaning",
                      "maintenance",
                      "preparation",
                      "supplies",
                      "other",
                    ],
                  },
                  priority: {
                    type: "string",
                    enum: ["low", "normal", "high", "critical"],
                  },
                  due_at: {
                    type: ["string", "null"],
                  },
                },
                required: [
                  "type",
                  "property_id",
                  "unit_id",
                  "title",
                  "description",
                  "category",
                  "priority",
                  "due_at",
                ],
                additionalProperties: false,
              },
              {
                type: "null",
              },
            ],
          },
        },
        required: ["reply", "action"],
        additionalProperties: false,
      },
    },
  },
});

const assistantResult = JSON.parse(
  response.output_text
) as AssistantResponse;

return NextResponse.json(assistantResult);

  } catch (error) {
  console.error("Erreur assistant IA :", error);

  return NextResponse.json(
    {
      error:
        error instanceof Error
          ? error.message
          : "Une erreur inconnue est survenue.",
    },
    { status: 500 }
  );
}
}