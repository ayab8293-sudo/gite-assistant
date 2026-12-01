
"use client";

import { useEffect, useState } from "react";
import { supabase } from "../lib/supabase";

type Reservation = {
  id: string;
  property_id: string;
  unit_id: string;
  reference: string | null;
  guest_label: string;
  check_in: string;
  check_out: string;
  status: string;
  note: string | null;
  total_amount: number | null;
  paid_amount: number | null;
};

type Property = {
  id: string;
  name: string;
  timezone: string | null;
};

type Unit = {
  id: string;
  name: string;
};

type Category = "upcoming" | "current" | "history" | "cancelled";

export default function ReservationList() {
  const [reservations, setReservations] = useState<Reservation[]>([]);
  const [properties, setProperties] = useState<Property[]>([]);
  const [units, setUnits] = useState<Unit[]>([]);
  const [loading, setLoading] = useState(true);
  const [message, setMessage] = useState("");
  const [activeCategory, setActiveCategory] =
    useState<Category>("upcoming");

  useEffect(() => {
    const loadReservations = async () => {
      const [
        { data: reservationsData, error: reservationsError },
        { data: propertiesData, error: propertiesError },
        { data: unitsData, error: unitsError },
      ] = await Promise.all([
        supabase
          .from("reservations")
          .select("*")
          .order("check_in", { ascending: true }),
        supabase.from("properties").select("id, name, timezone"),
        supabase.from("units").select("id, name"),
      ]);

      if (reservationsError || propertiesError || unitsError) {
        setMessage(
          "Erreur : " +
            (reservationsError?.message ||
              propertiesError?.message ||
              unitsError?.message)
        );
        setLoading(false);
        return;
      }

      setReservations(reservationsData ?? []);
      setProperties(propertiesData ?? []);
      setUnits(unitsData ?? []);
      setLoading(false);
    };

    loadReservations();
  }, []);

  const getToday = (timezone: string | null) => {
    try {
      const parts = new Intl.DateTimeFormat("en-GB", {
        timeZone: timezone || "Europe/Paris",
        year: "numeric",
        month: "2-digit",
        day: "2-digit",
      }).formatToParts(new Date());

      const year = parts.find((part) => part.type === "year")?.value;
      const month = parts.find((part) => part.type === "month")?.value;
      const day = parts.find((part) => part.type === "day")?.value;

      return `${year}-${month}-${day}`;
    } catch {
      return new Date().toLocaleDateString("en-CA");
    }
  };

  const getCategory = (reservation: Reservation): Category => {
    const status = reservation.status.toLowerCase();

    if (status === "cancelled" || status === "canceled") {
      return "cancelled";
    }

    if (status === "completed") {
      return "history";
    }

    const property = properties.find(
      (item) => item.id === reservation.property_id
    );

    const today = getToday(property?.timezone ?? null);
    const checkIn = reservation.check_in.slice(0, 10);
    const checkOut = reservation.check_out.slice(0, 10);

    if (checkOut < today) {
      return "history";
    }

    if (checkIn > today) {
      return "upcoming";
    }

    return "current";
  };

  const getPropertyName = (id: string) =>
    properties.find((property) => property.id === id)?.name ??
    "Établissement inconnu";

  const getUnitName = (id: string) =>
    units.find((unit) => unit.id === id)?.name ?? "Logement inconnu";

  const getStatusLabel = (status: string) => {
    const labels: Record<string, string> = {
      pending: "En attente",
      confirmed: "Confirmée",
      cancelled: "Annulée",
      canceled: "Annulée",
      completed: "Terminée",
    };

    return labels[status] ?? status;
  };

  const categories: {
    id: Category;
    label: string;
  }[] = [
    { id: "upcoming", label: "À venir" },
    { id: "current", label: "En cours" },
    { id: "history", label: "Historique" },
    { id: "cancelled", label: "Annulées" },
  ];

  const filteredReservations = reservations.filter(
    (reservation) => getCategory(reservation) === activeCategory
  );

  const categoryCounts = {
    upcoming: reservations.filter(
      (reservation) => getCategory(reservation) === "upcoming"
    ).length,
    current: reservations.filter(
      (reservation) => getCategory(reservation) === "current"
    ).length,
    history: reservations.filter(
      (reservation) => getCategory(reservation) === "history"
    ).length,
    cancelled: reservations.filter(
      (reservation) => getCategory(reservation) === "cancelled"
    ).length,
  };

  return (
    <section className="mt-5 rounded-2xl border border-[#e2e7ef] bg-white p-5 shadow-[0_8px_30px_rgba(23,45,77,0.04)] sm:p-7">
      <h2 className="text-xl font-semibold tracking-tight text-[#171d29]">
        Mes réservations
      </h2>

      <p className="mt-2 text-sm text-gray-500">
        Retrouvez et gérez les séjours de vos établissements.
      </p>

      <div className="mt-6 flex flex-wrap gap-2 border-b border-[#e2e7ef] pb-4">
        {categories.map((category) => (
          <button
            key={category.id}
            type="button"
            onClick={() => setActiveCategory(category.id)}
            className={`rounded-lg px-4 py-2 text-sm font-medium transition ${
              activeCategory === category.id
                ? "bg-[#172d4d] text-white"
                : "bg-[#f5f7fa] text-[#536174] hover:bg-[#e9eef5]"
            }`}
          >
            {category.label}
            <span className="ml-2 opacity-75">
              {categoryCounts[category.id]}
            </span>
          </button>
        ))}
      </div>

      {loading && (
        <p className="mt-5 text-sm text-gray-500">
          Chargement des réservations...
        </p>
      )}

      {message && (
        <p className="mt-5 text-sm text-red-600">{message}</p>
      )}

      {!loading && !message && filteredReservations.length === 0 && (
        <div className="py-10 text-center">
          <p className="font-medium text-[#172d4d]">
            {activeCategory === "upcoming" &&
              "Aucune réservation à venir"}
            {activeCategory === "current" &&
              "Aucun séjour en cours"}
            {activeCategory === "history" &&
              "Aucun séjour dans l'historique"}
            {activeCategory === "cancelled" &&
              "Aucune réservation annulée"}
          </p>
          <p className="mt-2 text-sm text-gray-500">
            Les réservations correspondantes apparaîtront ici.
          </p>
        </div>
      )}

      <div className="mt-5 space-y-4">
        {filteredReservations.map((reservation) => (
          <article
            key={reservation.id}
            className="rounded-xl border border-[#e2e7ef] bg-white p-5 transition duration-200 hover:border-[#c5d2e2] hover:shadow-sm"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="font-semibold text-[#172d4d]">
                {reservation.guest_label}
              </h3>

              <span className="rounded-full bg-[#edf2f8] px-3 py-1 text-xs font-medium text-[#29466b]">
                {getStatusLabel(reservation.status)}
              </span>
            </div>

            <p className="mt-3 text-sm text-gray-600">
              <strong>Établissement :</strong>{" "}
              {getPropertyName(reservation.property_id)}
            </p>

            <p className="mt-1 text-sm text-gray-600">
              <strong>Logement :</strong>{" "}
              {getUnitName(reservation.unit_id)}
            </p>

            <p className="mt-1 text-sm text-gray-600">
              <strong>Arrivée :</strong> {reservation.check_in}
            </p>

            <p className="mt-1 text-sm text-gray-600">
              <strong>Départ :</strong> {reservation.check_out}
            </p>

            {reservation.total_amount !== null && (
              <p className="mt-2 text-sm text-gray-600">
                <strong>Montant total :</strong>{" "}
                {Number(reservation.total_amount).toLocaleString("fr-FR")} €
              </p>
            )}

            {reservation.paid_amount !== null && (
              <p className="mt-1 text-sm text-gray-600">
                <strong>Montant encaissé :</strong>{" "}
                {Number(reservation.paid_amount).toLocaleString("fr-FR")} €
              </p>
            )}

            {reservation.total_amount !== null &&
              reservation.paid_amount !== null && (
                <p className="mt-1 text-sm font-medium text-[#29466b]">
                  <strong>Reste à encaisser :</strong>{" "}
                  {Math.max(
                    0,
                    Number(reservation.total_amount) -
                      Number(reservation.paid_amount)
                  ).toLocaleString("fr-FR")} €
                </p>
              )}

            {reservation.reference && (
              <p className="mt-1 text-sm text-gray-600">
                <strong>Référence :</strong> {reservation.reference}
              </p>
            )}

            {reservation.note && (
              <p className="mt-2 text-sm text-gray-500">
                <strong>Note :</strong> {reservation.note}
              </p>
            )}
          </article>
        ))}
      </div>
    </section>
  );
}
