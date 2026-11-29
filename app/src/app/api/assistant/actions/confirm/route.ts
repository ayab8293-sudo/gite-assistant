
import { createClient } from "@supabase/supabase-js";
import { NextResponse } from "next/server";

const allowedCategories = [
  "cleaning",
  "maintenance",
  "preparation",
  "supplies",
  "other",
] as const;

const allowedPriorities = [
  "low",
  "normal",
  "high",
  "critical",
] as const;

type ConfirmTaskRequest = {
  action?: {
    type?: string;
    property_id?: string;
    unit_id?: string | null;
    title?: string;
    description?: string | null;
    category?: string;
    priority?: string;
    due_at?: string | null;
  };
};

export async function POST(request: Request) {
  try {
    // 1. Vérifier la session de l'utilisateur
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

    // 2. Créer un client Supabase lié à l'utilisateur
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

    const {
      data: { user },
      error: authError,
    } = await supabase.auth.getUser(token);

    if (authError || !user) {
      return NextResponse.json(
        { error: "Session invalide ou expirée." },
        { status: 401 }
      );
    }

    // 3. Lire et valider la proposition
    const body = (await request.json()) as ConfirmTaskRequest;
    const action = body.action;

    if (!action || action.type !== "create_task") {
      return NextResponse.json(
        { error: "Action invalide." },
        { status: 400 }
      );
    }

    const {
      property_id,
      unit_id,
      title,
      description,
      category,
      priority,
      due_at,
    } = action;

    if (
      typeof property_id !== "string" ||
      !property_id.trim() ||
      typeof title !== "string" ||
      !title.trim() ||
      title.length > 200 ||
      (description !== null &&
        description !== undefined &&
        (typeof description !== "string" || description.length > 2000)) ||
      !(allowedCategories as readonly string[]).includes(category || "") ||
      !(allowedPriorities as readonly string[]).includes(priority || "") ||
      (unit_id !== null &&
        unit_id !== undefined &&
        typeof unit_id !== "string") ||
      (due_at !== null &&
        due_at !== undefined &&
        (typeof due_at !== "string" ||
          Number.isNaN(Date.parse(due_at))))
    ) {
      return NextResponse.json(
        { error: "Les informations de la tâche sont invalides." },
        { status: 400 }
      );
    }

    // 4. Vérifier que l'utilisateur a accès à l'établissement
    const { data: property, error: propertyError } = await supabase
      .from("properties")
      .select("id")
      .eq("id", property_id)
      .maybeSingle();

    if (propertyError || !property) {
      return NextResponse.json(
        { error: "Établissement introuvable ou accès refusé." },
        { status: 403 }
      );
    }

    // 5. Vérifier que le logement appartient à cet établissement
    if (unit_id) {
      const { data: unit, error: unitError } = await supabase
        .from("units")
        .select("id")
        .eq("id", unit_id)
        .eq("property_id", property_id)
        .maybeSingle();

      if (unitError || !unit) {
        return NextResponse.json(
          { error: "Logement invalide ou non associé à cet établissement." },
          { status: 400 }
        );
      }
    }

    // 6. Créer la tâche avec l'identité authentifiée
    const { data: task, error: insertError } = await supabase
      .from("tasks")
      .insert({
        property_id,
        unit_id: unit_id || null,
        reservation_id: null,
        title: title.trim(),
        description: description?.trim() || null,
        category,
        status: "pending",
        priority,
        due_at: due_at || null,
        created_by: user.id,
      })
      .select(
        "id, property_id, unit_id, title, description, category, status, priority, due_at, created_by, created_at"
      )
      .single();

    if (insertError) {
      console.error("Erreur création tâche :", insertError);

      return NextResponse.json(
        { error: "Impossible de créer la tâche." },
        { status: 400 }
      );
    }

    return NextResponse.json({
      success: true,
      task,
      message: "La tâche a bien été créée.",
    });
  } catch (error) {
    console.error("Erreur confirmation action :", error);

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
