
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

type AssistantResponse = {
  reply: string;
  action: TaskAction | null;
  operationalAlerts: OperationalAlert[];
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
  .select("id, title, status, priority, category, due_at, property_id, unit_id")
  .order("due_at");

if (tasksError) {
  throw tasksError;
}

// Préparer le contexte des tâches
const currentDateTime = new Date().toISOString();

const priorityLabels: Record<string, string> = {
  low: "Basse",
  normal: "Normale",
  high: "Haute",
  critical: "Critique",
};

const categoryLabels: Record<string, string> = {
  cleaning: "Nettoyage",
  maintenance: "Maintenance",
  preparation: "Préparation",
  supplies: "Fournitures",
  other: "Autre",
};

const unitById = new Map(
  (units || []).map((unit) => [unit.id, unit])
);

const propertyById = new Map(
  (properties || []).map((property) => [property.id, property])
);

// Éliminer uniquement les doublons ayant exactement
// le même titre, statut, établissement, logement et horaire.
const uniqueTasks = Array.from(
  new Map(
    (tasks || []).map((task) => {
      const key = JSON.stringify([
        task.title.trim().toLowerCase(),
        task.status,
        task.property_id || "",
        task.unit_id || "",
        task.due_at || "",
      ]);

      return [key, task] as const;
    })
  ).values()
);
const formatScheduledTime = (
  date: string | null,
  timezone: string
) => {
  if (!date) return "non renseignée";

  const parsedDate = new Date(date);

  if (Number.isNaN(parsedDate.getTime())) {
    return "date invalide";
  }

  return new Intl.DateTimeFormat("fr-FR", {
    timeZone: timezone,
    day: "numeric",
    month: "long",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }).format(parsedDate).replace(" à ", " à ");
};
const taskContext = uniqueTasks.length
  ? uniqueTasks
      .map((task) => {
        const unit = task.unit_id
          ? unitById.get(task.unit_id)
          : null;

        const property = task.property_id
          ? propertyById.get(task.property_id)
          : null;

        const statusLabels: Record<string, string> = {
          pending: "En attente",
          in_progress: "En cours",
          completed: "Terminée",
        };

        return `- Tâche : ${task.title}
  | Statut : ${statusLabels[task.status] || task.status}
  | Priorité : ${priorityLabels[task.priority] || task.priority}
  | Catégorie : ${categoryLabels[task.category] || task.category || "Non renseignée"}
  | Heure prévue d'exécution : ${formatScheduledTime(
    task.due_at,
    property?.timezone || "Europe/Paris"
  )}
  | Logement : ${unit?.name || "non renseigné"}
  | Établissement : ${property?.name || "non renseigné"}`;
      })
      .join("\n")
  : "Aucune tâche enregistrée pour le moment.";


 // Préparer le contexte des réservations
const getLocalDate = (date: Date, timezone: string) => {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: timezone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(date);

  const year = parts.find((part) => part.type === "year")?.value;
  const month = parts.find((part) => part.type === "month")?.value;
  const day = parts.find((part) => part.type === "day")?.value;

  return `${year}-${month}-${day}`;
};

const reservationContext = reservations?.length
  ? reservations
      .map((reservation) => {
        const unit = units?.find(
          (item) => item.id === reservation.unit_id
        );

        const property = properties?.find(
          (item) => item.id === unit?.property_id
        );

        const timezone = property?.timezone || "Europe/Paris";
        const today = getLocalDate(
          new Date(currentDateTime),
          timezone
        );

        let periodStatus = "Statut de période indéterminé";

        if (reservation.status === "cancelled") {
          periodStatus = "ANNULÉE - ne pas considérer comme un séjour actif";
        } else if (reservation.check_out < today) {
          periodStatus = "SÉJOUR PASSÉ";
        } else if (reservation.check_in > today) {
          periodStatus = "ARRIVÉE À VENIR";
        } else {
          periodStatus =
            reservation.check_out === today
              ? "SÉJOUR EN COURS - départ prévu aujourd'hui"
              : "SÉJOUR EN COURS";
        }

        return `- Arrivée : ${reservation.check_in}
  | Départ : ${reservation.check_out}
  | Logement : ${unit?.name || "inconnu"}
  | Établissement : ${property?.name || "inconnu"}
  | Fuseau horaire : ${timezone}
  | Statut réservation : ${reservation.status}
  | Situation temporelle : ${periodStatus}`;
      })
      .join("\n")
  : "Aucune réservation enregistrée pour le moment.";
// 5.1 Détecter les arrivées imminentes et les tâches à vérifier

const arrivalPreparationAlerts = (reservations || [])
  .filter((reservation) => {
    if (reservation.status === "cancelled") return false;

    const unit = units?.find(
      (item) => item.id === reservation.unit_id
    );

    const property = properties?.find(
      (item) => item.id === unit?.property_id
    );

    const timezone = property?.timezone || "Europe/Paris";
    const today = getLocalDate(new Date(currentDateTime), timezone);

    const todayDate = new Date(`${today}T12:00:00`);
    const arrivalDate = new Date(`${reservation.check_in}T12:00:00`);

    const daysUntilArrival = Math.round(
      (arrivalDate.getTime() - todayDate.getTime()) /
        (1000 * 60 * 60 * 24)
    );

    return daysUntilArrival >= 0 && daysUntilArrival <= 2;
  })
  .map((reservation) => {
    const unit = units?.find(
      (item) => item.id === reservation.unit_id
    );

    const property = properties?.find(
      (item) => item.id === unit?.property_id
    );

    const openPreparationTasks = (tasks || []).filter(
      (task) =>
        task.unit_id === unit?.id &&
        ["pending", "in_progress"].includes(task.status) &&
        ["cleaning", "preparation"].includes(task.category)
    );

    return {
      property: property?.name || "Établissement inconnu",
      unit: unit?.name || "Logement inconnu",
      arrivalDate: reservation.check_in,
      status:
        openPreparationTasks.length > 0
          ? "needs_attention"
          : "no_open_tasks",
      tasks: openPreparationTasks.map((task) => ({
        title: task.title,
        status: task.status,
      })),
    };
  });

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
  
const arrivalPreparationContext = arrivalPreparationAlerts.length
  ? arrivalPreparationAlerts
      .map((alert) => {
        if (alert.status === "no_open_tasks") {
          return `ARRIVÉE SANS TÂCHE OUVERTE
Établissement : ${alert.property}
Logement : ${alert.unit}
Date d'arrivée : ${alert.arrivalDate}
Aucune tâche de nettoyage ou de préparation n'est actuellement en attente ou en cours.`;
        }

        const taskList = alert.tasks
          .map(
            (task) =>
              `- ${task.title} (${
                task.status === "pending" ? "En attente" : "En cours"
              })`
          )
          .join("\n");

        return `ARRIVÉE NÉCESSITANT UNE VÉRIFICATION
Établissement : ${alert.property}
Logement : ${alert.unit}
Date d'arrivée : ${alert.arrivalDate}
Tâches de préparation encore ouvertes :
${taskList}`;
      })
      .join("\n\n")
  : "Aucune arrivée imminente détectée.";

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
Contexte des arrivées imminentes et des tâches à vérifier :

${arrivalPreparationContext}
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
- Lorsque tu présentes un récapitulatif de tâches, organise toujours les résultats en trois catégories :
  1. À FAIRE : tâches en attente.
  2. EN COURS : tâches dont le traitement a commencé.
  3. TERMINÉES : tâches achevées.
- Affiche les catégories dans cet ordre.
- Ne mélange jamais les tâches de statuts différents.
- Pour les tâches À FAIRE et EN COURS, indique le titre, la priorité et l'heure prévue d'exécution.
- Pour les tâches TERMINÉES, affiche uniquement le titre.
- N'affiche pas l'heure prévue d'exécution des tâches terminées.
- Ne présente jamais une tâche terminée comme une intervention à effectuer.
- Si une catégorie ne contient aucune tâche, indique-le clairement.
- Mets particulièrement en évidence les tâches à faire et celles en cours.
- Ne présente pas les tâches terminées comme nécessitant une intervention.
- Privilégie les titres courts, les listes aérées et les informations faciles à parcourir.
- Lorsqu'un utilisateur demande explicitement une information précise (catégorie, statut, priorité, logement ou établissement), affiche cette information pour toutes les tâches concernées, y compris les tâches terminées.
- Les demandes explicites de l'utilisateur sont prioritaires sur les règles habituelles d'allègement de présentation.
- N'omets jamais une information explicitement demandée.
- Si une information n'est pas renseignée dans les données, indique "Non renseignée" au lieu de la deviner.

RÈGLES D'ANALYSE :
- low = priorité basse.
- normal = priorité normale.
- high = priorité haute.
- critical = priorité critique.
- Une tâche terminée ne doit jamais être considérée comme urgente.
- due_at représente l'heure prévue d'exécution d'une tâche, et non une date limite.
- Une heure prévue passée ne signifie pas que la tâche est en retard.
- Ne déduis jamais qu'une tâche a été oubliée ou non réalisée à partir de son heure prévue.
- Utilise les heures prévues pour organiser les interventions.
- Une tâche terminée ne nécessite aucune intervention.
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
- La situation temporelle de chaque réservation est calculée par le système.
- Fais confiance à la situation temporelle fournie dans les données.
- Ne présente jamais un séjour passé comme une réservation à venir.
- Un séjour en cours n'est pas une arrivée future.
- Une réservation annulée ne doit jamais être considérée comme un séjour actif.
- Le jour du départ, le séjour reste opérationnellement en cours jusqu'au départ.
- Identifie les doublons potentiels en comparant le titre, l'établissement, le logement, le statut et l'heure prévue.
- Un titre identique ne suffit jamais à prouver qu'il s'agit d'un doublon.
- Si deux tâches ont le même titre mais des heures prévues différentes ou manquantes, signale-les comme doublons potentiels à vérifier.
- Si deux tâches ont des statuts différents, ne les considère pas automatiquement comme des doublons.
- N'utilise l'expression "doublon certain" que si toutes les informations permettant d'identifier la même intervention correspondent exactement.
- En cas de doute, explique pourquoi les tâches semblent similaires sans affirmer qu'elles sont identiques.
- Ne supprime et ne modifie jamais une tâche sans confirmation explicite de l'utilisateur.
- Analyse les réservations à venir en les rapprochant des tâches associées au même logement.
- Lorsqu'une arrivée approche, vérifie si des tâches de préparation sont encore en attente ou en cours dans le logement concerné.
- Si des tâches de préparation restent à effectuer avant une arrivée, attire l'attention du responsable.
- Indique clairement le logement concerné, la date d'arrivée et les tâches qui nécessitent une vérification.
- Ne considère jamais automatiquement une tâche comme oubliée ou non réalisée simplement parce qu'elle est encore en attente.
- Ne signale pas comme problème une tâche terminée.
- Ne crée, ne modifie et ne supprime aucune tâche sans instruction ou confirmation appropriée.
- Distingue toujours les faits constatés des risques potentiels et des recommandations.
- Ne formule une alerte que si les informations disponibles la justifient.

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

return NextResponse.json({
  ...assistantResult,
  operationalAlerts: arrivalPreparationAlerts,
});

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