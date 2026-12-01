
"use client";

import { useEffect, useState } from "react";
import { supabase } from "../lib/supabase";
import { getLocalDate } from "../lib/date-utils";

type Reservation = {
  id: string;
  guest_label: string;
  check_in: string;
  check_out: string;
  status: string;
};

type ReservationCalendarProps = {
  selectedPropertyId: string;
  timezone: string;
};

export default function ReservationCalendar({
  selectedPropertyId,
  timezone,
}: ReservationCalendarProps) {
  const [reservations, setReservations] = useState<Reservation[]>([]);
  const [loading, setLoading] = useState(true);

  const getToday = () => getLocalDate(new Date(), timezone);

  const [currentDate, setCurrentDate] = useState(() => {
    const [year, month] = getLocalDate(
      new Date(),
      timezone
    ).split("-").map(Number);

    return new Date(Date.UTC(year, month - 1, 1));
  });

  const [selectedDate, setSelectedDate] = useState(getToday);

  useEffect(() => {
    const today = getToday();
    const [year, month] = today.split("-").map(Number);

    setSelectedDate(today);
    setCurrentDate(new Date(Date.UTC(year, month - 1, 1)));
  }, [timezone]);

  useEffect(() => {
    const loadReservations = async () => {
      setLoading(true);

      let query = supabase
        .from("reservations")
        .select("id, guest_label, check_in, check_out, status");

      if (selectedPropertyId !== "all") {
        query = query.eq("property_id", selectedPropertyId);
      }

      const { data, error } = await query;

      if (error) {
        console.error("Erreur calendrier :", error.message);
      } else {
        setReservations(
          (data ?? []).filter(
            (reservation) =>
              !["cancelled", "canceled"].includes(
                reservation.status.toLowerCase()
              )
          )
        );
      }

      setLoading(false);
    };

    loadReservations();
  }, [selectedPropertyId]);

  const year = currentDate.getUTCFullYear();
  const month = currentDate.getUTCMonth();

  const firstDay = new Date(Date.UTC(year, month, 1));
  const daysInMonth = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
  const startingDay = (firstDay.getUTCDay() + 6) % 7;

  const getDateKey = (day: number) =>
    `${year}-${String(month + 1).padStart(2, "0")}-${String(day).padStart(2, "0")}`;

  const previousMonth = () => {
    setCurrentDate(new Date(Date.UTC(year, month - 1, 1)));
  };

  const nextMonth = () => {
    setCurrentDate(new Date(Date.UTC(year, month + 1, 1)));
  };

  const formatDate = (date: string) =>
    new Date(`${date}T12:00:00Z`).toLocaleDateString("fr-FR", {
      day: "numeric",
      month: "long",
      year: "numeric",
      timeZone: "UTC",
    });

  const selectedReservations = reservations.filter(
    (reservation) =>
      reservation.check_in <= selectedDate &&
      reservation.check_out > selectedDate
  );

  const selectedArrivals = reservations.filter(
    (reservation) => reservation.check_in === selectedDate
  );

  const selectedDepartures = reservations.filter(
    (reservation) => reservation.check_out === selectedDate
  );

  const today = getToday();

  return (
    <section className="mt-5 overflow-hidden rounded-2xl border border-[#e2e7ef] bg-white shadow-[0_8px_30px_rgba(23,45,77,0.04)]">
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[#e8edf3] px-5 py-5 sm:px-7">
        <div>
          <h2 className="text-xl font-semibold tracking-tight text-[#172d4d]">
            Calendrier des réservations
          </h2>
          <p className="mt-1 text-sm text-[#7b8797]">
            Visualisez les séjours, arrivées et départs.
          </p>
        </div>

        <button
          type="button"
          onClick={() => {
            const [y, m] = today.split("-").map(Number);
            setCurrentDate(new Date(Date.UTC(y, m - 1, 1)));
            setSelectedDate(today);
          }}
          className="rounded-lg border border-[#dce4ee] px-3 py-2 text-sm font-medium text-[#29466b] transition hover:bg-[#f5f7fa]"
        >
          Aujourd'hui
        </button>
      </div>

      <div className="p-4 sm:p-6 lg:p-7">
        <div className="mb-5 flex items-center justify-between gap-3">
          <h3 className="text-lg font-semibold capitalize text-[#172d4d]">
            {currentDate.toLocaleDateString("fr-FR", {
              month: "long",
              year: "numeric",
              timeZone: "UTC",
            })}
          </h3>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={previousMonth}
              aria-label="Mois précédent"
              className="flex h-9 w-9 items-center justify-center rounded-lg border border-[#e2e7ef] text-lg text-[#536174] transition hover:border-[#9aadc5] hover:bg-[#f5f7fa]"
            >
              ‹
            </button>
            <button
              type="button"
              onClick={nextMonth}
              aria-label="Mois suivant"
              className="flex h-9 w-9 items-center justify-center rounded-lg border border-[#e2e7ef] text-lg text-[#536174] transition hover:border-[#9aadc5] hover:bg-[#f5f7fa]"
            >
              ›
            </button>
          </div>
        </div>

        <div className="mb-4 flex flex-wrap items-center gap-x-5 gap-y-2 text-xs text-[#64748b]">
          <span className="flex items-center gap-2">
            <span className="h-2.5 w-2.5 rounded-full bg-[#5279a8]" />
            Arrivée
          </span>
          <span className="flex items-center gap-2">
            <span className="h-2.5 w-2.5 rounded-full bg-[#a5b4c7]" />
            Départ
          </span>
          <span className="flex items-center gap-2">
            <span className="h-2.5 w-2.5 rounded-full border-2 border-[#5279a8]" />
            Aujourd'hui
          </span>
        </div>

        {loading ? (
          <div className="py-16 text-center text-sm text-[#7b8797]">
            Chargement du calendrier...
          </div>
        ) : (
          <>
            <div className="grid grid-cols-7 gap-1 sm:gap-2">
              {["Lun", "Mar", "Mer", "Jeu", "Ven", "Sam", "Dim"].map(
                (day) => (
                  <div
                    key={day}
                    className="pb-2 text-center text-xs font-semibold text-[#8995a5]"
                  >
                    {day}
                  </div>
                )
              )}

              {Array.from({ length: startingDay }).map((_, index) => (
                <div key={`empty-${index}`} />
              ))}

              {Array.from({ length: daysInMonth }).map((_, index) => {
                const day = index + 1;
                const dateKey = getDateKey(day);

                const arrivals = reservations.filter(
                  (reservation) => reservation.check_in === dateKey
                );

                const departures = reservations.filter(
                  (reservation) => reservation.check_out === dateKey
                );

                const isToday = dateKey === today;
                const isSelected = dateKey === selectedDate;

                return (
                  <button
                    key={day}
                    type="button"
                    onClick={() => setSelectedDate(dateKey)}
                    className={`flex min-h-[76px] min-w-0 flex-col items-start rounded-xl border p-1.5 text-left transition sm:min-h-[105px] sm:p-2 ${
                      isSelected
                        ? "border-[#5279a8] bg-[#edf2f8] ring-1 ring-[#5279a8]/20"
                        : isToday
                          ? "border-[#5279a8] bg-white"
                          : "border-[#edf0f4] bg-white hover:border-[#c5d2e2] hover:bg-[#f8fafc]"
                    }`}
                  >
                    <span
                      className={`flex h-6 w-6 items-center justify-center rounded-full text-xs font-semibold ${
                        isSelected
                          ? "bg-[#172d4d] text-white"
                          : isToday
                            ? "text-[#29466b]"
                            : "text-[#536174]"
                      }`}
                    >
                      {day}
                    </span>

                    <div className="mt-2 flex w-full flex-wrap items-center gap-1.5">
  {arrivals.map((reservation) => (
    <span
      key={`arrival-${reservation.id}`}
      title={`Arrivée : ${reservation.guest_label}`}
      className="h-2.5 w-2.5 rounded-full bg-[#5279a8]"
    />
  ))}

  {departures.map((reservation) => (
    <span
      key={`departure-${reservation.id}`}
      title={`Départ : ${reservation.guest_label}`}
      className="h-2.5 w-2.5 rounded-full bg-[#a5b4c7]"
    />
  ))}
</div>
                  </button>
                );
              })}
            </div>

            <div className="mt-7 rounded-xl border border-[#e2e7ef] bg-[#f8fafc] p-4 sm:p-5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <p className="text-xs font-medium uppercase tracking-wide text-[#8491a2]">
                    Journée sélectionnée
                  </p>
                  <h3 className="mt-1 text-base font-semibold capitalize text-[#172d4d]">
                    {formatDate(selectedDate)}
                  </h3>
                </div>

                <span className="rounded-full bg-white px-3 py-1 text-xs font-medium text-[#536174]">
                  {selectedReservations.length} séjour
                  {selectedReservations.length > 1 ? "s" : ""}
                </span>
              </div>

              <div className="mt-4 grid grid-cols-2 gap-3">
                <div className="rounded-lg border border-[#e5ebf2] bg-white p-3">
                  <p className="text-xs text-[#8491a2]">Arrivées</p>
                  <p className="mt-1 text-xl font-semibold text-[#29466b]">
                    {selectedArrivals.length}
                  </p>
                </div>
                <div className="rounded-lg border border-[#e5ebf2] bg-white p-3">
                  <p className="text-xs text-[#8491a2]">Départs</p>
                  <p className="mt-1 text-xl font-semibold text-[#64748b]">
                    {selectedDepartures.length}
                  </p>
                </div>
              </div>

              {selectedReservations.length === 0 ? (
                <p className="mt-4 text-sm text-[#8491a2]">
                  Aucun séjour en cours pour cette journée.
                </p>
              ) : (
                <div className="mt-4 space-y-2">
                  {selectedReservations.map((reservation) => (
                    <div
                      key={reservation.id}
                      className="rounded-lg border border-[#e5ebf2] bg-white p-3"
                    >
                      <p className="font-medium text-[#172d4d]">
                        {reservation.guest_label}
                      </p>
                      <p className="mt-1 text-xs text-[#8491a2]">
                        Arrivée : {formatDate(reservation.check_in)} · Départ :{" "}
                        {formatDate(reservation.check_out)}
                      </p>
                    </div>
                  ))}
                </div>
              )}

              {(selectedArrivals.length > 0 ||
                selectedDepartures.length > 0) && (
                <div className="mt-4 border-t border-[#e5ebf2] pt-3">
                  {selectedArrivals.map((reservation) => (
                    <p
                      key={`arrival-${reservation.id}`}
                      className="mb-1 text-xs text-[#29466b]"
                    >
                      Arrivée : {reservation.guest_label}
                    </p>
                  ))}
                  {selectedDepartures.map((reservation) => (
                    <p
                      key={`departure-${reservation.id}`}
                      className="mb-1 text-xs text-[#64748b]"
                    >
                      Départ : {reservation.guest_label}
                    </p>
                  ))}
                </div>
              )}
            </div>
          </>
        )}
      </div>
    </section>
  );
}
